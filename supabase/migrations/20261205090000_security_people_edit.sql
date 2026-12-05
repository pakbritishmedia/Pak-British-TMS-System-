-- Security hardening and Super Admin editing of account details.

-- ------------------------------------------------------------- table grants
-- Row level security does not apply to TRUNCATE, and no app role needs
-- REFERENCES or TRIGGER. Signed-out visitors get nothing at all.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
  end loop;
  -- These tables change only through definer functions, so signed-in users
  -- need read access alone (row level security still filters the rows).
  foreach t in array array['employee_employment', 'employee_onboarding', 'employee_emergency_contacts',
                           'employee_documents', 'hr_verifications', 'notifications']
  loop
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
  end loop;
end $$;
grant update (read_at) on public.notifications to authenticated;

-- ------------------------------------------------------ foreign key indexes
-- Index every single-column foreign key that has no index starting with it,
-- so joins and deletes on the referenced rows stay fast as data grows.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, a.attname as col, c.conname
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and n.nspname = 'public' and array_length(c.conkey, 1) = 1
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
      )
  loop
    execute format('create index if not exists %I on %s (%I)', left(r.conname, 59) || '_idx', r.tbl, r.col);
  end loop;
end $$;

-- ---------------------------------------------------------- profile guard
-- Same rules as before, except that a trusted operation (the Super Admin
-- account editor below) may change the email together with Supabase Auth.
create or replace function private.guard_profiles()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if new.id <> old.id then
    raise exception 'Profile id cannot change' using errcode = '42501';
  end if;

  if not private.is_trusted_backend() then
    if private.is_protected_account(old.id) and not private.is_super_admin() then
      raise exception 'Only a Super Admin can change a Super Admin account' using errcode = '42501';
    end if;

    if new.email is distinct from old.email and not private.in_trusted_op() then
      raise exception 'Email is changed through account settings, not directly' using errcode = '42501';
    end if;

    if not private.is_super_admin() and not private.in_trusted_op() then
      if old.id = v_actor then
        if (new.full_name, new.username, new.employee_code, new.account_status,
            new.onboarding_status, new.created_by)
           is distinct from
           (old.full_name, old.username, old.employee_code, old.account_status,
            old.onboarding_status, old.created_by) then
          raise exception 'You cannot change these fields on your own account' using errcode = '42501';
        end if;
      else
        if new.created_by is distinct from old.created_by then
          raise exception 'created_by cannot change' using errcode = '42501';
        end if;
        if new.onboarding_status is distinct from old.onboarding_status
           and not private.hr_reaches_user(old.id) then
          raise exception 'Only HR can change registration verification status' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;

  if new.account_status not in ('invited', 'active')
     and old.account_status in ('invited', 'active')
     and private.is_protected_account(old.id)
     and private.enabled_super_admin_count(old.id) = 0 then
    raise exception 'The last Super Admin cannot be suspended or deactivated' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ------------------------------------------------- edit a person's details
-- Super Admin only. Changes the name, sign-in email, username, employee ID,
-- phone and account status, and for employees the company placement and
-- employment details. Suspending or deactivating an account also blocks
-- sign-in in Supabase Auth and ends every session the person has.
create or replace function public.admin_update_person(
  p_user uuid,
  p_full_name text,
  p_email text,
  p_username text default null,
  p_employee_code text default null,
  p_phone text default null,
  p_account_status public.account_status default null,
  p_company uuid default null,
  p_department uuid default null,
  p_designation text default null,
  p_employment_type public.employment_type default null,
  p_joining_date date default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old public.profiles;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_username text := nullif(trim(coalesce(p_username, '')), '');
  v_code text := nullif(trim(coalesce(p_employee_code, '')), '');
  v_status public.account_status;
  v_assignment uuid;
begin
  if v_actor is null or not private.is_super_admin() then
    raise exception 'Only a Super Admin can edit account details' using errcode = '42501';
  end if;
  select * into v_old from public.profiles where id = p_user for update;
  if not found then raise exception 'Account not found' using errcode = '22023'; end if;
  v_status := coalesce(p_account_status, v_old.account_status);

  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Enter the full name' using errcode = '22023';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if v_username is not null and v_username !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'Usernames use letters, numbers, dot, dash or underscore' using errcode = '22023';
  end if;
  if p_user = v_actor and v_status is distinct from v_old.account_status then
    raise exception 'You cannot change the status of your own account' using errcode = '42501';
  end if;
  if v_status = 'invited' and v_old.account_status <> 'invited' then
    raise exception 'An account cannot go back to invited' using errcode = '22023';
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user) then
    raise exception 'Another account already uses this email' using errcode = '22023';
  end if;
  if v_username is not null and exists (select 1 from public.profiles where lower(username::text) = lower(v_username) and id <> p_user) then
    raise exception 'Another account already uses this username' using errcode = '22023';
  end if;
  if v_code is not null and exists (select 1 from public.profiles where lower(employee_code::text) = lower(v_code) and id <> p_user) then
    raise exception 'Another account already uses this employee ID' using errcode = '22023';
  end if;

  perform private.begin_trusted_op();

  if v_email <> lower(v_old.email::text) then
    update auth.users
       set email = v_email, email_change = '', email_change_token_new = '', email_change_token_current = '', updated_at = now()
     where id = p_user;
    update auth.identities
       set identity_data = identity_data || jsonb_build_object('email', v_email), updated_at = now()
     where user_id = p_user and provider = 'email';
  end if;

  update public.profiles
     set full_name = trim(p_full_name),
         email = v_email,
         username = v_username,
         employee_code = v_code,
         phone = nullif(trim(coalesce(p_phone, '')), ''),
         account_status = v_status
   where id = p_user;

  if v_status is distinct from v_old.account_status then
    if v_status in ('suspended', 'deactivated') then
      update auth.users set banned_until = now() + interval '100 years', updated_at = now() where id = p_user;
      delete from auth.sessions where user_id = p_user;
    else
      update auth.users set banned_until = null, updated_at = now() where id = p_user;
    end if;
  end if;

  perform private.end_trusted_op();

  -- Company placement: employees only (Admin and HR scopes live on the Admins & HR page).
  if p_company is not null and private.has_role('employee', p_user) then
    if p_department is not null and not exists (
      select 1 from public.departments where id = p_department and company_id = p_company
    ) then
      raise exception 'That department is not part of the chosen company' using errcode = '22023';
    end if;
    select id into v_assignment from public.company_assignments
     where user_id = p_user and is_primary and status = 'active'
     order by created_at limit 1;
    if v_assignment is null then
      insert into public.company_assignments (user_id, company_id, department_id, designation, is_primary, assigned_by)
      values (p_user, p_company, p_department, nullif(trim(coalesce(p_designation, '')), ''), true, v_actor);
    else
      update public.company_assignments
         set company_id = p_company,
             department_id = p_department,
             designation = nullif(trim(coalesce(p_designation, '')), '')
       where id = v_assignment;
    end if;
    update public.employee_employment
       set primary_company_id = p_company,
           employment_type = coalesce(p_employment_type, employment_type),
           joining_date = p_joining_date
     where user_id = p_user;
  end if;
end;
$$;

revoke all on function public.admin_update_person(uuid, text, text, text, text, text, public.account_status, uuid, uuid, text, public.employment_type, date) from public, anon;
grant execute on function public.admin_update_person(uuid, text, text, text, text, text, public.account_status, uuid, uuid, text, public.employment_type, date) to authenticated;
