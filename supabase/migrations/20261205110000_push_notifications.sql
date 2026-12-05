-- Phone and browser (Web Push) notifications, with per-person preferences.
-- Every in-app notification row is handed to the app's /api/push endpoint through
-- pg_net; the app sends it to the person's devices with its VAPID keys.

-- ============================================================ subscriptions
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  device text check (device is null or length(device) <= 200),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================ preferences
create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  push_tasks boolean not null default true,
  push_attendance boolean not null default true,
  push_tickets boolean not null default true,
  push_account boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.notification_preferences for each row execute function private.set_updated_at();
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_enabled(auth.uid()) then raise exception 'Sign in first' using errcode = '42501'; end if;
  -- An endpoint belongs to one browser; if someone else signed in on it before, it moves to this person.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, nullif(left(coalesce(p_device, ''), 200), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, created_at = now();
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.set_notification_preferences(p_tasks boolean, p_attendance boolean, p_tickets boolean, p_account boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.notification_preferences (user_id, push_tasks, push_attendance, push_tickets, push_account)
  values (auth.uid(), p_tasks, p_attendance, p_tickets, p_account)
  on conflict (user_id) do update
    set push_tasks = excluded.push_tasks, push_attendance = excluded.push_attendance,
        push_tickets = excluded.push_tickets, push_account = excluded.push_account;
end;
$$;

-- ============================================================ dispatch
-- Where to send new notifications. Filled in once per environment (never committed):
--   insert into private.app_config values ('push_url', 'https://<app>/api/push'), ('push_secret', '<secret>');
create table if not exists private.app_config (
  key text primary key,
  value text not null
);
revoke all on private.app_config from public, anon, authenticated;

-- pg_net is available on Supabase; local test databases may not have it.
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not available here; push dispatch stays off';
end $$;

create or replace function private.dispatch_push()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from private.app_config where key = 'push_url';
  select value into v_secret from private.app_config where key = 'push_secret';
  if v_url is null or v_secret is null
     or not exists (select 1 from pg_extension where extname = 'pg_net')
     or not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then
    return new;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using v_url, jsonb_build_object('id', new.id), jsonb_build_object('content-type', 'application/json', 'x-push-secret', v_secret);
  return new;
exception when others then
  -- A failed hand-off must never block the action that created the notification.
  return new;
end;
$$;

create trigger dispatch_push after insert on public.notifications
  for each row execute function private.dispatch_push();

-- ============================================================ grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_push_subscription(text, text, text, text)',
    'public.remove_push_subscription(text)',
    'public.set_notification_preferences(boolean, boolean, boolean, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
-- The trigger function runs as its owner; nobody needs to call it directly.
revoke execute on function private.dispatch_push() from authenticated;
