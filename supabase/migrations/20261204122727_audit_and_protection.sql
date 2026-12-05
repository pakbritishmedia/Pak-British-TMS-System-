-- Phase 1 / migration 3: tamper-proof audit log and Super Admin protection.
-- These rules are enforced by triggers, so they hold for every path into the
-- database (Data API, RPC functions, server actions), not only for the UI.

-- ------------------------------------------------------------------ audit log
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  company_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_company_idx on public.audit_logs (company_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- Client address as forwarded by the Data API gateway, when available.
create or replace function private.request_header(name text)
returns text
language sql stable
set search_path = ''
as $$
  select nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> name, '');
$$;

create or replace function private.write_audit(
  p_action text, p_entity_type text, p_entity_id text, p_company_id uuid,
  p_before jsonb default null, p_after jsonb default null, p_metadata jsonb default null,
  p_actor uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, company_id,
                                 before_data, after_data, metadata, ip_address, user_agent)
  values (coalesce(p_actor, auth.uid()), p_action, p_entity_type, p_entity_id, p_company_id,
          p_before, p_after, p_metadata,
          split_part(coalesce(private.request_header('x-forwarded-for'),
                              private.request_header('cf-connecting-ip'),
                              private.request_header('x-real-ip'), ''), ',', 1),
          private.request_header('user-agent'))
  returning id into v_id;
  return v_id;
end;
$$;

-- For application events with no table change of their own (sign-in, exports, sync failures).
-- Only the server (service role) may call it, and it must name the actor.
create or replace function public.log_audit_event(
  p_actor uuid, p_action text, p_entity_type text, p_entity_id text default null,
  p_company_id uuid default null, p_metadata jsonb default null
)
returns uuid
language sql security definer
set search_path = ''
as $$
  select private.write_audit(p_action, p_entity_type, p_entity_id, p_company_id, null, null, p_metadata, p_actor);
$$;
revoke all on function public.log_audit_event(uuid, text, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.log_audit_event(uuid, text, text, text, uuid, jsonb) to service_role;

-- Generic row-change audit trigger.
create or replace function private.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row    jsonb := coalesce(v_after, v_before);
  v_company uuid;
begin
  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return new;
  end if;
  v_company := case
    when tg_table_name = 'companies' then (v_row ->> 'id')::uuid
    when v_row ? 'company_id' then nullif(v_row ->> 'company_id', '')::uuid
  end;
  perform private.write_audit(tg_table_name || '.' || lower(tg_op), tg_table_name,
                              v_row ->> coalesce(tg_argv[0], 'id'), v_company, v_before, v_after);
  return coalesce(new, old);
end;
$$;

-- Nobody edits or removes audit history, including Super Admins.
create or replace function private.block_audit_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Audit log entries cannot be changed or deleted' using errcode = '42501';
end;
$$;

create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.block_audit_changes();
create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.block_audit_changes();

do $$
declare t text;
begin
  foreach t in array array['companies','departments','profiles','company_assignments',
                           'company_heads','admin_assignments','hr_assignments']
  loop
    execute format('create trigger audit_changes after insert or update or delete on public.%I
                    for each row execute function private.audit_row_change()', t);
  end loop;
end $$;
create trigger audit_changes after insert or update or delete on public.role_permissions
  for each row execute function private.audit_row_change('permission');
create trigger audit_changes after insert or update or delete on public.user_roles
  for each row execute function private.audit_row_change('user_id');

-- ------------------------------------------------------ Super Admin protection
create or replace function private.enabled_super_admin_count(excluding uuid default null)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.role = 'super_admin'
    and p.account_status in ('invited', 'active')
    and (excluding is null or ur.user_id <> excluding);
$$;

create or replace function private.guard_user_roles()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(new.user_id, old.user_id);
  v_touches_super boolean :=
    (tg_op <> 'DELETE' and new.role = 'super_admin')
    or (tg_op <> 'INSERT' and old.role = 'super_admin')
    or private.is_protected_account(v_target);
begin
  if tg_op = 'UPDATE' and (new.user_id <> old.user_id or new.role <> old.role) then
    raise exception 'Roles cannot be edited in place; revoke and grant instead' using errcode = '42501';
  end if;

  if not private.is_trusted_backend() then
    if v_touches_super and not private.is_super_admin() then
      raise exception 'Only a Super Admin can change Super Admin accounts or roles' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' and new.user_id = auth.uid() and not private.is_super_admin() then
      raise exception 'You cannot grant roles to yourself' using errcode = '42501';
    end if;
  end if;

  -- The group must always keep at least one enabled Super Admin.
  if tg_op = 'DELETE' and old.role = 'super_admin'
     and private.enabled_super_admin_count(old.user_id) = 0 then
    raise exception 'The last Super Admin cannot be removed' using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger guard_user_roles
  before insert or update or delete on public.user_roles
  for each row execute function private.guard_user_roles();

create or replace function private.guard_profiles()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if new.id <> old.id then
    raise exception 'Profile id cannot change' using errcode = '42501';
  end if;

  if not private.is_trusted_backend() then
    -- Super Admin accounts: only a Super Admin may change them.
    if private.is_protected_account(old.id) and not private.is_super_admin() then
      raise exception 'Only a Super Admin can change a Super Admin account' using errcode = '42501';
    end if;

    -- Email is owned by Supabase Auth and synced by trigger.
    if new.email is distinct from old.email then
      raise exception 'Email is changed through account settings, not directly' using errcode = '42501';
    end if;

    if not private.is_super_admin() then
      if old.id = v_actor then
        -- People may edit their own contact details only.
        if (new.full_name, new.username, new.employee_code, new.account_status,
            new.onboarding_status, new.created_by)
           is distinct from
           (old.full_name, old.username, old.employee_code, old.account_status,
            old.onboarding_status, old.created_by) then
          raise exception 'You cannot change these fields on your own account' using errcode = '42501';
        end if;
      else
        if new.created_by is distinct from old.created_by then
          raise exception 'created_by cannot change' using errcode = '42501';
        end if;
        -- Registration verification belongs to HR.
        if new.onboarding_status is distinct from old.onboarding_status
           and not private.hr_reaches_user(old.id) then
          raise exception 'Only HR can change registration verification status' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;

  -- The group must always keep at least one enabled Super Admin.
  if new.account_status not in ('invited', 'active')
     and old.account_status in ('invited', 'active')
     and private.is_protected_account(old.id)
     and private.enabled_super_admin_count(old.id) = 0 then
    raise exception 'The last Super Admin cannot be suspended or deactivated' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger guard_profiles
  before update on public.profiles
  for each row execute function private.guard_profiles();

-- Assignment tables: nobody but a Super Admin changes the assignments of a Super Admin.
create or replace function private.guard_protected_target()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_old_row jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_col text := tg_argv[0];
begin
  if private.is_trusted_backend() or private.is_super_admin() then
    return coalesce(new, old);
  end if;
  if private.is_protected_account((v_row ->> v_col)::uuid)
     or (v_old_row is not null and private.is_protected_account((v_old_row ->> v_col)::uuid)) then
    raise exception 'Only a Super Admin can change a Super Admin''s assignments' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger guard_protected_target before insert or update or delete on public.company_assignments
  for each row execute function private.guard_protected_target('user_id');
create trigger guard_protected_target before insert or update or delete on public.company_heads
  for each row execute function private.guard_protected_target('user_id');
create trigger guard_protected_target before insert or update or delete on public.admin_assignments
  for each row execute function private.guard_protected_target('admin_id');
create trigger guard_protected_target before insert or update or delete on public.hr_assignments
  for each row execute function private.guard_protected_target('hr_id');

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
