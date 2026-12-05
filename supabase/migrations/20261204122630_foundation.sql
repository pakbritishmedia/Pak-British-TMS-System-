-- Phase 1 / migration 1: schemas, enums, shared utilities and identity tables.
-- All timestamps are timestamptz (stored in UTC). Business records use soft deletion
-- (status / archived_at) instead of DELETE.

create extension if not exists citext with schema extensions;

-- Helper functions used by RLS live in a schema that the Data API does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- --------------------------------------------------------------------- enums
create type public.app_role as enum ('super_admin', 'admin', 'hr', 'employee');
create type public.record_status as enum ('active', 'suspended', 'archived');
create type public.account_status as enum ('invited', 'active', 'suspended', 'deactivated');
create type public.onboarding_status as enum ('not_started', 'draft', 'submitted', 'returned', 'approved');

-- ------------------------------------------------------------------ utilities
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- True when the statement does not come from an end user through the Data API:
-- a direct database connection (migrations, SQL editor) or the service role.
-- Anonymous and authenticated API requests always carry JWT claims, so they are never trusted.
create or replace function private.is_trusted_backend()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
      or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role';
$$;

-- ------------------------------------------------------------------ companies
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name extensions.citext not null unique,
  code extensions.citext unique,
  legal_name text,
  email extensions.citext,
  phone text,
  address text,
  timezone text not null default 'Asia/Karachi',
  logo_path text,
  status public.record_status not null default 'active',
  archived_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint companies_name_not_blank check (length(trim(name::text)) > 0)
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name extensions.citext not null,
  code extensions.citext,
  status public.record_status not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_unique_name unique (company_id, name),
  -- lets child tables enforce "department belongs to the same company"
  constraint departments_id_company unique (id, company_id)
);
create index departments_company_idx on public.departments (company_id);

-- ------------------------------------------------------------------- profiles
-- One row per person (one identity even when assigned to several companies).
-- id equals auth.users.id. Passwords live only in Supabase Auth, never here.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null default '',
  email extensions.citext not null unique,
  username extensions.citext unique,
  employee_code extensions.citext unique,
  phone text,
  avatar_path text,
  account_status public.account_status not null default 'invited',
  onboarding_status public.onboarding_status not null default 'not_started',
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_name_idx on public.profiles (full_name);

alter table public.companies add constraint companies_created_by_fkey foreign key (created_by) references public.profiles (id);
alter table public.departments add constraint departments_created_by_fkey foreign key (created_by) references public.profiles (id);

-- ---------------------------------------------------------------------- roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  role public.app_role not null,
  granted_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_roles_unique unique (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

-- Catalogue of what each role may do. Read by the app to build menus and by
-- server-side checks; RLS remains the enforcement layer.
create table public.role_permissions (
  role public.app_role not null,
  permission text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (role, permission)
);

-- ---------------------------------------------------------- company scoping
create table public.company_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict,
  department_id uuid,
  designation text,
  is_primary boolean not null default false,
  status public.record_status not null default 'active',
  start_date date not null default current_date,
  end_date date,
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_assignments_department_fkey foreign key (department_id, company_id)
    references public.departments (id, company_id),
  constraint company_assignments_dates check (end_date is null or end_date >= start_date)
);
create unique index company_assignments_one_active
  on public.company_assignments (user_id, company_id) where status = 'active';
create unique index company_assignments_one_primary
  on public.company_assignments (user_id) where status = 'active' and is_primary;
create index company_assignments_company_idx on public.company_assignments (company_id, status);
create index company_assignments_department_idx on public.company_assignments (department_id);

create table public.company_heads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  is_current boolean not null default true,
  start_date date not null default current_date,
  end_date date,
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index company_heads_one_current on public.company_heads (company_id) where is_current;
create index company_heads_user_idx on public.company_heads (user_id) where is_current;

-- department_id null = the whole company.
create table public.admin_assignments (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict,
  department_id uuid,
  status public.record_status not null default 'active',
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_assignments_department_fkey foreign key (department_id, company_id)
    references public.departments (id, company_id)
);
create unique index admin_assignments_one_active
  on public.admin_assignments (admin_id, company_id, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'active';
create index admin_assignments_admin_idx on public.admin_assignments (admin_id) where status = 'active';

-- company_id null = centralised HR (all companies).
create table public.hr_assignments (
  id uuid primary key default gen_random_uuid(),
  hr_id uuid not null references public.profiles (id) on delete restrict,
  company_id uuid references public.companies (id) on delete restrict,
  can_approve_deductions boolean not null default false,
  status public.record_status not null default 'active',
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index hr_assignments_one_active
  on public.hr_assignments (hr_id, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'active';
create index hr_assignments_hr_idx on public.hr_assignments (hr_id) where status = 'active';

-- ------------------------------------------------------------ updated_at
do $$
declare t text;
begin
  foreach t in array array['companies','departments','profiles','user_roles','role_permissions',
                           'company_assignments','company_heads','admin_assignments','hr_assignments']
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
