-- Task assigners: Super Admin or a company's Admin can let an employee create and
-- assign tasks to other employees of that company. The assigner manages the tasks
-- they create (edit, review, approve), but cannot assign tasks to Admins.

create table public.task_delegates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  granted_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (user_id, company_id)
);
create index task_delegates_company_idx on public.task_delegates (company_id);

alter table public.task_delegates enable row level security;
revoke all on public.task_delegates from anon, authenticated;
grant select on public.task_delegates to authenticated;
grant all on public.task_delegates to service_role;
create policy task_delegates_select on public.task_delegates for select to authenticated
  using (user_id = (select auth.uid()) or private.can_admin_company(company_id));

-- Companies where a person may assign tasks: granted, and still working there.
create or replace function private.delegate_company_ids(uid uuid default auth.uid())
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select d.company_id from public.task_delegates d
  where d.user_id = uid and private.is_enabled(uid)
    and exists (
      select 1 from public.company_assignments ca
      where ca.user_id = uid and ca.company_id = d.company_id and ca.status = 'active'
    );
$$;

create or replace function private.is_task_delegate(cid uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select cid in (select private.delegate_company_ids(uid));
$$;

-- Admins as before, plus assigners for their companies.
create or replace function private.can_create_task_in(cid uuid, did uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or exists (select 1 from public.company_heads h where h.company_id = cid and h.user_id = uid and h.is_current and private.has_role('admin', uid))
    or exists (
      select 1 from public.admin_assignments a
      where a.admin_id = uid and a.status = 'active' and a.company_id = cid and private.has_role('admin', uid)
        and (a.department_id is null or a.department_id = did)
    )
    or private.is_task_delegate(cid, uid)
  );
$$;

-- Admins as before, plus an assigner for the tasks they created (never their own work).
create or replace function private.can_manage_task(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or (not private.is_task_assignee(t, uid) and exists (
      select 1 from public.tasks k
      where k.id = t and (
        exists (select 1 from public.company_heads h where h.company_id = k.company_id and h.user_id = uid and h.is_current and private.has_role('admin', uid))
        or exists (
          select 1 from public.admin_assignments a
          where a.admin_id = uid and a.status = 'active' and a.company_id = k.company_id and private.has_role('admin', uid)
            and (a.department_id is null or a.department_id = k.department_id)
        )
        or (k.created_by = uid and private.is_task_delegate(k.company_id, uid))
      )
    ))
  );
$$;

-- Grant or remove the right. Only Super Admin or an Admin of that company.
create or replace function public.set_task_delegate(p_user uuid, p_company uuid, p_allowed boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_company text;
begin
  if auth.uid() is null or not private.is_enabled(auth.uid()) then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not private.can_admin_company(p_company) then
    raise exception 'Only Super Admin or this company''s Admin can choose who assigns tasks here' using errcode = '42501';
  end if;
  select name into v_company from public.companies where id = p_company;
  if p_allowed then
    if private.has_role('admin', p_user) or private.is_super_admin(p_user) then
      raise exception 'Admins can already assign tasks' using errcode = '22023';
    end if;
    if not private.is_enabled(p_user) or not exists (
      select 1 from public.company_assignments ca where ca.user_id = p_user and ca.company_id = p_company and ca.status = 'active'
    ) then
      raise exception 'This person must be an active member of the company' using errcode = '22023';
    end if;
    insert into public.task_delegates (user_id, company_id, granted_by) values (p_user, p_company, auth.uid())
    on conflict (user_id, company_id) do nothing;
    if found then
      perform private.notify(p_user, 'task_delegate', 'You can now assign tasks',
        'You can create tasks and assign them to colleagues at ' || coalesce(v_company, 'your company') || '.', '/tasks/new', 'company', p_company::text);
      perform public.log_audit_event(auth.uid(), 'task_delegate.granted', 'profiles', p_user::text, p_company, '{}'::jsonb);
    end if;
  else
    delete from public.task_delegates where user_id = p_user and company_id = p_company;
    if found then
      perform public.log_audit_event(auth.uid(), 'task_delegate.removed', 'profiles', p_user::text, p_company, '{}'::jsonb);
    end if;
  end if;
end;
$$;

-- People an assigner may give tasks to: active, non-Admin members of their companies.
-- Assigners cannot read other people's profiles directly, so this returns names only.
create or replace function public.delegate_assignable_people()
returns table (user_id uuid, company_id uuid, department_id uuid, full_name text, employee_code text)
language sql stable security definer
set search_path = ''
as $$
  select distinct on (ca.user_id, ca.company_id)
    ca.user_id, ca.company_id, ca.department_id, coalesce(nullif(p.full_name, ''), split_part(p.email::text, '@', 1)), p.employee_code
  from public.company_assignments ca
  join public.profiles p on p.id = ca.user_id
  where ca.company_id in (select private.delegate_company_ids(auth.uid()))
    and ca.status = 'active'
    and private.is_enabled(ca.user_id)
    and ca.user_id <> auth.uid()
    and not private.has_role('admin', ca.user_id)
    and not private.is_super_admin(ca.user_id)
  order by ca.user_id, ca.company_id, ca.is_primary desc;
$$;

-- Companies (with active departments) where the caller may assign tasks.
create or replace function public.delegate_companies()
returns table (company_id uuid, company_name text, department_id uuid, department_name text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, d.id, d.name
  from public.companies c
  left join public.departments d on d.company_id = c.id and d.status = 'active'
  where c.id in (select private.delegate_company_ids(auth.uid())) and c.status = 'active'
  order by c.name, d.name;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.set_task_delegate(uuid, uuid, boolean)', 'public.delegate_assignable_people()', 'public.delegate_companies()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.dispatch_push() from authenticated;
