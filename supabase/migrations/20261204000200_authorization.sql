-- Phase 1 / migration 2: authorization helpers and profile provisioning.
-- Every helper is SECURITY DEFINER so it can read role tables without recursing
-- through their own RLS policies, and pins search_path to ''.
-- Roles are always read from the database, never from client-supplied JWT metadata.

-- An account may act only while it is invited (first sign-in pending) or active.
create or replace function private.is_enabled(uid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.account_status in ('invited', 'active')
  );
$$;

create or replace function private.has_role(r public.app_role, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select uid is not null
     and private.is_enabled(uid)
     and exists (select 1 from public.user_roles ur where ur.user_id = uid and ur.role = r);
$$;

create or replace function private.is_super_admin(uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_role('super_admin', uid);
$$;

-- A target account is "protected" when it holds the super_admin role, whatever its status.
create or replace function private.is_protected_account(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = target and ur.role = 'super_admin');
$$;

-- Companies the caller administers: active admin assignments plus current company headship.
create or replace function private.admin_company_ids(uid uuid default auth.uid())
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select a.company_id from public.admin_assignments a
  where private.has_role('admin', uid) and a.admin_id = uid and a.status = 'active'
  union
  select h.company_id from public.company_heads h
  where private.has_role('admin', uid) and h.user_id = uid and h.is_current;
$$;

-- Companies the caller serves as HR. A centralised assignment (company_id null) covers all companies.
create or replace function private.hr_company_ids(uid uuid default auth.uid())
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select c.id from public.companies c
  where private.has_role('hr', uid)
    and exists (
      select 1 from public.hr_assignments h
      where h.hr_id = uid and h.status = 'active'
        and (h.company_id is null or h.company_id = c.id)
    );
$$;

-- Companies the caller belongs to as staff.
create or replace function private.member_company_ids(uid uuid default auth.uid())
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select ca.company_id from public.company_assignments ca
  where private.is_enabled(uid) and ca.user_id = uid and ca.status = 'active';
$$;

create or replace function private.can_admin_company(cid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_super_admin() or cid in (select private.admin_company_ids());
$$;

create or replace function private.can_hr_company(cid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_super_admin() or cid in (select private.hr_company_ids());
$$;

create or replace function private.can_view_company(cid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_super_admin()
      or cid in (select private.admin_company_ids())
      or cid in (select private.hr_company_ids())
      or cid in (select private.member_company_ids());
$$;

-- Admin reach over a person: the person has an active assignment in a company the admin
-- administers, and a department-scoped admin only reaches that department.
-- Company heads reach the whole company.
create or replace function private.admin_reaches_user(target uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_role('admin', uid) and (
    exists (
      select 1
      from public.admin_assignments a
      join public.company_assignments ca on ca.company_id = a.company_id and ca.status = 'active'
      where a.admin_id = uid and a.status = 'active' and ca.user_id = target
        and (a.department_id is null or a.department_id = ca.department_id)
    )
    or exists (
      select 1
      from public.company_heads h
      join public.company_assignments ca on ca.company_id = h.company_id and ca.status = 'active'
      where h.user_id = uid and h.is_current and ca.user_id = target
    )
  );
$$;

create or replace function private.hr_reaches_user(target uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_role('hr', uid) and exists (
    select 1 from public.company_assignments ca
    where ca.user_id = target and ca.status = 'active'
      and ca.company_id in (select private.hr_company_ids(uid))
  );
$$;

create or replace function private.can_view_user(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (target = auth.uid() and private.is_enabled(target))
      or private.is_super_admin()
      or private.admin_reaches_user(target)
      or private.hr_reaches_user(target);
$$;

-- Management may change a person's records only when that person is not a Super Admin.
create or replace function private.can_manage_user(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_super_admin()
      or (not private.is_protected_account(target)
          and target <> auth.uid()
          and (private.admin_reaches_user(target) or private.hr_reaches_user(target)));
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- -------------------------------------------------------- profile provisioning
-- A profile is created for every new auth user (invitation, admin creation or bootstrap).
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, username, employee_code)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@no-email.invalid'),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(new.raw_user_meta_data ->> 'employee_code', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Keep the profile email in step with Auth, and mark an invited account active on its first sign-in.
create or replace function private.handle_auth_user_updated()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = new.email where id = new.id;
  end if;
  if new.last_sign_in_at is not null and old.last_sign_in_at is null then
    update public.profiles set account_status = 'active'
    where id = new.id and account_status = 'invited';
  end if;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function private.handle_auth_user_updated();

-- ----------------------------------------------------------- session context
-- Everything the app needs to route a signed-in user, read in one call.
create or replace function public.get_my_context()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'user_id', p.id,
    'email', p.email,
    'full_name', p.full_name,
    'employee_code', p.employee_code,
    'avatar_path', p.avatar_path,
    'account_status', p.account_status,
    'onboarding_status', p.onboarding_status,
    'enabled', private.is_enabled(p.id),
    'roles', coalesce((select jsonb_agg(ur.role order by ur.role) from public.user_roles ur where ur.user_id = p.id), '[]'::jsonb),
    'admin_company_ids', coalesce((select jsonb_agg(x) from private.admin_company_ids(p.id) x), '[]'::jsonb),
    'hr_company_ids', coalesce((select jsonb_agg(x) from private.hr_company_ids(p.id) x), '[]'::jsonb),
    'hr_centralised', exists (select 1 from public.hr_assignments h where h.hr_id = p.id and h.status = 'active' and h.company_id is null),
    'member_company_ids', coalesce((select jsonb_agg(x) from private.member_company_ids(p.id) x), '[]'::jsonb)
  ) end
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.get_my_context() from public, anon;
grant execute on function public.get_my_context() to authenticated;
