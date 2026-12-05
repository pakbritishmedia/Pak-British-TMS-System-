-- 4-digit app PIN: a quick way back into the installed app after it locks.
-- The PIN is stored only as a bcrypt hash, can't be read back, and is wiped after
-- 5 wrong tries (the person then signs in with their password again).

create extension if not exists pgcrypto with schema extensions;

create table public.app_pins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  pin_hash text not null,
  failed_attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.app_pins for each row execute function private.set_updated_at();

-- Nobody reads or writes the table directly; only the functions below touch it.
alter table public.app_pins enable row level security;
revoke all on public.app_pins from anon, authenticated;
grant all on public.app_pins to service_role;

create or replace function public.set_app_pin(p_pin text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_enabled(auth.uid()) then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'The PIN must be exactly 4 digits' using errcode = '22023'; end if;
  if p_pin ~ '^(.)\1{3}$' or p_pin in ('0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210') then
    raise exception 'That PIN is too easy to guess. Avoid repeated or consecutive digits.' using errcode = '22023';
  end if;
  insert into public.app_pins (user_id, pin_hash)
  values (auth.uid(), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0;
end;
$$;

create or replace function public.remove_app_pin()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.app_pins where user_id = auth.uid();
$$;

create or replace function public.has_app_pin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_pins where user_id = auth.uid());
$$;

-- Returns 'ok', 'wrong' (with tries left in the second field) or 'locked'.
create or replace function public.verify_app_pin(p_pin text)
returns table (result text, tries_left integer)
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.app_pins;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into v from public.app_pins where user_id = auth.uid() for update;
  if not found then return query select 'locked'::text, 0; return; end if;
  if p_pin is not null and p_pin ~ '^[0-9]{4}$' and v.pin_hash = extensions.crypt(p_pin, v.pin_hash) then
    update public.app_pins set failed_attempts = 0 where user_id = auth.uid();
    return query select 'ok'::text, 5;
    return;
  end if;
  if v.failed_attempts + 1 >= 5 then
    delete from public.app_pins where user_id = auth.uid();
    perform public.log_audit_event(auth.uid(), 'app_pin.locked', 'profiles', auth.uid()::text, null, '{}'::jsonb);
    return query select 'locked'::text, 0;
    return;
  end if;
  update public.app_pins set failed_attempts = v.failed_attempts + 1 where user_id = auth.uid();
  return query select 'wrong'::text, 5 - (v.failed_attempts + 1);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.set_app_pin(text)', 'public.remove_app_pin()', 'public.has_app_pin()', 'public.verify_app_pin(text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
