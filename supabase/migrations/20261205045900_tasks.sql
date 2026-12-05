-- Phase 3: tasks, per-employee priority order, status workflow, comments,
-- attachments, history and archival.
--
-- Tables are read through RLS; every change goes through a definer RPC below
-- that checks the caller's role and company scope first.

create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.task_status as enum ('todo', 'in_progress', 'blocked', 'submitted', 'changes_requested', 'completed', 'cancelled');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  department_id uuid,
  title text not null check (length(trim(title)) between 2 and 200),
  description text check (description is null or length(description) <= 10000),
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'todo',
  due_at timestamptz,
  created_by uuid not null references public.profiles (id),
  completed_at timestamptz,
  archived_at timestamptz,
  archived_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_department_fkey foreign key (department_id, company_id) references public.departments (id, company_id)
);
create index tasks_company_idx on public.tasks (company_id, status) where archived_at is null;
create index tasks_due_idx on public.tasks (due_at) where archived_at is null and status not in ('completed', 'cancelled');

-- sort_order is the employee's own priority order across their open tasks.
create table public.task_assignees (
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  sort_order integer not null default 0,
  assigned_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index task_assignees_user_idx on public.task_assignees (user_id, sort_order);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id),
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 200),
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create index task_attachments_task_idx on public.task_attachments (task_id);

-- Append-only history of everything that happened to a task.
create table public.task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  kind text not null,
  from_status public.task_status,
  to_status public.task_status,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index task_events_task_idx on public.task_events (task_id, created_at);

create trigger set_updated_at before update on public.tasks for each row execute function private.set_updated_at();
create trigger audit_changes after insert or update or delete on public.tasks for each row execute function private.audit_row_change('id');

-- ------------------------------------------------------------- helpers
create or replace function private.is_task_assignee(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.task_assignees a where a.task_id = t and a.user_id = uid);
$$;

-- Admins of the task's company (department-scoped admins only for their department).
create or replace function private.can_manage_task(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and (
    private.is_super_admin(uid)
    or exists (
      select 1 from public.tasks k
      where k.id = t and (
        exists (select 1 from public.company_heads h where h.company_id = k.company_id and h.user_id = uid and h.is_current and private.has_role('admin', uid))
        or exists (
          select 1 from public.admin_assignments a
          where a.admin_id = uid and a.status = 'active' and a.company_id = k.company_id and private.has_role('admin', uid)
            and (a.department_id is null or a.department_id = k.department_id)
        )
      )
    )
  );
$$;

create or replace function private.can_view_task(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_enabled(uid) and (
    private.can_manage_task(t, uid)
    or private.is_task_assignee(t, uid)
    or exists (select 1 from public.tasks k where k.id = t and k.company_id in (select private.hr_company_ids(uid)) and private.has_role('hr', uid))
  );
$$;

-- An admin may create a task in a company when they administer it (whole company or the given department).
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
  );
$$;

create or replace function private.log_task(t uuid, k text, f public.task_status default null, s public.task_status default null, d jsonb default '{}'::jsonb)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.task_events (task_id, actor_id, kind, from_status, to_status, detail)
  values (t, auth.uid(), k, f, s, coalesce(d, '{}'::jsonb));
$$;

-- People who manage a task and should hear about submissions.
create or replace function private.task_managers(t uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select k.created_by from public.tasks k where k.id = t
  union
  select h.user_id from public.company_heads h join public.tasks k on k.company_id = h.company_id
  where k.id = t and h.is_current;
$$;

-- Validate and store the assignee list. Everyone must be an active, approved
-- employee placed in the task's company (and department, when the task has one).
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
    if not exists (
      select 1 from public.company_assignments ca
      join public.profiles pr on pr.id = ca.user_id
      where ca.user_id = p and ca.company_id = k.company_id and ca.status = 'active'
        and (k.department_id is null or ca.department_id = k.department_id)
        and private.has_role('employee', p) and private.is_enabled(p)
    ) then
      raise exception 'Every assignee must be an active employee of this company or department' using errcode = '22023';
    end if;
  end loop;

  for p in select a.user_id from public.task_assignees a where a.task_id = t and not (a.user_id = any (coalesce(people, '{}'))) loop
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

-- ------------------------------------------------------------ storage
insert into storage.buckets (id, name, public, file_size_limit)
values ('task-attachments', 'task-attachments', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Managers and assignees work on a task; HR only reads it. Archived tasks are read-only.
create or replace function private.can_work_on_task(t uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.tasks k where k.id = t and k.archived_at is null)
     and (private.can_manage_task(t, uid) or (private.is_task_assignee(t, uid) and private.is_enabled(uid)));
$$;

-- A UUID-looking first folder, or null (so malformed names fail the policy instead of erroring).
create or replace function private.folder_uuid(name text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case when split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$' then split_part(name, '/', 1)::uuid end;
$$;

-- Objects live at <task_id>/<random>-<file name>.
create policy task_attachments_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'task-attachments' and private.can_work_on_task(private.folder_uuid(name)));
create policy task_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'task-attachments' and private.can_view_task(private.folder_uuid(name)));
create policy task_attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'task-attachments' and private.can_manage_task(private.folder_uuid(name)));

-- ------------------------------------------------------------------ RLS
do $$
declare t text;
begin
  foreach t in array array['tasks','task_assignees','task_comments','task_attachments','task_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create policy tasks_select on public.tasks for select to authenticated
  using ((select private.can_view_task(id)));
create policy task_assignees_select on public.task_assignees for select to authenticated
  using ((select private.can_view_task(task_id)));
create policy task_comments_select on public.task_comments for select to authenticated
  using ((select private.can_view_task(task_id)));
create policy task_attachments_select on public.task_attachments for select to authenticated
  using ((select private.can_view_task(task_id)));
create policy task_events_select on public.task_events for select to authenticated
  using ((select private.can_view_task(task_id)));

-- ==================================================================== RPCs

create or replace function public.create_task(
  p_company uuid, p_title text, p_description text default null, p_priority public.task_priority default 'medium',
  p_due_at timestamptz default null, p_assignees uuid[] default '{}', p_department uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.can_create_task_in(p_company, p_department) then
    raise exception 'You cannot create tasks in this company or department' using errcode = '42501';
  end if;
  if not exists (select 1 from public.companies where id = p_company and status = 'active') then
    raise exception 'This company is not active' using errcode = '22023';
  end if;
  insert into public.tasks (company_id, department_id, title, description, priority, due_at, created_by)
  values (p_company, p_department, trim(p_title), nullif(trim(p_description), ''), p_priority, p_due_at, auth.uid())
  returning id into v_id;
  perform private.log_task(v_id, 'created', null, 'todo');
  perform private.set_assignees(v_id, p_assignees);
  return v_id;
end;
$$;

create or replace function public.update_task(
  p_task uuid, p_title text, p_description text, p_priority public.task_priority, p_due_at timestamptz, p_assignees uuid[]
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tasks;
begin
  if not private.can_manage_task(p_task) then
    raise exception 'Only an admin of this company can edit the task' using errcode = '42501';
  end if;
  select * into k from public.tasks where id = p_task for update;
  if k.archived_at is not null then raise exception 'Archived tasks cannot be edited' using errcode = '22023'; end if;
  update public.tasks set title = trim(p_title), description = nullif(trim(p_description), ''),
         priority = p_priority, due_at = p_due_at
   where id = p_task;
  if (k.title, k.description, k.priority, k.due_at) is distinct from (trim(p_title), nullif(trim(p_description), ''), p_priority, p_due_at) then
    perform private.log_task(p_task, 'edited', null, null,
      jsonb_strip_nulls(jsonb_build_object(
        'priority', case when k.priority is distinct from p_priority then p_priority end,
        'due_at', case when k.due_at is distinct from p_due_at then p_due_at end)));
  end if;
  if p_assignees is not null then perform private.set_assignees(p_task, p_assignees); end if;
end;
$$;

-- Status workflow.
--   Assignee: todo/changes_requested/blocked -> in_progress, in_progress -> blocked or submitted.
--   Manager:  any open state -> any state; submitted -> completed or changes_requested (review);
--             completed/cancelled -> todo (reopen).
create or replace function public.change_task_status(p_task uuid, p_status public.task_status, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.tasks;
  v_manager boolean := private.can_manage_task(p_task);
  v_assignee boolean := private.is_task_assignee(p_task) and private.is_enabled(auth.uid());
  v_ok boolean := false;
  v_user uuid;
begin
  select * into k from public.tasks where id = p_task for update;
  if k.id is null or not (v_manager or v_assignee) then
    raise exception 'You cannot change this task' using errcode = '42501';
  end if;
  if k.archived_at is not null then raise exception 'Archived tasks cannot change' using errcode = '22023'; end if;
  if k.status = p_status then return; end if;

  if v_manager then
    v_ok := not (k.status in ('completed', 'cancelled') and p_status not in ('todo', 'in_progress'));
  end if;
  if not v_ok and v_assignee then
    v_ok := (k.status in ('todo', 'changes_requested', 'blocked') and p_status = 'in_progress')
         or (k.status = 'in_progress' and p_status in ('blocked', 'submitted'))
         or (k.status = 'todo' and p_status = 'submitted');
  end if;
  if not v_ok then
    raise exception 'A task cannot move from % to % for you', k.status, p_status using errcode = '42501';
  end if;
  if p_status = 'changes_requested' and nullif(trim(p_note), '') is null then
    raise exception 'Say what needs to change' using errcode = '22023';
  end if;
  if p_status = 'blocked' and nullif(trim(p_note), '') is null then
    raise exception 'Say what is blocking the task' using errcode = '22023';
  end if;

  update public.tasks
     set status = p_status,
         completed_at = case when p_status = 'completed' then now() else null end
   where id = p_task;
  perform private.log_task(p_task, 'status', k.status, p_status,
    case when nullif(trim(p_note), '') is not null then jsonb_build_object('note', trim(p_note)) else '{}'::jsonb end);

  if p_status in ('submitted', 'blocked') then
    for v_user in select private.task_managers(p_task) loop
      if v_user <> auth.uid() then
        perform private.notify(v_user, 'task.' || p_status::text,
          case when p_status = 'submitted' then 'Task ready for review' else 'Task blocked' end,
          k.title, '/tasks/' || p_task, 'tasks', p_task::text);
      end if;
    end loop;
  elsif p_status in ('completed', 'changes_requested', 'cancelled') then
    for v_user in select a.user_id from public.task_assignees a where a.task_id = p_task loop
      if v_user <> auth.uid() then
        perform private.notify(v_user, 'task.' || p_status::text,
          case p_status when 'completed' then 'Task approved' when 'cancelled' then 'Task cancelled' else 'Changes requested' end,
          coalesce(nullif(trim(p_note), ''), k.title), '/tasks/' || p_task, 'tasks', p_task::text);
      end if;
    end loop;
  end if;
end;
$$;

-- The caller's own priority order: the given task ids first, in this order.
create or replace function public.reorder_my_tasks(p_task_ids uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i integer;
begin
  if auth.uid() is null or not private.is_enabled(auth.uid()) then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  for i in 1 .. coalesce(array_length(p_task_ids, 1), 0) loop
    update public.task_assignees set sort_order = i
     where user_id = auth.uid() and task_id = p_task_ids[i];
  end loop;
end;
$$;

create or replace function public.add_task_comment(p_task uuid, p_body text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_user uuid;
  v_title text;
begin
  if not private.can_work_on_task(p_task) then
    raise exception 'You cannot comment on this task' using errcode = '42501';
  end if;
  insert into public.task_comments (task_id, author_id, body) values (p_task, auth.uid(), trim(p_body)) returning id into v_id;
  select title into v_title from public.tasks where id = p_task;
  for v_user in
    select a.user_id from public.task_assignees a where a.task_id = p_task
    union select private.task_managers(p_task)
  loop
    if v_user <> auth.uid() then
      perform private.notify(v_user, 'task.comment', 'New comment on a task', v_title,
        '/tasks/' || p_task, 'tasks', p_task::text);
    end if;
  end loop;
  return v_id;
end;
$$;

create or replace function public.register_task_attachment(p_task uuid, p_path text, p_name text, p_mime text, p_size integer)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.can_work_on_task(p_task) then
    raise exception 'You cannot add files to this task' using errcode = '42501';
  end if;
  if private.folder_uuid(p_path) is distinct from p_task then
    raise exception 'Invalid attachment path' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'task-attachments' and o.name = p_path) then
    raise exception 'The file was not uploaded' using errcode = '22023';
  end if;
  insert into public.task_attachments (task_id, uploaded_by, storage_path, file_name, mime_type, size_bytes)
  values (p_task, auth.uid(), p_path, left(trim(p_name), 200), p_mime, p_size)
  returning id into v_id;
  perform private.log_task(p_task, 'attachment', null, null, jsonb_build_object('file_name', left(trim(p_name), 200)));
  return v_id;
end;
$$;

create or replace function public.set_task_archived(p_task uuid, p_archived boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_manage_task(p_task) then
    raise exception 'Only an admin of this company can archive the task' using errcode = '42501';
  end if;
  update public.tasks
     set archived_at = case when p_archived then now() end,
         archived_by = case when p_archived then auth.uid() end
   where id = p_task and (archived_at is null) = p_archived;
  if found then
    perform private.log_task(p_task, case when p_archived then 'archived' else 'restored' end);
  end if;
end;
$$;

-- What the caller may do with one task (drives which controls the page shows).
create or replace function public.my_task_access(p_task uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'view', private.can_view_task(p_task),
    'manage', private.can_manage_task(p_task),
    'assignee', private.is_task_assignee(p_task),
    'work', private.can_work_on_task(p_task));
$$;

-- Display names of everyone involved in a task, for anyone who can see the task.
-- (Employees cannot read other people's profiles, so the page asks for names here.)
create or replace function public.task_people(p_task uuid)
returns table (user_id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(p.full_name, ''), split_part(p.email::text, '@', 1))
  from public.profiles p
  where private.can_view_task(p_task)
    and p.id in (
      select a.user_id from public.task_assignees a where a.task_id = p_task
      union select k.created_by from public.tasks k where k.id = p_task
      union select c.author_id from public.task_comments c where c.task_id = p_task
      union select f.uploaded_by from public.task_attachments f where f.task_id = p_task
      union select e.actor_id from public.task_events e where e.task_id = p_task and e.actor_id is not null
    );
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.my_task_access(uuid)',
    'public.task_people(uuid)',
    'public.create_task(uuid, text, text, public.task_priority, timestamptz, uuid[], uuid)',
    'public.update_task(uuid, text, text, public.task_priority, timestamptz, uuid[])',
    'public.change_task_status(uuid, public.task_status, text)',
    'public.reorder_my_tasks(uuid[])',
    'public.add_task_comment(uuid, text)',
    'public.register_task_attachment(uuid, text, text, text, integer)',
    'public.set_task_archived(uuid, boolean)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
