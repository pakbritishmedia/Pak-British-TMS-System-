-- Phase 1 / migration 4: Row Level Security and table privileges.
-- Anonymous visitors get nothing. Signed-in users get table privileges, and RLS
-- decides which rows. Policies call the private.* helpers wrapped in (select ...)
-- so Postgres evaluates them once per statement where possible.

revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;

do $$
declare t text;
begin
  foreach t in array array['companies','departments','profiles','user_roles','role_permissions',
                           'company_assignments','company_heads','admin_assignments','hr_assignments',
                           'audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Audit rows are written only by definer functions and triggers.
revoke insert, update, delete on public.audit_logs from authenticated;

-- ------------------------------------------------------------------ companies
create policy companies_select on public.companies for select to authenticated
  using ((select private.can_view_company(id)));
create policy companies_insert on public.companies for insert to authenticated
  with check ((select private.is_super_admin()));
create policy companies_update on public.companies for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
-- No delete policy: companies are archived, never deleted.

-- ---------------------------------------------------------------- departments
create policy departments_select on public.departments for select to authenticated
  using ((select private.can_view_company(company_id)));
create policy departments_insert on public.departments for insert to authenticated
  with check ((select private.is_super_admin()));
create policy departments_update on public.departments for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- ------------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using ((select private.can_view_user(id)));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select private.is_enabled(auth.uid())))
  with check (id = (select auth.uid()));
create policy profiles_update_managed on public.profiles for update to authenticated
  using ((select private.can_manage_user(id))) with check ((select private.can_manage_user(id)));
-- Profiles are created by the auth trigger and never deleted (accounts are deactivated).

-- ----------------------------------------------------------------- user_roles
create policy user_roles_select on public.user_roles for select to authenticated
  using ((select private.can_view_user(user_id)));
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check ((select private.is_super_admin()));
create policy user_roles_delete on public.user_roles for delete to authenticated
  using ((select private.is_super_admin()));

-- ----------------------------------------------------------- role_permissions
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (true);
create policy role_permissions_write on public.role_permissions for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- -------------------------------------------------------- company_assignments
create policy company_assignments_select on public.company_assignments for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.is_enabled(auth.uid())))
    or (select private.can_admin_company(company_id))
    or (select private.can_hr_company(company_id))
  );
-- Admins place people inside the companies they administer; moving someone
-- between companies needs authority over both (USING = old row, CHECK = new row).
create policy company_assignments_insert on public.company_assignments for insert to authenticated
  with check ((select private.can_admin_company(company_id)) and user_id <> (select auth.uid())
              or (select private.is_super_admin()));
create policy company_assignments_update on public.company_assignments for update to authenticated
  using ((select private.can_admin_company(company_id)) and user_id <> (select auth.uid())
         or (select private.is_super_admin()))
  with check ((select private.can_admin_company(company_id)) and user_id <> (select auth.uid())
              or (select private.is_super_admin()));

-- -------------------------------------------------------------- company_heads
create policy company_heads_select on public.company_heads for select to authenticated
  using ((select private.can_view_company(company_id)));
create policy company_heads_write on public.company_heads for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- ---------------------------------------------------------- admin_assignments
create policy admin_assignments_select on public.admin_assignments for select to authenticated
  using (admin_id = (select auth.uid())
         or (select private.can_admin_company(company_id))
         or (select private.can_hr_company(company_id)));
create policy admin_assignments_write on public.admin_assignments for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- ------------------------------------------------------------- hr_assignments
create policy hr_assignments_select on public.hr_assignments for select to authenticated
  using (hr_id = (select auth.uid()) or (select private.is_super_admin()));
create policy hr_assignments_write on public.hr_assignments for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- ----------------------------------------------------------------- audit_logs
create policy audit_logs_select on public.audit_logs for select to authenticated
  using ((select private.is_super_admin()));

-- Phase 1 / migration 5: default permission catalogue (configuration, not business data).
-- Super Admins can change these rows; RLS policies remain the enforcement layer.
insert into public.role_permissions (role, permission, description) values
  ('super_admin', '*', 'Full control of the group'),
  ('admin', 'employees.manage', 'Register and manage employees in assigned companies'),
  ('admin', 'tasks.manage', 'Create, assign, prioritise, edit and archive tasks in scope'),
  ('admin', 'tasks.review', 'Approve task submissions or request revisions'),
  ('admin', 'announcements.publish', 'Publish announcements to assigned companies'),
  ('admin', 'attendance.view', 'View attendance of employees in scope'),
  ('admin', 'tickets.review', 'Review and answer support tickets in scope'),
  ('admin', 'reports.company', 'View reports for assigned companies'),
  ('hr', 'employees.records', 'View and maintain employee records in scope'),
  ('hr', 'onboarding.verify', 'Approve or return first-login registrations'),
  ('hr', 'documents.view', 'View employee identity documents in scope'),
  ('hr', 'attendance.manage', 'Manage attendance records, policies and corrections'),
  ('hr', 'leave.manage', 'Approve or reject leave requests'),
  ('hr', 'policies.manage', 'Create, publish and archive HR policies'),
  ('hr', 'deductions.review', 'Review proposed salary deductions'),
  ('hr', 'reports.performance', 'Generate performance reports'),
  ('hr', 'tickets.respond', 'Respond to HR support tickets'),
  ('hr', 'announcements.publish', 'Publish HR announcements'),
  ('hr', 'sheets.sync', 'View and retry Google Sheets synchronisation'),
  ('employee', 'self.profile', 'View own profile'),
  ('employee', 'self.tasks', 'View and update own assigned tasks'),
  ('employee', 'self.attendance', 'Check in, check out and view own attendance'),
  ('employee', 'self.leave', 'Apply for leave'),
  ('employee', 'self.tickets', 'Create and follow own support tickets')
on conflict (role, permission) do nothing;
