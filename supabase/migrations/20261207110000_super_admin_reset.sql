-- Super Admin reset and edit controls.
--
--   super_admin_factory_reset   deletes every company, every non-Super-Admin
--                               account and all work data, and puts settings
--                               back to defaults. Only Super Admins remain.
--   super_admin_reset_person    signs one person out everywhere, clears their
--                               app PIN and phone notifications, and deletes
--                               their tasks, attendance, notes and tickets.
--   super_admin_delete_task     deletes one task for good.
--   super_admin_edit_attendance corrects one attendance day.
--   super_admin_delete_attendance deletes one attendance day.
--
-- Every function checks the caller is a Super Admin inside the database, so the
-- check holds whatever calls it. The two resets also need a typed confirmation.
-- The audit log is never cleared: each reset leaves an entry saying who ran it.
--
-- Files in Storage cannot be deleted from SQL, so the resets return the paths
-- of the files they orphaned and the server removes them with the Storage API.

-- ------------------------------------------------------------ helpers
create or replace function private.require_super_admin()
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not private.is_enabled(v_actor) or not private.is_super_admin(v_actor) then
    raise exception 'Only a Super Admin can do this' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

-- Sets every nullable column that points at one of p_people to null, in every
-- table that references public.profiles without a delete rule. Run after the
-- rows that must go have been deleted, so the profiles can then be removed.
create or replace function private.detach_people(p_people uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.profiles'::regclass
       and array_length(c.conkey, 1) = 1
       and c.confdeltype = 'a'
       and not a.attnotnull
  loop
    execute format('update %s set %I = null where %I = any($1)', r.tbl, r.col, r.col) using p_people;
  end loop;
end;
$$;

-- ------------------------------------------------------------ factory reset
create or replace function public.super_admin_factory_reset(p_confirm text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_super_admin();
  v_people uuid[];
  v_files jsonb;
  v_counts jsonb;
begin
  if coalesce(p_confirm, '') <> 'RESET EVERYTHING' then
    raise exception 'Type RESET EVERYTHING to confirm' using errcode = '22023';
  end if;

  select coalesce(array_agg(p.id), '{}') into v_people
    from public.profiles p
   where not private.is_protected_account(p.id);

  select jsonb_build_object(
           'task-attachments', coalesce((select jsonb_agg(storage_path) from public.task_attachments), '[]'::jsonb),
           'employee-documents', coalesce((select jsonb_agg(storage_path) from public.employee_documents where user_id = any(v_people)), '[]'::jsonb))
    into v_files;

  select jsonb_build_object(
           'people', cardinality(v_people),
           'companies', (select count(*) from public.companies),
           'tasks', (select count(*) from public.tasks),
           'attendance_days', (select count(*) from public.attendance_days),
           'tickets', (select count(*) from public.tickets),
           'notes', (select count(*) from public.personal_notes))
    into v_counts;

  perform private.begin_trusted_op();

  -- Work data, for everyone.
  delete from public.tasks;                -- assignees, comments, attachments, history cascade
  delete from public.attendance_days;
  delete from public.tickets;              -- messages cascade
  delete from public.personal_notes;       -- remarks cascade
  delete from public.notifications;
  delete from public.task_delegates;

  -- Company structure, for everyone (Super Admins keep their accounts and roles).
  delete from public.company_heads;
  delete from public.admin_assignments;
  delete from public.hr_assignments;
  delete from public.company_assignments;
  update public.employee_employment set primary_company_id = null, assigned_admin_id = null;
  update public.companies set default_reviewer = null;
  delete from public.departments;
  delete from public.companies;

  -- Everyone who is not a Super Admin.
  delete from public.hr_verifications where user_id = any(v_people);
  delete from public.employee_documents where user_id = any(v_people);
  delete from public.employee_emergency_contacts where user_id = any(v_people);
  delete from public.employee_onboarding where user_id = any(v_people);
  delete from public.employee_employment where user_id = any(v_people);
  delete from public.user_roles where user_id = any(v_people);
  perform private.detach_people(v_people);
  delete from public.profiles where id = any(v_people);  -- PINs, devices, preferences cascade
  delete from auth.users where id = any(v_people);       -- sign-in accounts and sessions

  -- Settings back to their defaults.
  delete from public.app_settings;
  insert into public.app_settings (id) values (true);

  perform private.end_trusted_op();

  perform private.write_audit('system.factory_reset', 'system', null, null, null, null, v_counts, v_actor);
  return jsonb_build_object('counts', v_counts, 'files', v_files);
end;
$$;

-- ------------------------------------------------------------ one person
create or replace function public.super_admin_reset_person(p_user uuid, p_confirm text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_super_admin();
  v_email text;
  v_files jsonb;
  v_counts jsonb;
begin
  if p_user = v_actor then
    raise exception 'You cannot reset your own account' using errcode = '22023';
  end if;
  select email into v_email from public.profiles where id = p_user;
  if not found then raise exception 'Account not found' using errcode = '22023'; end if;
  if lower(trim(coalesce(p_confirm, ''))) <> lower(v_email) then
    raise exception 'Type the person''s email address to confirm' using errcode = '22023';
  end if;

  select jsonb_build_object('task-attachments', coalesce(jsonb_agg(distinct a.storage_path), '[]'::jsonb))
    into v_files
    from public.task_attachments a
    join public.tasks t on t.id = a.task_id
   where t.created_by = p_user or a.uploaded_by = p_user;

  select jsonb_build_object(
           'tasks_created', (select count(*) from public.tasks where created_by = p_user),
           'tasks_assigned', (select count(*) from public.task_assignees where user_id = p_user),
           'attendance_days', (select count(*) from public.attendance_days where user_id = p_user),
           'tickets', (select count(*) from public.tickets where raised_by = p_user),
           'notes', (select count(*) from public.personal_notes where user_id = p_user))
    into v_counts;

  -- Their work data.
  delete from public.tasks where created_by = p_user;
  delete from public.task_assignees where user_id = p_user;
  delete from public.task_comments where author_id = p_user;
  delete from public.task_attachments where uploaded_by = p_user;
  delete from public.attendance_days where user_id = p_user;
  delete from public.tickets where raised_by = p_user;
  delete from public.ticket_messages where author_id = p_user;
  delete from public.personal_notes where user_id = p_user;
  delete from public.notifications where user_id = p_user;

  -- A fresh login: no app PIN, no phones getting notifications, signed out everywhere.
  -- The server then replaces the password and emails a set-password link.
  delete from public.app_pins where user_id = p_user;
  delete from public.push_subscriptions where user_id = p_user;
  delete from auth.sessions where user_id = p_user;

  perform private.write_audit('profiles.reset', 'profiles', p_user::text, null, null, null, v_counts, v_actor);
  return jsonb_build_object('counts', v_counts, 'files', v_files, 'email', v_email);
end;
$$;

-- ------------------------------------------------------------ single records
create or replace function public.super_admin_delete_task(p_task uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_super_admin();
  v_files jsonb;
begin
  select jsonb_build_object('task-attachments', coalesce(jsonb_agg(storage_path), '[]'::jsonb))
    into v_files from public.task_attachments where task_id = p_task;
  delete from public.tasks where id = p_task;
  if not found then raise exception 'Task not found' using errcode = '22023'; end if;
  return jsonb_build_object('files', v_files);
end;
$$;

create or replace function public.super_admin_edit_attendance(
  p_id uuid, p_check_in timestamptz, p_check_out timestamptz, p_status public.attendance_status, p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_super_admin();
begin
  if p_check_in is null then raise exception 'Enter the check-in time' using errcode = '22023'; end if;
  if p_check_out is not null and p_check_out <= p_check_in then
    raise exception 'Check-out must be after check-in' using errcode = '22023';
  end if;
  if p_check_out is null and p_status <> 'open' then
    raise exception 'A day without a check-out can only be open' using errcode = '22023';
  end if;
  update public.attendance_days
     set check_in_at = p_check_in,
         check_out_at = p_check_out,
         worked_minutes = case when p_check_out is null then null
                               else floor(extract(epoch from (p_check_out - p_check_in)) / 60)::integer end,
         status = p_status,
         review_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), review_note),
         reviewed_by = case when p_status in ('approved', 'flagged') then v_actor else reviewed_by end,
         reviewed_at = case when p_status in ('approved', 'flagged') then now() else reviewed_at end
   where id = p_id;
  if not found then raise exception 'Attendance record not found' using errcode = '22023'; end if;
end;
$$;

create or replace function public.super_admin_delete_attendance(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_super_admin();
begin
  delete from public.attendance_days where id = p_id;
  if not found then raise exception 'Attendance record not found' using errcode = '22023'; end if;
end;
$$;

-- ------------------------------------------------------------ grants
revoke all on function private.require_super_admin() from public, anon;
revoke all on function private.detach_people(uuid[]) from public, anon, authenticated;
revoke all on function public.super_admin_factory_reset(text) from public, anon;
revoke all on function public.super_admin_reset_person(uuid, text) from public, anon;
revoke all on function public.super_admin_delete_task(uuid) from public, anon;
revoke all on function public.super_admin_edit_attendance(uuid, timestamptz, timestamptz, public.attendance_status, text) from public, anon;
revoke all on function public.super_admin_delete_attendance(uuid) from public, anon;
grant execute on function private.require_super_admin() to authenticated;
grant execute on function public.super_admin_factory_reset(text) to authenticated;
grant execute on function public.super_admin_reset_person(uuid, text) to authenticated;
grant execute on function public.super_admin_delete_task(uuid) to authenticated;
grant execute on function public.super_admin_edit_attendance(uuid, timestamptz, timestamptz, public.attendance_status, text) to authenticated;
grant execute on function public.super_admin_delete_attendance(uuid) to authenticated;
