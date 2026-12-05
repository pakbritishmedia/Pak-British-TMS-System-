-- Personal notes: each person's own routine planner. A note can record something
-- already done (a past date) or plan something ahead (a future date and optional time).
-- Notes are private by default: only their owner can see or change them, Super Admin included.
-- The owner can choose to share a note, like a status: it then shows (read-only) to
-- colleagues in the same company and to Super Admin, through public.shared_notes().

create table public.personal_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  body text check (body is null or length(body) <= 5000),
  note_date date not null,
  note_time time,
  done boolean not null default false,
  is_shared boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index personal_notes_user_date_idx on public.personal_notes (user_id, note_date, note_time);

create trigger set_updated_at before update on public.personal_notes
  for each row execute function private.set_updated_at();

-- Keep done_at in step with done.
create or replace function private.personal_notes_done_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then new.done_at := now(); end if;
  if not new.done then new.done_at := null; end if;
  return new;
end;
$$;
create trigger personal_notes_done_at before insert or update on public.personal_notes
  for each row execute function private.personal_notes_done_at();

alter table public.personal_notes enable row level security;
revoke all on public.personal_notes from anon, authenticated;
grant select, insert, update, delete on public.personal_notes to authenticated;
grant all on public.personal_notes to service_role;

create policy personal_notes_select on public.personal_notes for select to authenticated
  using (user_id = (select auth.uid()));
create policy personal_notes_insert on public.personal_notes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_enabled((select auth.uid())));
create policy personal_notes_update on public.personal_notes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy personal_notes_delete on public.personal_notes for delete to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================ shared notes
create index personal_notes_shared_idx on public.personal_notes (note_date desc) where is_shared;

-- Every company a person belongs to, runs or looks after as HR.
create or replace function private.related_company_ids(uid uuid default auth.uid())
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select private.member_company_ids(uid)
  union select private.admin_company_ids(uid)
  union select private.hr_company_ids(uid);
$$;

-- Notes colleagues have chosen to share: same company, or everything for Super Admin.
create or replace function public.shared_notes(p_limit integer default 50)
returns table (id uuid, user_id uuid, author text, title text, body text, note_date date, note_time time, done boolean, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select n.id, n.user_id, coalesce(nullif(p.full_name, ''), p.email), n.title, n.body, n.note_date, n.note_time, n.done, n.updated_at
  from public.personal_notes n
  join public.profiles p on p.id = n.user_id
  where n.is_shared
    and n.user_id <> auth.uid()
    and private.is_enabled(auth.uid())
    and private.is_enabled(n.user_id)
    and (
      private.is_super_admin()
      or exists (
        select 1 from private.related_company_ids(n.user_id) theirs
        where theirs in (select private.related_company_ids(auth.uid()))
      )
    )
  order by n.updated_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.shared_notes(integer) from public, anon;
grant execute on function public.shared_notes(integer) to authenticated;
