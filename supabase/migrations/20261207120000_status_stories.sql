-- Stories: short statuses with an optional photo, like WhatsApp Status. They show to
-- the same people who see shared notes (colleagues in a shared company, and Super
-- Admin) and disappear after 24 hours. Photos are in a private bucket, read through
-- short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('status-stories', 'status-stories', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.status_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  caption text check (caption is null or length(caption) <= 500),
  image_path text check (image_path is null or length(image_path) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  check (nullif(btrim(coalesce(caption, '')), '') is not null or image_path is not null)
);
create index status_stories_user_idx on public.status_stories (user_id, created_at desc);
create index status_stories_expires_idx on public.status_stories (expires_at);

-- Whether uid may see the statuses of owner: themselves, Super Admin, or a colleague
-- in a shared company. Both accounts must be enabled.
create or replace function private.can_see_status_of(owner uuid, uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select owner is not null and private.is_enabled(uid) and private.is_enabled(owner) and (
    owner = uid
    or private.is_super_admin(uid)
    or exists (
      select 1 from private.related_company_ids(owner) theirs
      where theirs in (select private.related_company_ids(uid))
    )
  );
$$;

alter table public.status_stories enable row level security;
revoke all on public.status_stories from anon, authenticated;
grant select, insert, delete on public.status_stories to authenticated;
grant all on public.status_stories to service_role;

create policy status_stories_select on public.status_stories for select to authenticated
  using (expires_at > now() and private.can_see_status_of(user_id));
-- A person posts only as themselves, with a photo from their own folder, for at most 24 hours.
create policy status_stories_insert on public.status_stories for insert to authenticated
  with check (
    user_id = (select auth.uid()) and private.is_enabled((select auth.uid()))
    and (image_path is null or private.folder_uuid(image_path) = (select auth.uid()))
    and expires_at <= now() + interval '24 hours 1 minute'
  );
-- The owner removes their story; Super Admin can take any story down.
create policy status_stories_delete on public.status_stories for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_super_admin());

-- Photos live at <user_id>/<random>.<ext>.
create policy status_stories_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'status-stories' and private.folder_uuid(name) = (select auth.uid()));
create policy status_stories_read on storage.objects for select to authenticated
  using (bucket_id = 'status-stories' and private.can_see_status_of(private.folder_uuid(name)));
create policy status_stories_remove on storage.objects for delete to authenticated
  using (bucket_id = 'status-stories' and (private.folder_uuid(name) = (select auth.uid()) or private.is_super_admin()));

-- Live stories the caller may see, with the author's display name (employees cannot
-- read other people's profiles directly).
create or replace function public.story_feed()
returns table (id uuid, user_id uuid, author text, caption text, image_path text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.user_id, coalesce(nullif(p.full_name, ''), split_part(p.email::text, '@', 1)),
         s.caption, s.image_path, s.created_at, s.expires_at
  from public.status_stories s
  join public.profiles p on p.id = s.user_id
  where s.expires_at > now() and private.can_see_status_of(s.user_id, auth.uid())
  order by s.created_at;
$$;
revoke all on function public.story_feed() from public, anon;
grant execute on function public.story_feed() to authenticated;
revoke all on function private.can_see_status_of(uuid, uuid) from public;
grant execute on function private.can_see_status_of(uuid, uuid) to authenticated, service_role;
