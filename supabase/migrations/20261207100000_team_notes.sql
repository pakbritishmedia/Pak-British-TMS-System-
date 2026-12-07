-- Team notes: one place to read the notes people share as a status. Super Admin can
-- add remarks to a shared note and correct it. The owner sees the remarks and is told
-- about every remark and edit. Private notes stay private: none of this reaches them.

alter table public.personal_notes
  add column edited_by uuid references public.profiles (id) on delete set null,
  add column edited_at timestamptz;

create table public.note_remarks (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.personal_notes (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index note_remarks_note_idx on public.note_remarks (note_id, created_at);

alter table public.note_remarks enable row level security;
revoke all on public.note_remarks from anon, authenticated;
grant select on public.note_remarks to authenticated;
grant all on public.note_remarks to service_role;
-- The note's owner, the remark's author and Super Admin read remarks. Writes go through RPCs.
create policy note_remarks_select on public.note_remarks for select to authenticated
  using (
    author_id = (select auth.uid())
    or private.is_super_admin()
    or exists (select 1 from public.personal_notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );

-- The team feed: shared notes the caller may see (their own included), with each
-- author's companies. Remarks are included only for the note's owner and Super Admin.
create or replace function public.team_notes(p_limit integer default 200)
returns table (
  id uuid, user_id uuid, author text, company_ids uuid[], companies text[],
  title text, body text, note_date date, note_time time, done boolean, updated_at timestamptz,
  edited_by_name text, edited_at timestamptz, remarks jsonb
)
language sql stable security definer
set search_path = ''
as $$
  select n.id, n.user_id, coalesce(nullif(p.full_name, ''), split_part(p.email::text, '@', 1)),
    coalesce((select array_agg(c.id order by c.name) from public.companies c where c.id in (select private.related_company_ids(n.user_id))), '{}'),
    coalesce((select array_agg(c.name order by c.name) from public.companies c where c.id in (select private.related_company_ids(n.user_id))), '{}'),
    n.title, n.body, n.note_date, n.note_time, n.done, n.updated_at,
    (select coalesce(nullif(e.full_name, ''), 'Super Admin') from public.profiles e where e.id = n.edited_by), n.edited_at,
    case when private.is_super_admin() or n.user_id = auth.uid() then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'body', r.body, 'created_at', r.created_at, 'author_id', r.author_id,
        'author', coalesce((select nullif(a.full_name, '') from public.profiles a where a.id = r.author_id), 'Super Admin')
      ) order by r.created_at)
      from public.note_remarks r where r.note_id = n.id), '[]'::jsonb)
    else '[]'::jsonb end
  from public.personal_notes n
  join public.profiles p on p.id = n.user_id
  where n.is_shared
    and private.is_enabled(auth.uid())
    and private.is_enabled(n.user_id)
    and (
      n.user_id = auth.uid()
      or private.is_super_admin()
      or exists (
        select 1 from private.related_company_ids(n.user_id) theirs
        where theirs in (select private.related_company_ids(auth.uid()))
      )
    )
  order by n.note_date desc, n.note_time desc nulls last, n.updated_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- Super Admin: add a remark to a shared note. The owner is notified.
create or replace function public.add_note_remark(p_note uuid, p_body text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  n public.personal_notes;
  v_id uuid;
begin
  if not (private.is_super_admin() and private.is_enabled(auth.uid())) then
    raise exception 'Only Super Admin can add remarks to notes' using errcode = '42501';
  end if;
  select * into n from public.personal_notes where id = p_note;
  if n.id is null or not n.is_shared then
    raise exception 'This note is not shared' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'Write a remark of up to 2000 characters' using errcode = '22023';
  end if;
  insert into public.note_remarks (note_id, author_id, body) values (p_note, auth.uid(), btrim(p_body)) returning id into v_id;
  if n.user_id <> auth.uid() then
    perform private.notify(n.user_id, 'note.remark', 'New remark on your note', left(n.title, 80) || ': ' || left(btrim(p_body), 160), '/team-notes', 'personal_notes', p_note::text);
  end if;
  return v_id;
end;
$$;

-- Super Admin: remove a remark they wrote.
create or replace function public.delete_note_remark(p_remark uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (private.is_super_admin() and private.is_enabled(auth.uid())) then
    raise exception 'Only Super Admin can remove remarks' using errcode = '42501';
  end if;
  delete from public.note_remarks where id = p_remark and author_id = auth.uid();
  if not found then raise exception 'Remark not found' using errcode = '22023'; end if;
end;
$$;

-- Super Admin: correct a shared note. The owner is notified and the change is audited.
create or replace function public.admin_update_note(
  p_note uuid, p_title text, p_body text, p_date date, p_time time, p_done boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  n public.personal_notes;
begin
  if not (private.is_super_admin() and private.is_enabled(auth.uid())) then
    raise exception 'Only Super Admin can edit other people''s notes' using errcode = '42501';
  end if;
  select * into n from public.personal_notes where id = p_note for update;
  if n.id is null or not n.is_shared then
    raise exception 'Only shared notes can be edited here' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_title, ''))) not between 1 and 200 then
    raise exception 'Give the note a title of up to 200 characters' using errcode = '22023';
  end if;
  if p_date is null then raise exception 'Pick a date' using errcode = '22023'; end if;
  update public.personal_notes
     set title = btrim(p_title), body = nullif(btrim(coalesce(p_body, '')), ''), note_date = p_date, note_time = p_time,
         done = coalesce(p_done, done), edited_by = auth.uid(), edited_at = now()
   where id = p_note;
  perform public.log_audit_event(auth.uid(), 'note.edited_by_admin', 'personal_notes', p_note::text, null,
    jsonb_build_object('owner', n.user_id, 'old_title', n.title));
  if n.user_id <> auth.uid() then
    perform private.notify(n.user_id, 'note.edited', 'Super Admin edited your note', left(btrim(p_title), 120), '/team-notes', 'personal_notes', p_note::text);
  end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.team_notes(integer)', 'public.add_note_remark(uuid, text)',
    'public.delete_note_remark(uuid)', 'public.admin_update_note(uuid, text, text, date, time, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
