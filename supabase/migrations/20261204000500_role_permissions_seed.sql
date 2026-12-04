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
