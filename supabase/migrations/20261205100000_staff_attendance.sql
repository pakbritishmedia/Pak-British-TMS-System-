-- Several companies and positions per person, working hours, task ratings,
-- system and company settings, tickets,
-- daily attendance with senior review, and performance figures.

-- ============================================================ placements
-- One person may hold several positions, in one or more companies.
alter table public.company_assignments
  add column reports_to uuid references public.profiles (id),
  add column work_start time,
  add column work_end time,
  add column work_days smallint[] not null default '{1,2,3,4,5,6}',
  add column grace_minutes smallint not null default 15 check (grace_minutes between 0 and 180),
  add constraint company_assignments_work_days check (work_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  add constraint company_assignments_hours check (work_start is null or work_end is null or work_end <> work_start);
create index company_assignments_reports_to_idx on public.company_assignments (reports_to);

-- The same position twice in one company is still refused; different positions are allowed.
drop index public.company_assignments_one_active;
create unique index company_assignments_one_position
  on public.company_assignments (user_id, company_id, lower(coalesce(designation, '')))
  where status = 'active';

-- Senior of a person: anyone named as reports_to on one of their active positions.
create or replace function private.is_senior_of(target uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and exists (
    select 1 from public.company_assignments ca
    where ca.user_id = target and ca.status = 'active' and ca.reports_to = uid
  );
$$;

-- Seniors can see the people who report to them.
create or replace function private.can_view_user(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (target = auth.uid() and private.is_enabled(target))
      or private.is_super_admin()
      or private.admin_reaches_user(target)
      or private.hr_reaches_user(target)
      or private.is_senior_of(target);
$$;

-- Who reviews a person's day and work: their seniors, their admins, HR, Super Admin.
create or replace function private.can_review_person(target uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select target <> uid and private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or private.is_senior_of(target, uid)
    or private.admin_reaches_user(target, uid)
    or private.hr_reaches_user(target, uid)
  );
$$;

-- People to notify when a person's day needs review: seniors first, else their admins.
create or replace function private.reviewers_for(target uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  with seniors as (
    select distinct ca.reports_to as id from public.company_assignments ca
    where ca.user_id = target and ca.status = 'active' and ca.reports_to is not null and ca.reports_to <> target
  ),
  admins as (
    select distinct a.admin_id as id
    from public.admin_assignments a
    join public.company_assignments ca on ca.company_id = a.company_id and ca.status = 'active'
    where ca.user_id = target and a.status = 'active' and a.admin_id <> target
      and (a.department_id is null or a.department_id = ca.department_id)
  )
  select id from seniors
  union
  select id from admins where not exists (select 1 from seniors);
$$;

-- Add or change a position. Admins of the company or Super Admin; never one's own.
create or replace function public.save_assignment(
  p_id uuid,
  p_user uuid,
  p_company uuid,
  p_department uuid default null,
  p_designation text default null,
  p_is_primary boolean default false,
  p_reports_to uuid default null,
  p_work_start time default null,
  p_work_end time default null,
  p_work_days smallint[] default '{1,2,3,4,5,6}',
  p_grace_minutes smallint default 15
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old public.company_assignments;
  v_id uuid := p_id;
  v_primary boolean := coalesce(p_is_primary, false);
begin
  if v_actor is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not private.can_admin_company(p_company) then
    raise exception 'You cannot place people in this company' using errcode = '42501';
  end if;
  if p_user = v_actor and not private.is_super_admin() then
    raise exception 'You cannot change your own positions' using errcode = '42501';
  end if;
  if private.is_protected_account(p_user) and not private.is_super_admin() then
    raise exception 'Only a Super Admin can change a Super Admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Account not found' using errcode = '22023';
  end if;
  if p_department is not null and not exists (select 1 from public.departments where id = p_department and company_id = p_company) then
    raise exception 'That department is not part of the chosen company' using errcode = '22023';
  end if;
  if p_reports_to is not null and (p_reports_to = p_user or not exists (select 1 from public.profiles where id = p_reports_to)) then
    raise exception 'Choose someone else as the senior' using errcode = '22023';
  end if;
  if length(coalesce(p_designation, '')) > 120 then
    raise exception 'The position title is too long' using errcode = '22023';
  end if;

  if p_id is not null then
    select * into v_old from public.company_assignments where id = p_id and user_id = p_user and status = 'active' for update;
    if not found then raise exception 'Position not found' using errcode = '22023'; end if;
    if not private.can_admin_company(v_old.company_id) then
      raise exception 'You cannot change positions in that company' using errcode = '42501';
    end if;
  end if;

  -- The first active position is always the primary one.
  if not exists (select 1 from public.company_assignments where user_id = p_user and status = 'active' and id is distinct from p_id) then
    v_primary := true;
  end if;
  if v_primary then
    update public.company_assignments set is_primary = false
     where user_id = p_user and status = 'active' and is_primary and id is distinct from p_id;
  end if;

  if p_id is null then
    insert into public.company_assignments (user_id, company_id, department_id, designation, is_primary, assigned_by,
                                            reports_to, work_start, work_end, work_days, grace_minutes)
    values (p_user, p_company, p_department, nullif(trim(coalesce(p_designation, '')), ''), v_primary, v_actor,
            p_reports_to, p_work_start, p_work_end, coalesce(p_work_days, '{1,2,3,4,5,6}'), coalesce(p_grace_minutes, 15))
    returning id into v_id;
  else
    update public.company_assignments
       set company_id = p_company, department_id = p_department,
           designation = nullif(trim(coalesce(p_designation, '')), ''),
           is_primary = v_primary,
           reports_to = p_reports_to, work_start = p_work_start, work_end = p_work_end,
           work_days = coalesce(p_work_days, '{1,2,3,4,5,6}'), grace_minutes = coalesce(p_grace_minutes, 15)
     where id = p_id;
    -- Keep one primary: if this was primary and is no longer, promote the oldest other one.
    if v_old.is_primary and not v_primary then
      update public.company_assignments set is_primary = true
       where id = (select id from public.company_assignments
                    where user_id = p_user and status = 'active' and id <> p_id order by created_at limit 1);
      if not found then
        update public.company_assignments set is_primary = true where id = p_id;
      end if;
    end if;
  end if;

  update public.employee_employment
     set primary_company_id = (select company_id from public.company_assignments where user_id = p_user and status = 'active' and is_primary limit 1)
   where user_id = p_user;
  return v_id;
end;
$$;

-- End a position (kept for history). The last position cannot be ended here.
create or replace function public.end_assignment(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.company_assignments;
begin
  select * into v from public.company_assignments where id = p_id and status = 'active' for update;
  if not found then raise exception 'Position not found' using errcode = '22023'; end if;
  if not private.can_admin_company(v.company_id) or (v.user_id = auth.uid() and not private.is_super_admin()) then
    raise exception 'You cannot change this position' using errcode = '42501';
  end if;
  if private.is_protected_account(v.user_id) and not private.is_super_admin() then
    raise exception 'Only a Super Admin can change a Super Admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.company_assignments where user_id = v.user_id and status = 'active' and id <> p_id) then
    raise exception 'This is their only position. Add another one first, or deactivate the account instead.' using errcode = '22023';
  end if;
  update public.company_assignments set status = 'archived', is_primary = false, end_date = greatest(current_date, start_date) where id = p_id;
  if v.is_primary then
    update public.company_assignments set is_primary = true
     where id = (select id from public.company_assignments where user_id = v.user_id and status = 'active' order by created_at limit 1);
  end if;
  update public.employee_employment
     set primary_company_id = (select company_id from public.company_assignments where user_id = v.user_id and status = 'active' and is_primary limit 1)
   where user_id = v.user_id;
end;
$$;

-- HR coverage across several companies (Super Admin). An empty list means central HR.
create or replace function public.set_hr_companies(p_user uuid, p_companies uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then raise exception 'Only a Super Admin can change HR coverage' using errcode = '42501'; end if;
  if not private.has_role('hr', p_user) then raise exception 'This person is not an HR officer' using errcode = '22023'; end if;
  update public.hr_assignments set status = 'archived' where hr_id = p_user and status = 'active';
  if coalesce(array_length(p_companies, 1), 0) = 0 then
    insert into public.hr_assignments (hr_id, company_id, assigned_by) values (p_user, null, auth.uid());
  else
    insert into public.hr_assignments (hr_id, company_id, assigned_by)
    select p_user, c, auth.uid() from (select distinct unnest(p_companies) as c) x
    where exists (select 1 from public.companies where id = x.c);
  end if;
end;
$$;

-- Admin scope across several companies (Super Admin). Whole companies only.
create or replace function public.set_admin_companies(p_user uuid, p_companies uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then raise exception 'Only a Super Admin can change Admin scope' using errcode = '42501'; end if;
  if not private.has_role('admin', p_user) then raise exception 'This person is not an Admin' using errcode = '22023'; end if;
  if coalesce(array_length(p_companies, 1), 0) = 0 then raise exception 'Choose at least one company' using errcode = '22023'; end if;
  -- Keep existing department-limited scopes for companies still chosen.
  update public.admin_assignments set status = 'archived'
   where admin_id = p_user and status = 'active' and not (company_id = any (p_companies));
  insert into public.admin_assignments (admin_id, company_id, assigned_by)
  select p_user, c, auth.uid() from (select distinct unnest(p_companies) as c) x
  where exists (select 1 from public.companies where id = x.c)
    and not exists (select 1 from public.admin_assignments a where a.admin_id = p_user and a.company_id = x.c and a.status = 'active');
end;
$$;

-- ============================================================ task ratings
alter table public.tasks
  add column rating smallint check (rating between 1 and 5),
  add column rating_note text check (rating_note is null or length(rating_note) <= 2000),
  add column rated_by uuid references public.profiles (id),
  add column rated_at timestamptz;
create index tasks_rated_by_idx on public.tasks (rated_by);

-- A manager rates a completed task (1 to 5). Rating again replaces the earlier one.
create or replace function public.rate_task(p_task uuid, p_rating smallint, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tasks;
  v_user uuid;
begin
  select * into k from public.tasks where id = p_task;
  if not found then raise exception 'Task not found' using errcode = '22023'; end if;
  if not private.can_manage_task(p_task) then raise exception 'Only a manager of this task can rate it' using errcode = '42501'; end if;
  if not private.is_super_admin() and not private.setting('admin_can_rate_tasks') then
    raise exception 'Only a Super Admin can rate tasks right now' using errcode = '42501';
  end if;
  if k.status <> 'completed' then raise exception 'Approve the task as completed before rating it' using errcode = '22023'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose a rating from 1 to 5' using errcode = '22023'; end if;

  update public.tasks
     set rating = p_rating, rating_note = nullif(trim(coalesce(p_note, '')), ''), rated_by = auth.uid(), rated_at = now()
   where id = p_task;
  insert into public.task_events (task_id, actor_id, kind, detail)
  values (p_task, auth.uid(), 'rated', jsonb_build_object('rating', p_rating));
  for v_user in select user_id from public.task_assignees where task_id = p_task loop
    perform private.notify(v_user, 'task_rated', 'Your task was rated ' || p_rating || '/5', k.title, '/tasks/' || p_task, 'task', p_task::text);
  end loop;
end;
$$;

-- Approve a submitted task and rate it in one step.
create or replace function public.approve_task(p_task uuid, p_rating smallint default null, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_rating is null and private.setting('task_rating_required')
     and (private.is_super_admin() or private.setting('admin_can_rate_tasks')) then
    raise exception 'Give the task a rating from 1 to 5' using errcode = '22023';
  end if;
  perform public.change_task_status(p_task, 'completed', p_note);
  if p_rating is not null then perform public.rate_task(p_task, p_rating, p_note); end if;
end;
$$;

-- ============================================================ attendance
create type public.attendance_status as enum ('open', 'submitted', 'approved', 'flagged');

create table public.attendance_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  work_date date not null,
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz,
  check_in_note text check (check_in_note is null or length(check_in_note) <= 500),
  check_out_note text check (check_out_note is null or length(check_out_note) <= 1000),
  expected_start time,
  expected_end time,
  late_minutes integer not null default 0,
  worked_minutes integer,
  status public.attendance_status not null default 'open',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  behaviour_rating smallint check (behaviour_rating between 1 and 5),
  review_note text check (review_note is null or length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, work_date)
);
create index attendance_days_date_idx on public.attendance_days (work_date desc);
create index attendance_days_status_idx on public.attendance_days (status) where status = 'submitted';
create index attendance_days_reviewed_by_idx on public.attendance_days (reviewed_by);
create trigger set_updated_at before update on public.attendance_days for each row execute function private.set_updated_at();
create trigger audit_changes after insert or update or delete on public.attendance_days for each row execute function private.audit_row_change('id');

alter table public.attendance_days enable row level security;
revoke all on public.attendance_days from anon, authenticated;
grant select on public.attendance_days to authenticated;
grant all on public.attendance_days to service_role;
create policy attendance_days_select on public.attendance_days for select to authenticated
  using ((select private.can_view_user(user_id)));

-- Today in Pakistan time, and the person's expected hours for that weekday
-- (earliest start and latest end across their active positions).
create or replace function private.pk_today()
returns date
language sql stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi')::date; $$;

create or replace function private.expected_hours(p_user uuid, p_date date)
returns table (start_time time, end_time time, grace smallint)
language sql stable security definer
set search_path = ''
as $$
  select min(ca.work_start), max(ca.work_end), coalesce(min(ca.grace_minutes), 15)::smallint
  from public.company_assignments ca
  where ca.user_id = p_user and ca.status = 'active'
    and extract(isodow from p_date)::smallint = any (ca.work_days);
$$;

create or replace function public.check_in(p_note text default null)
returns public.attendance_days
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_date date := private.pk_today();
  v_start time; v_end time; v_grace smallint;
  v_late integer := 0;
  v_row public.attendance_days;
begin
  if v_user is null or not private.is_enabled(v_user) then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.company_assignments where user_id = v_user and status = 'active') then
    raise exception 'You have no active position, so attendance is not recorded' using errcode = '22023';
  end if;
  if exists (select 1 from public.attendance_days where user_id = v_user and work_date = v_date) then
    raise exception 'You have already checked in today' using errcode = '22023';
  end if;
  select start_time, end_time, grace into v_start, v_end, v_grace from private.expected_hours(v_user, v_date);
  if v_start is not null then
    v_late := greatest(0, floor(extract(epoch from ((now() at time zone 'Asia/Karachi')::time - v_start)) / 60)::integer - v_grace);
  end if;
  if v_late > 0 and private.setting('late_note_required') and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'You are late today. Add a short note saying why.' using errcode = '22023';
  end if;
  insert into public.attendance_days (user_id, work_date, check_in_note, expected_start, expected_end, late_minutes)
  values (v_user, v_date, nullif(trim(coalesce(p_note, '')), ''), v_start, v_end, v_late)
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.check_out(p_note text default null)
returns public.attendance_days
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row public.attendance_days;
  v_name text;
  v_reviewer uuid;
begin
  if v_user is null or not private.is_enabled(v_user) then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into v_row from public.attendance_days
   where user_id = v_user and check_out_at is null
   order by work_date desc limit 1 for update;
  if not found then raise exception 'Check in first' using errcode = '22023'; end if;
  update public.attendance_days
     set check_out_at = now(),
         check_out_note = nullif(trim(coalesce(p_note, '')), ''),
         worked_minutes = floor(extract(epoch from (now() - check_in_at)) / 60)::integer,
         status = case when private.setting('attendance_review_required') then 'submitted' else 'approved' end::public.attendance_status
   where id = v_row.id
  returning * into v_row;
  if v_row.status = 'approved' then return v_row; end if;

  select full_name into v_name from public.profiles where id = v_user;
  for v_reviewer in select * from private.reviewers_for(v_user) loop
    perform private.notify(v_reviewer, 'attendance_review', 'Attendance to review: ' || coalesce(nullif(v_name, ''), 'a team member'),
                           to_char(v_row.work_date, 'DD Mon YYYY'), '/attendance/review', 'attendance', v_row.id::text);
  end loop;
  return v_row;
end;
$$;

-- Senior's day-end review: approve or flag, with a behaviour rating.
create or replace function public.review_attendance(p_id uuid, p_decision text, p_behaviour smallint default null, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.attendance_days;
begin
  select * into v from public.attendance_days where id = p_id for update;
  if not found then raise exception 'Attendance record not found' using errcode = '22023'; end if;
  if not private.can_review_person(v.user_id) then raise exception 'You cannot review this person''s attendance' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'flagged') then raise exception 'Choose approve or flag' using errcode = '22023'; end if;
  if p_behaviour is not null and p_behaviour not between 1 and 5 then raise exception 'Behaviour is rated 1 to 5' using errcode = '22023'; end if;
  if p_decision = 'flagged' and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'Add a note saying what is wrong' using errcode = '22023';
  end if;
  update public.attendance_days
     set status = p_decision::public.attendance_status, behaviour_rating = p_behaviour,
         review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id;
  perform private.notify(v.user_id, 'attendance_reviewed',
                         case p_decision when 'approved' then 'Attendance approved' else 'Attendance flagged' end,
                         to_char(v.work_date, 'DD Mon YYYY') || coalesce(': ' || nullif(trim(coalesce(p_note, '')), ''), ''),
                         '/attendance', 'attendance', p_id::text);
end;
$$;

-- ============================================================ performance
-- Weekly figures for the last p_weeks weeks (Monday-based, Pakistan time).
create or replace function public.performance_summary(p_user uuid, p_weeks integer default 8)
returns table (
  week_start date,
  tasks_completed integer,
  avg_task_rating numeric,
  on_time_tasks integer,
  days_present integer,
  days_on_time integer,
  avg_behaviour numeric,
  late_minutes integer
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.can_view_user(p_user) then raise exception 'You cannot view this person' using errcode = '42501'; end if;
  return query
  with weeks as (
    select (date_trunc('week', private.pk_today()::timestamp)::date - (7 * g)) as ws
    from generate_series(0, least(greatest(coalesce(p_weeks, 8), 1), 26) - 1) g
  ),
  t as (
    select date_trunc('week', (k.completed_at at time zone 'Asia/Karachi'))::date as ws,
           count(*)::integer as n, avg(k.rating) as r,
           count(*) filter (where k.due_at is null or k.completed_at <= k.due_at)::integer as on_time
    from public.tasks k join public.task_assignees a on a.task_id = k.id and a.user_id = p_user
    where k.status = 'completed' and k.completed_at is not null
    group by 1
  ),
  d as (
    select date_trunc('week', ad.work_date::timestamp)::date as ws,
           count(*)::integer as n,
           count(*) filter (where ad.late_minutes = 0)::integer as on_time,
           avg(ad.behaviour_rating) as b, coalesce(sum(ad.late_minutes), 0)::integer as late
    from public.attendance_days ad where ad.user_id = p_user
    group by 1
  )
  select w.ws, coalesce(t.n, 0), round(t.r, 2), coalesce(t.on_time, 0),
         coalesce(d.n, 0), coalesce(d.on_time, 0), round(d.b, 2), coalesce(d.late, 0)
  from weeks w left join t on t.ws = w.ws left join d on d.ws = w.ws
  order by w.ws;
end;
$$;

-- ============================================================ settings
-- One row of system-wide settings, changed by Super Admin only.
create table public.app_settings (
  id boolean primary key default true check (id),
  default_work_start time not null default '09:00',
  default_work_end time not null default '17:00',
  default_work_days smallint[] not null default '{1,2,3,4,5,6}' check (default_work_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  default_grace_minutes smallint not null default 15 check (default_grace_minutes between 0 and 180),
  attendance_review_required boolean not null default true,
  late_note_required boolean not null default false,
  task_rating_required boolean not null default true,
  admin_can_invite_employees boolean not null default true,
  admin_can_edit_employees boolean not null default true,
  admin_can_suspend_employees boolean not null default false,
  admin_can_rate_tasks boolean not null default true,
  employees_see_performance boolean not null default true,
  google_sheet_id text check (google_sheet_id is null or google_sheet_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  google_sync_enabled boolean not null default false,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (true);
create index app_settings_updated_by_idx on public.app_settings (updated_by);
create trigger set_updated_at before update on public.app_settings for each row execute function private.set_updated_at();
create trigger audit_changes after update on public.app_settings for each row execute function private.audit_row_change('id');
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
grant all on public.app_settings to service_role;
create policy app_settings_select on public.app_settings for select to authenticated using (true);

create or replace function private.setting(name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce((to_jsonb(s) ->> name)::boolean, false) from public.app_settings s limit 1; $$;

create or replace function public.update_app_settings(p jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sheet text := nullif(trim(coalesce(p ->> 'google_sheet_id', '')), '');
begin
  if not private.is_super_admin() then raise exception 'Only a Super Admin can change system settings' using errcode = '42501'; end if;
  update public.app_settings set
    default_work_start = coalesce((p ->> 'default_work_start')::time, default_work_start),
    default_work_end = coalesce((p ->> 'default_work_end')::time, default_work_end),
    default_work_days = coalesce((select array_agg(x::smallint order by x::smallint) from jsonb_array_elements_text(p -> 'default_work_days') x), default_work_days),
    default_grace_minutes = coalesce((p ->> 'default_grace_minutes')::smallint, default_grace_minutes),
    attendance_review_required = coalesce((p ->> 'attendance_review_required')::boolean, attendance_review_required),
    late_note_required = coalesce((p ->> 'late_note_required')::boolean, late_note_required),
    task_rating_required = coalesce((p ->> 'task_rating_required')::boolean, task_rating_required),
    admin_can_invite_employees = coalesce((p ->> 'admin_can_invite_employees')::boolean, admin_can_invite_employees),
    admin_can_edit_employees = coalesce((p ->> 'admin_can_edit_employees')::boolean, admin_can_edit_employees),
    admin_can_suspend_employees = coalesce((p ->> 'admin_can_suspend_employees')::boolean, admin_can_suspend_employees),
    admin_can_rate_tasks = coalesce((p ->> 'admin_can_rate_tasks')::boolean, admin_can_rate_tasks),
    employees_see_performance = coalesce((p ->> 'employees_see_performance')::boolean, employees_see_performance),
    google_sheet_id = case when p ? 'google_sheet_id' then v_sheet else google_sheet_id end,
    google_sync_enabled = coalesce((p ->> 'google_sync_enabled')::boolean, google_sync_enabled),
    updated_by = auth.uid()
  where id;
end;
$$;

-- Company working hours and default senior, set by the company's admins or Super Admin.
alter table public.companies
  add column work_start time,
  add column work_end time,
  add column work_days smallint[] check (work_days is null or work_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  add column grace_minutes smallint check (grace_minutes is null or grace_minutes between 0 and 180),
  add column default_reviewer uuid references public.profiles (id);
create index companies_default_reviewer_idx on public.companies (default_reviewer);

create or replace function public.update_company_settings(
  p_company uuid, p_work_start time, p_work_end time, p_work_days smallint[], p_grace_minutes smallint, p_default_reviewer uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_admin_company(p_company) then raise exception 'You cannot change this company''s settings' using errcode = '42501'; end if;
  if p_work_start is not null and p_work_end is not null and p_work_start = p_work_end then
    raise exception 'Start and end time cannot be the same' using errcode = '22023';
  end if;
  if p_default_reviewer is not null and not private.is_enabled(p_default_reviewer) then
    raise exception 'Choose an active person as the default reviewer' using errcode = '22023';
  end if;
  update public.companies
     set work_start = p_work_start, work_end = p_work_end,
         work_days = case when coalesce(array_length(p_work_days, 1), 0) = 0 then null else p_work_days end,
         grace_minutes = p_grace_minutes, default_reviewer = p_default_reviewer
   where id = p_company;
end;
$$;

-- Expected hours: the position's own hours, else its company's, else the system default.
create or replace function private.expected_hours(p_user uuid, p_date date)
returns table (start_time time, end_time time, grace smallint)
language sql stable security definer
set search_path = ''
as $$
  with s as (select * from public.app_settings limit 1),
  p as (
    select coalesce(ca.work_start, c.work_start, s.default_work_start) as ws,
           coalesce(ca.work_end, c.work_end, s.default_work_end) as we,
           coalesce(ca.grace_minutes, c.grace_minutes, s.default_grace_minutes) as g,
           case when ca.work_start is not null then ca.work_days else coalesce(c.work_days, s.default_work_days) end as days
    from public.company_assignments ca
    join public.companies c on c.id = ca.company_id
    cross join s
    where ca.user_id = p_user and ca.status = 'active'
  )
  select min(ws), max(we), coalesce(min(g), 15)::smallint from p
  where extract(isodow from p_date)::smallint = any (days);
$$;

-- Reviewers: the person's seniors, else their companies' default reviewer, else their admins.
create or replace function private.reviewers_for(target uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  with seniors as (
    select distinct ca.reports_to as id from public.company_assignments ca
    where ca.user_id = target and ca.status = 'active' and ca.reports_to is not null and ca.reports_to <> target
  ),
  defaults as (
    select distinct c.default_reviewer as id from public.company_assignments ca join public.companies c on c.id = ca.company_id
    where ca.user_id = target and ca.status = 'active' and c.default_reviewer is not null and c.default_reviewer <> target
  ),
  admins as (
    select distinct a.admin_id as id
    from public.admin_assignments a
    join public.company_assignments ca on ca.company_id = a.company_id and ca.status = 'active'
    where ca.user_id = target and a.status = 'active' and a.admin_id <> target
      and (a.department_id is null or a.department_id = ca.department_id)
  )
  select id from seniors
  union select id from defaults where not exists (select 1 from seniors)
  union select id from admins where not exists (select 1 from seniors) and not exists (select 1 from defaults);
$$;

-- A company's default reviewer may review its people too.
create or replace function private.can_review_person(target uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select target <> uid and private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or private.is_senior_of(target, uid)
    or private.admin_reaches_user(target, uid)
    or private.hr_reaches_user(target, uid)
    or exists (select 1 from public.company_assignments ca join public.companies c on c.id = ca.company_id
               where ca.user_id = target and ca.status = 'active' and c.default_reviewer = uid)
  );
$$;

-- ============================================================ task rules
-- Admins (and Super Admin) manage tasks, but nobody manages a task they are
-- working on themselves, except a Super Admin.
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
      )
    ))
  );
$$;

-- Assignees: anyone active placed in the task's company (and department), including
-- HR and staff with several positions. Only a Super Admin may assign a task to an Admin.
create or replace function private.set_assignees(t uuid, people uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tasks;
  p uuid;
  v_next integer;
begin
  select * into k from public.tasks where id = t;
  foreach p in array coalesce(people, '{}') loop
    if private.has_role('admin', p) and not private.is_super_admin() then
      raise exception 'Only a Super Admin can assign tasks to an Admin' using errcode = '42501';
    end if;
    if not private.is_enabled(p) then
      raise exception 'Every assignee must have an active account' using errcode = '22023';
    end if;
    if not (
      exists (
        select 1 from public.company_assignments ca
        where ca.user_id = p and ca.company_id = k.company_id and ca.status = 'active'
          and (k.department_id is null or ca.department_id = k.department_id)
      )
      or (private.has_role('admin', p) and k.company_id in (select private.admin_company_ids(p)))
    ) then
      raise exception 'Every assignee must work in this company or department' using errcode = '22023';
    end if;
  end loop;

  for p in select a.user_id from public.task_assignees a where a.task_id = t and not (a.user_id = any (coalesce(people, '{}'))) loop
    if private.has_role('admin', p) and not private.is_super_admin() then
      raise exception 'Only a Super Admin can remove an Admin from a task' using errcode = '42501';
    end if;
    delete from public.task_assignees where task_id = t and user_id = p;
    perform private.log_task(t, 'unassigned', null, null, jsonb_build_object('user_id', p));
  end loop;

  foreach p in array coalesce(people, '{}') loop
    if not exists (select 1 from public.task_assignees where task_id = t and user_id = p) then
      select coalesce(max(sort_order), 0) + 1 into v_next from public.task_assignees where user_id = p;
      insert into public.task_assignees (task_id, user_id, sort_order, assigned_by) values (t, p, v_next, auth.uid());
      perform private.log_task(t, 'assigned', null, null, jsonb_build_object('user_id', p));
      perform private.notify(p, 'task.assigned', 'New task assigned', k.title, '/tasks/' || t, 'tasks', t::text);
    end if;
  end loop;
end;
$$;

-- ============================================================ admins edit employees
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
  if v_actor is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into v_old from public.profiles where id = p_user for update;
  if not found then raise exception 'Account not found' using errcode = '22023'; end if;
  v_status := coalesce(p_account_status, v_old.account_status);
  -- Admins may edit the employees of their companies when the settings allow it.
  if not private.is_super_admin() then
    if not (private.has_role('admin') and private.setting('admin_can_edit_employees')) then
      raise exception 'Only a Super Admin can edit account details' using errcode = '42501';
    end if;
    if p_user = v_actor or private.has_role('admin', p_user) or private.has_role('hr', p_user)
       or private.is_protected_account(p_user) or not private.admin_reaches_user(p_user) then
      raise exception 'Admins can only edit employees of their own companies' using errcode = '42501';
    end if;
    if v_status is distinct from v_old.account_status and not private.setting('admin_can_suspend_employees') then
      raise exception 'Only a Super Admin can change account status' using errcode = '42501';
    end if;
    if p_company is not null and not private.can_admin_company(p_company) then
      raise exception 'You cannot place people in that company' using errcode = '42501';
    end if;
  end if;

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


-- ============================================================ tickets
-- Anyone raises a ticket; only they, the Admins of the ticket's company and Super Admin see it.
create type public.ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  raised_by uuid not null references public.profiles (id) on delete restrict,
  company_id uuid references public.companies (id) on delete restrict,
  category text not null check (category in ('it', 'hr', 'payroll', 'facilities', 'work', 'other')),
  priority public.task_priority not null default 'medium',
  subject text not null check (length(subject) between 3 and 200),
  description text not null check (length(description) between 3 and 5000),
  status public.ticket_status not null default 'open',
  handled_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tickets_raised_by_idx on public.tickets (raised_by, created_at desc);
create index tickets_company_idx on public.tickets (company_id, status);
create index tickets_handled_by_idx on public.tickets (handled_by);
create trigger set_updated_at before update on public.tickets for each row execute function private.set_updated_at();
create trigger audit_changes after insert or update or delete on public.tickets for each row execute function private.audit_row_change('id');

create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);
create index ticket_messages_author_idx on public.ticket_messages (author_id);

create or replace function private.can_handle_ticket(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or exists (
      select 1 from public.tickets k
      where k.id = t and k.raised_by <> uid and private.has_role('admin', uid) and (
        k.company_id in (select private.admin_company_ids(uid))
        or (k.company_id is null and private.admin_reaches_user(k.raised_by, uid))
      )
    )
  );
$$;

create or replace function private.can_view_ticket(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.can_handle_ticket(t, uid)
      or (private.is_enabled(uid) and exists (select 1 from public.tickets k where k.id = t and k.raised_by = uid));
$$;

alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
revoke all on public.tickets, public.ticket_messages from anon, authenticated;
grant select on public.tickets, public.ticket_messages to authenticated;
grant all on public.tickets, public.ticket_messages to service_role;
create policy tickets_select on public.tickets for select to authenticated using ((select private.can_view_ticket(id)));
create policy ticket_messages_select on public.ticket_messages for select to authenticated using ((select private.can_view_ticket(ticket_id)));

create or replace function private.ticket_handlers(t uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select ur.user_id from public.user_roles ur where ur.role = 'super_admin' and private.is_enabled(ur.user_id)
  union
  select a.admin_id from public.tickets k join public.admin_assignments a on a.status = 'active'
  where k.id = t and private.is_enabled(a.admin_id) and a.admin_id <> k.raised_by and (
    a.company_id = k.company_id
    or (k.company_id is null and a.company_id in (select ca.company_id from public.company_assignments ca where ca.user_id = k.raised_by and ca.status = 'active'))
  );
$$;

create or replace function public.create_ticket(p_category text, p_subject text, p_description text, p_priority public.task_priority default 'medium', p_company uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_user uuid;
  v_no bigint;
begin
  if auth.uid() is null or not private.is_enabled(auth.uid()) then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_company is not null and not (
    private.is_super_admin()
    or exists (select 1 from public.company_assignments where user_id = auth.uid() and company_id = p_company and status = 'active')
    or p_company in (select private.admin_company_ids())
    or p_company in (select private.hr_company_ids())
  ) then
    raise exception 'Choose one of your own companies' using errcode = '22023';
  end if;
  insert into public.tickets (raised_by, company_id, category, priority, subject, description)
  values (auth.uid(), p_company, p_category, coalesce(p_priority, 'medium'), trim(p_subject), trim(p_description))
  returning id, number into v_id, v_no;
  for v_user in select * from private.ticket_handlers(v_id) loop
    if v_user <> auth.uid() then
      perform private.notify(v_user, 'ticket.new', 'New ticket #' || v_no, trim(p_subject), '/tickets/' || v_id, 'tickets', v_id::text);
    end if;
  end loop;
  return v_id;
end;
$$;

create or replace function public.reply_ticket(p_ticket uuid, p_body text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tickets;
  v_user uuid;
begin
  if not private.can_view_ticket(p_ticket) then raise exception 'You cannot reply to this ticket' using errcode = '42501'; end if;
  select * into k from public.tickets where id = p_ticket;
  if k.status = 'closed' then raise exception 'This ticket is closed' using errcode = '22023'; end if;
  insert into public.ticket_messages (ticket_id, author_id, body) values (p_ticket, auth.uid(), trim(p_body));
  if auth.uid() = k.raised_by then
    for v_user in select * from private.ticket_handlers(p_ticket) loop
      if v_user <> auth.uid() then
        perform private.notify(v_user, 'ticket.reply', 'Reply on ticket #' || k.number, k.subject, '/tickets/' || p_ticket, 'tickets', p_ticket::text);
      end if;
    end loop;
  else
    perform private.notify(k.raised_by, 'ticket.reply', 'Reply on your ticket #' || k.number, k.subject, '/tickets/' || p_ticket, 'tickets', p_ticket::text);
  end if;
end;
$$;

create or replace function public.set_ticket_status(p_ticket uuid, p_status public.ticket_status)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tickets;
begin
  select * into k from public.tickets where id = p_ticket for update;
  if not found then raise exception 'Ticket not found' using errcode = '22023'; end if;
  -- The person who raised it may close it; handlers may set any status.
  if not (private.can_handle_ticket(p_ticket) or (k.raised_by = auth.uid() and p_status = 'closed')) then
    raise exception 'You cannot change this ticket' using errcode = '42501';
  end if;
  update public.tickets
     set status = p_status,
         handled_by = case when private.can_handle_ticket(p_ticket) then auth.uid() else handled_by end,
         resolved_at = case when p_status in ('resolved', 'closed') then coalesce(resolved_at, now()) else null end
   where id = p_ticket;
  if auth.uid() <> k.raised_by then
    perform private.notify(k.raised_by, 'ticket.status', 'Ticket #' || k.number || ' is now ' || replace(p_status::text, '_', ' '),
                           k.subject, '/tickets/' || p_ticket, 'tickets', p_ticket::text);
  end if;
end;
$$;

-- ============================================================ grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_assignment(uuid, uuid, uuid, uuid, text, boolean, uuid, time, time, smallint[], smallint)',
    'public.end_assignment(uuid)',
    'public.set_hr_companies(uuid, uuid[])',
    'public.set_admin_companies(uuid, uuid[])',
    'public.rate_task(uuid, smallint, text)',
    'public.approve_task(uuid, smallint, text)',
    'public.check_in(text)',
    'public.check_out(text)',
    'public.review_attendance(uuid, text, smallint, text)',
    'public.performance_summary(uuid, integer)',
    'public.update_app_settings(jsonb)',
    'public.create_ticket(text, text, text, public.task_priority, uuid)',
    'public.reply_ticket(uuid, text)',
    'public.set_ticket_status(uuid, public.ticket_status)',
    'public.update_company_settings(uuid, time, time, smallint[], smallint, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
