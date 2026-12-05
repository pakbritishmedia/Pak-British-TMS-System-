-- Phase 2: employee records, first-login registration, HR verification,
-- private document storage, in-app notifications and account provisioning.

-- ------------------------------------------------------------ trusted ops
-- Definer functions below set app.trusted_op for the current transaction when
-- they make a change the row guards would otherwise refuse (for example an
-- employee moving their own registration to "submitted"). End users cannot set
-- this flag: the Data API runs no arbitrary SQL and exposes no set_config.
create or replace function private.in_trusted_op()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(current_setting('app.trusted_op', true), '') = 'on';
$$;

create or replace function private.begin_trusted_op()
returns void
language sql volatile
set search_path = ''
as $$
  select set_config('app.trusted_op', 'on', true);
$$;

create or replace function private.end_trusted_op()
returns void
language sql volatile
set search_path = ''
as $$
  select set_config('app.trusted_op', '', true);
$$;

-- Re-create the profile guard so trusted operations pass the field rules
-- (Super Admin protection and the last-Super-Admin rule still apply).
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

    if new.email is distinct from old.email then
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

-- ------------------------------------------------------------------ enums
create type public.employment_type as enum ('permanent', 'contract', 'part_time', 'intern', 'probation', 'consultant', 'other');
create type public.employment_status as enum ('active', 'on_leave', 'suspended', 'resigned', 'terminated');
create type public.document_type as enum ('photo', 'cnic_front', 'cnic_back', 'other');

-- ---------------------------------------------------------- employment
create table public.employee_employment (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  primary_company_id uuid references public.companies (id),
  assigned_admin_id uuid references public.profiles (id),
  joining_date date,
  employment_type public.employment_type not null default 'permanent',
  employment_status public.employment_status not null default 'active',
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------- onboarding
create table public.employee_onboarding (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  full_name text,
  father_name text,
  cnic text,
  phone text,
  personal_email extensions.citext,
  date_of_birth date,
  address text,
  status public.onboarding_status not null default 'draft',
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  hr_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint onboarding_cnic_format check (cnic is null or cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$')
);
create unique index employee_onboarding_cnic_unique on public.employee_onboarding (cnic) where cnic is not null;
create index employee_onboarding_status_idx on public.employee_onboarding (status);

create table public.employee_emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  name text not null,
  relationship text,
  phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index employee_emergency_contacts_one on public.employee_emergency_contacts (user_id);

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  doc_type public.document_type not null,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  is_current boolean not null default true,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index employee_documents_one_current
  on public.employee_documents (user_id, doc_type) where is_current and doc_type <> 'other';
create index employee_documents_user_idx on public.employee_documents (user_id);

create table public.hr_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  decision text not null check (decision in ('approved', 'returned')),
  comment text,
  reviewed_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index hr_verifications_user_idx on public.hr_verifications (user_id, created_at desc);

-- -------------------------------------------------------- notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  entity_type text,
  entity_id text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create or replace function private.notify(
  p_user uuid, p_kind text, p_title text, p_body text default null, p_link text default null,
  p_entity_type text default null, p_entity_id text default null
)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body, link, entity_type, entity_id)
  values (p_user, p_kind, p_title, p_body, p_link, p_entity_type, p_entity_id);
$$;

-- People with HR reach over a user (central HR, HR of any of their companies).
create or replace function private.hr_officers_for(target uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct ur.user_id
  from public.user_roles ur
  where ur.role = 'hr' and private.hr_reaches_user(target, ur.user_id);
$$;

do $$
declare t text;
begin
  foreach t in array array['employee_employment','employee_onboarding','employee_emergency_contacts','employee_documents']
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['employee_employment','employee_onboarding','employee_documents','hr_verifications']
  loop
    execute format('create trigger audit_changes after insert or update or delete on public.%I for each row execute function private.audit_row_change(''%s'')', t,
                   case when t in ('employee_documents','hr_verifications') then 'id' else 'user_id' end);
  end loop;
end $$;

-- ------------------------------------------------------------ storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('employee-documents', 'employee-documents', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Objects live at <user_id>/<doc_type>-<random>.<ext>.
create or replace function private.can_edit_own_registration()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and private.is_enabled(p.id)
      and p.onboarding_status in ('not_started', 'draft', 'returned')
  );
$$;

create policy employee_documents_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'employee-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.can_edit_own_registration())
  );
create policy employee_documents_read on storage.objects for select to authenticated
  using (
    bucket_id = 'employee-documents'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_enabled(auth.uid())))
      or (select private.is_super_admin())
      or private.hr_reaches_user(((storage.foldername(name))[1])::uuid)
    )
  );
create policy employee_documents_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'employee-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.can_edit_own_registration())
  );

-- ------------------------------------------------------------------ RLS
do $$
declare t text;
begin
  foreach t in array array['employee_employment','employee_onboarding','employee_emergency_contacts',
                           'employee_documents','hr_verifications','notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant update (read_at) on public.notifications to authenticated;

-- Admins see employment details in scope; HR additionally sees personal details.
create policy employee_employment_select on public.employee_employment for select to authenticated
  using ((select private.can_view_user(user_id)));
create policy employee_onboarding_select on public.employee_onboarding for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()) or private.hr_reaches_user(user_id));
create policy employee_emergency_contacts_select on public.employee_emergency_contacts for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()) or private.hr_reaches_user(user_id));
create policy employee_documents_select on public.employee_documents for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()) or private.hr_reaches_user(user_id));
create policy hr_verifications_select on public.hr_verifications for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()) or private.hr_reaches_user(user_id));
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ==================================================================== RPCs

-- Registration draft. Only the person themself, while editable.
create or replace function public.save_registration(p jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_cnic text := nullif(trim(p ->> 'cnic'), '');
begin
  if v_uid is null or not private.has_role('employee', v_uid) then
    raise exception 'Only employees complete a registration' using errcode = '42501';
  end if;
  if not private.can_edit_own_registration() then
    raise exception 'Your registration is with HR and cannot be edited now' using errcode = '42501';
  end if;
  if v_cnic is not null and v_cnic !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' then
    raise exception 'CNIC must look like 12345-1234567-1' using errcode = '22023';
  end if;
  if v_cnic is not null and exists (select 1 from public.employee_onboarding o where o.cnic = v_cnic and o.user_id <> v_uid) then
    raise exception 'This CNIC is already registered to another employee' using errcode = '23505';
  end if;

  insert into public.employee_onboarding as o (user_id, full_name, father_name, cnic, phone, personal_email, date_of_birth, address, status)
  values (v_uid, nullif(trim(p ->> 'full_name'), ''), nullif(trim(p ->> 'father_name'), ''), v_cnic,
          nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'personal_email'), ''),
          nullif(p ->> 'date_of_birth', '')::date, nullif(trim(p ->> 'address'), ''), 'draft')
  on conflict (user_id) do update set
    full_name = excluded.full_name, father_name = excluded.father_name, cnic = excluded.cnic,
    phone = excluded.phone, personal_email = excluded.personal_email,
    date_of_birth = excluded.date_of_birth, address = excluded.address,
    status = (case when o.status = 'returned' then 'returned' else 'draft' end)::public.onboarding_status;

  if nullif(trim(p ->> 'emergency_name'), '') is not null and nullif(trim(p ->> 'emergency_phone'), '') is not null then
    insert into public.employee_emergency_contacts (user_id, name, relationship, phone)
    values (v_uid, trim(p ->> 'emergency_name'), nullif(trim(p ->> 'emergency_relationship'), ''), trim(p ->> 'emergency_phone'))
    on conflict (user_id) do update set name = excluded.name, relationship = excluded.relationship, phone = excluded.phone;
  end if;

  perform private.begin_trusted_op();
  update public.profiles set onboarding_status = 'draft'
  where id = v_uid and onboarding_status = 'not_started';
  perform private.end_trusted_op();
end;
$$;

-- Record a file the employee just uploaded to their own folder.
create or replace function public.register_document(p_doc_type public.document_type, p_path text, p_mime text, p_size integer)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null or not private.can_edit_own_registration() then
    raise exception 'Documents can be changed only while your registration is editable' using errcode = '42501';
  end if;
  if split_part(p_path, '/', 1) <> v_uid::text then
    raise exception 'Invalid document path' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'employee-documents' and o.name = p_path) then
    raise exception 'The file was not uploaded' using errcode = '22023';
  end if;
  if p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or (p_doc_type = 'photo' and p_mime = 'application/pdf') then
    raise exception 'Unsupported file type' using errcode = '22023';
  end if;

  if p_doc_type <> 'other' then
    update public.employee_documents set is_current = false
    where user_id = v_uid and doc_type = p_doc_type and is_current;
  end if;
  insert into public.employee_documents (user_id, doc_type, storage_path, mime_type, size_bytes)
  values (v_uid, p_doc_type, p_path, p_mime, p_size)
  returning id into v_id;

  if p_doc_type = 'photo' then
    perform private.begin_trusted_op();
    update public.profiles set avatar_path = p_path where id = v_uid;
    perform private.end_trusted_op();
  end if;
  return v_id;
end;
$$;

-- Submit for HR verification once every mandatory field and document is present.
create or replace function public.submit_registration()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  o public.employee_onboarding;
  v_missing text[] := '{}';
  v_hr uuid;
  v_name text;
begin
  if v_uid is null or not private.can_edit_own_registration() then
    raise exception 'Your registration cannot be submitted now' using errcode = '42501';
  end if;
  select * into o from public.employee_onboarding where user_id = v_uid;
  if o.user_id is null then raise exception 'Save your details first' using errcode = '22023'; end if;

  if o.full_name is null then v_missing := array_append(v_missing, 'full name'::text); end if;
  if o.father_name is null then v_missing := array_append(v_missing, 'father''s name'::text); end if;
  if o.cnic is null then v_missing := array_append(v_missing, 'CNIC number'::text); end if;
  if o.phone is null then v_missing := array_append(v_missing, 'phone number'::text); end if;
  if o.address is null then v_missing := array_append(v_missing, 'address'::text); end if;
  if not exists (select 1 from public.employee_emergency_contacts where user_id = v_uid) then
    v_missing := array_append(v_missing, 'emergency contact'::text);
  end if;
  if not exists (select 1 from public.employee_documents where user_id = v_uid and doc_type = 'photo' and is_current) then
    v_missing := array_append(v_missing, 'photograph'::text);
  end if;
  if not exists (select 1 from public.employee_documents where user_id = v_uid and doc_type = 'cnic_front' and is_current) then
    v_missing := array_append(v_missing, 'CNIC front image'::text);
  end if;
  if not exists (select 1 from public.employee_documents where user_id = v_uid and doc_type = 'cnic_back' and is_current) then
    v_missing := array_append(v_missing, 'CNIC back image'::text);
  end if;
  if array_length(v_missing, 1) > 0 then
    raise exception 'Still missing: %', array_to_string(v_missing, ', ') using errcode = '22023';
  end if;

  update public.employee_onboarding set status = 'submitted', submitted_at = now() where user_id = v_uid;
  perform private.begin_trusted_op();
  update public.profiles set onboarding_status = 'submitted', full_name = o.full_name, phone = o.phone where id = v_uid;
  perform private.end_trusted_op();

  v_name := o.full_name;
  for v_hr in select private.hr_officers_for(v_uid) loop
    perform private.notify(v_hr, 'registration.submitted', 'New registration to verify',
                           v_name || ' submitted their registration.', '/hr/registrations/' || v_uid, 'profiles', v_uid::text);
  end loop;
end;
$$;

-- HR decision. Approve opens the employee dashboard; return asks for corrections.
create or replace function public.review_registration(p_user uuid, p_decision text, p_comment text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not (private.is_super_admin() or private.hr_reaches_user(p_user)) then
    raise exception 'Only HR responsible for this employee can verify the registration' using errcode = '42501';
  end if;
  if p_user = v_actor then
    raise exception 'You cannot verify your own registration' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'Decision must be approved or returned' using errcode = '22023';
  end if;
  if p_decision = 'returned' and nullif(trim(p_comment), '') is null then
    raise exception 'Say what needs correcting' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employee_onboarding where user_id = p_user and status = 'submitted') then
    raise exception 'This registration is not waiting for verification' using errcode = '22023';
  end if;

  update public.employee_onboarding
     set status = p_decision::public.onboarding_status, reviewed_at = now(), reviewed_by = v_actor, hr_comment = nullif(trim(p_comment), '')
   where user_id = p_user;
  insert into public.hr_verifications (user_id, decision, comment, reviewed_by)
  values (p_user, p_decision, nullif(trim(p_comment), ''), v_actor);
  update public.profiles set onboarding_status = p_decision::public.onboarding_status where id = p_user;

  if p_decision = 'approved' then
    perform private.notify(p_user, 'registration.approved', 'Registration approved',
                           'HR approved your registration. Your dashboard is now open.', '/employee', 'profiles', p_user::text);
  else
    perform private.notify(p_user, 'registration.returned', 'Corrections requested',
                           trim(p_comment), '/onboarding', 'profiles', p_user::text);
  end if;
end;
$$;

-- Called right after the server invites a new account (Auth admin), as the acting user.
-- Gives the fresh account its role and company placement. Refuses accounts that
-- already have a role or assignment, so it cannot be used to take over existing people.
create or replace function public.provision_account(
  p_user uuid, p_role public.app_role, p_company uuid, p_department uuid default null,
  p_designation text default null, p_employee_code text default null, p_username text default null,
  p_full_name text default null, p_employment_type public.employment_type default 'permanent',
  p_joining_date date default null, p_hr_company uuid default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_role = 'super_admin' then
    raise exception 'Super Admins are appointed separately' using errcode = '42501';
  end if;
  if p_role in ('admin', 'hr') and not private.is_super_admin() then
    raise exception 'Only a Super Admin can create Admin or HR accounts' using errcode = '42501';
  end if;
  if p_company is null and p_role <> 'hr' then
    raise exception 'Choose a company' using errcode = '22023';
  end if;
  if p_company is not null and not private.can_admin_company(p_company) then
    raise exception 'You cannot add people to this company' using errcode = '42501';
  end if;
  if p_user = v_actor then raise exception 'You cannot provision yourself' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_user and created_at > now() - interval '1 day') then
    raise exception 'Account not found or too old to provision' using errcode = '22023';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user)
     or exists (select 1 from public.company_assignments where user_id = p_user) then
    raise exception 'This account is already set up' using errcode = '42501';
  end if;

  perform private.begin_trusted_op();
  update public.profiles
     set created_by = v_actor,
         full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
         employee_code = coalesce(nullif(trim(p_employee_code), ''), employee_code),
         username = coalesce(nullif(trim(p_username), ''), username),
         onboarding_status = case when p_role = 'employee' then 'not_started'::public.onboarding_status else 'approved'::public.onboarding_status end
   where id = p_user;
  perform private.end_trusted_op();

  insert into public.user_roles (user_id, role, granted_by) values (p_user, p_role, v_actor);
  if p_company is not null then
    insert into public.company_assignments (user_id, company_id, department_id, designation, is_primary, assigned_by)
    values (p_user, p_company, p_department, nullif(trim(p_designation), ''), true, v_actor);
  end if;
  if p_role = 'employee' then
    insert into public.employee_employment (user_id, primary_company_id, assigned_admin_id, joining_date, employment_type, created_by)
    values (p_user, p_company, case when private.has_role('admin', v_actor) then v_actor end, p_joining_date, p_employment_type, v_actor);
  elsif p_role = 'admin' then
    insert into public.admin_assignments (admin_id, company_id, department_id, assigned_by)
    values (p_user, p_company, p_department, v_actor);
  elsif p_role = 'hr' then
    insert into public.hr_assignments (hr_id, company_id, assigned_by) values (p_user, p_hr_company, v_actor);
  end if;
end;
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language sql security definer
set search_path = ''
as $$
  with u as (
    update public.notifications set read_at = now()
    where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids))
    returning 1
  ) select count(*)::int from u;
$$;

revoke all on function public.save_registration(jsonb) from public, anon;
revoke all on function public.register_document(public.document_type, text, text, integer) from public, anon;
revoke all on function public.submit_registration() from public, anon;
revoke all on function public.review_registration(uuid, text, text) from public, anon;
revoke all on function public.provision_account(uuid, public.app_role, uuid, uuid, text, text, text, text, public.employment_type, date, uuid) from public, anon;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.save_registration(jsonb) to authenticated;
grant execute on function public.register_document(public.document_type, text, text, integer) to authenticated;
grant execute on function public.submit_registration() to authenticated;
grant execute on function public.review_registration(uuid, text, text) to authenticated;
grant execute on function public.provision_account(uuid, public.app_role, uuid, uuid, text, text, text, text, public.employment_type, date, uuid) to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
