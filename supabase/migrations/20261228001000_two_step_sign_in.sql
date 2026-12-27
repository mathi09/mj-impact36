-- Two-step sign-in: a password, then a code from an app on the person's phone.
--
-- The sign-in service keeps the devices (auth.mfa_factors) and writes into each
-- session how far the person came: "aal1" after the password, "aal2" after the
-- code. The rules are applied here, underneath every policy and every function,
-- so no screen or direct request can step around them:
--
--   * Whoever has set up a device sees nothing until the code was entered.
--   * An organisation decides who must have one. Until those people have set it
--     up, that organisation stays closed to them.

create type public.two_step_scope as enum ('nobody', 'admins', 'managers', 'staff', 'everyone');

alter table public.organisations add column two_step_for public.two_step_scope not null default 'nobody';
comment on column public.organisations.two_step_for is 'Who must use two-step sign-in to open this organisation. Each value includes the ones before it.';

-- Settings of the whole installation: one row, or none while nothing was changed.
create table app.platform_settings (
  only_row       boolean primary key default true check (only_row),
  two_step_must  boolean not null default false,
  updated_at     timestamptz not null default now()
);
revoke all on app.platform_settings from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- How far this session came
-- ---------------------------------------------------------------------------

create function app.second_step_done() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create function app.has_second_step(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors where user_id = p_user and status = 'verified')
$$;

-- False for somebody who gave a password and still owes the code.
create function app.sign_in_complete() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.second_step_done() or not app.has_second_step(auth.uid())
$$;

create function app.needs_second_step(p_scope public.two_step_scope, p_role public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case p_scope
    when 'nobody'   then false
    when 'admins'   then p_role = 'org_admin'
    when 'managers' then p_role in ('org_admin', 'programme_manager')
    when 'staff'    then p_role in ('org_admin', 'programme_manager', 'coach')
    else true
  end
$$;

create function app.platform_needs_second_step() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select two_step_must from app.platform_settings), false)
$$;

-- ---------------------------------------------------------------------------
-- The two helpers that every other rule builds on
-- ---------------------------------------------------------------------------

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
    and (app.second_step_done() or (not app.has_second_step(auth.uid()) and not app.platform_needs_second_step()))
$$;

create or replace function app.org_ids_for(variadic p_roles public.member_role[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.organisation_id
  from public.memberships m join public.organisations o on o.id = m.organisation_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and o.archived_at is null and m.role = any (p_roles)
    and ((select app.second_step_done())
      or (not (select app.has_second_step(auth.uid())) and not app.needs_second_step(o.two_step_for, m.role)))
$$;

-- What a person may see of themselves. Their own name and language stay
-- readable, so that the page that asks for the code can use their language.
alter policy memberships_read on public.memberships using (
  (user_id = (select auth.uid()) and (select app.sign_in_complete()))
  or organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach'))
  or ((select app.is_platform_admin()) and role = 'org_admin'));
alter policy platform_admins_read on public.platform_admins using (
  user_id = (select auth.uid()) and (select app.is_platform_admin()));
alter policy profiles_change on public.profiles
  using (user_id = (select auth.uid()) and (select app.sign_in_complete()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- What the application asks
-- ---------------------------------------------------------------------------

-- One row about the person who asks. "waiting" lists the organisations that
-- stay closed until this person has set up two-step sign-in.
create function public.my_sign_in() returns table (has_device boolean, step_done boolean, waiting jsonb, platform_waiting boolean, platform_must boolean)
language sql stable security definer set search_path = '' as $$
  select me.has_device, me.step_done,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name)
      from public.memberships m join public.organisations o on o.id = m.organisation_id
      where m.user_id = me.id and m.status = 'active' and o.archived_at is null
        and not me.has_device and not me.step_done and app.needs_second_step(o.two_step_for, m.role)
    ), '[]'::jsonb),
    me.is_platform and not me.has_device and not me.step_done and app.platform_needs_second_step(),
    me.is_platform and app.platform_needs_second_step()
  from (
    select auth.uid() as id, app.has_second_step(auth.uid()) as has_device, app.second_step_done() as step_done,
      exists (select 1 from public.platform_admins where user_id = auth.uid()) as is_platform
  ) me
$$;

-- Lets an administrator see who is ready before making it a rule.
create function public.member_two_step(p_org uuid) returns table (user_id uuid, is_on boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_org_admin(p_org);
  return query select m.user_id, app.has_second_step(m.user_id) from public.memberships m where m.organisation_id = p_org;
end
$$;

-- Nobody can make a rule that would lock them out themselves.
create function app.check_two_step_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.two_step_for <> 'nobody' and not app.second_step_done() then
    perform app.fail('two_step_first');
  end if;
  return new;
end
$$;
create trigger organisations_two_step before update on public.organisations
  for each row when (new.two_step_for is distinct from old.two_step_for) execute function app.check_two_step_rule();

create function public.set_platform_two_step(p_must boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then perform app.deny(); end if;
  if p_must and not app.second_step_done() then perform app.fail('two_step_first'); end if;
  insert into app.platform_settings (two_step_must) values (p_must)
  on conflict (only_row) do update set two_step_must = excluded.two_step_must, updated_at = now();
  perform app.log_event(null, 'platform_settings.update', 'platform_settings', null, jsonb_build_object('after', jsonb_build_object('two_step_must', p_must)));
end
$$;

-- ---------------------------------------------------------------------------
-- History
-- ---------------------------------------------------------------------------

grant update (two_step_for) on public.organisations to authenticated;
drop trigger organisations_audit on public.organisations;
create trigger organisations_audit after insert or update on public.organisations
  for each row execute function app.audit('name,default_language,min_group_size,retention_months,two_step_for,archived_at,is_synthetic');

-- Switching two-step sign-in on or off is a change of access. It is written to
-- the history of every organisation of the person, whichever way it happened.
create function app.log_second_step(p_user uuid, p_is_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- The sign-in service works on behalf of the person. Otherwise it was the
  -- command of whoever runs the server, and the history shows "System".
  if session_user = 'supabase_auth_admin' then perform set_config('app.actor_id', p_user::text, true); end if;
  perform app.log_event(m.organisation_id, 'memberships.update', 'memberships', p_user, jsonb_build_object(
      'fields', jsonb_build_array('two_step'),
      'before', jsonb_build_object('two_step', not p_is_on),
      'after', jsonb_build_object('two_step', p_is_on)))
  from public.memberships m where m.user_id = p_user;
end
$$;

create function app.second_step_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.mfa_factors where user_id = new.user_id and status = 'verified' and id <> new.id) then
    perform app.log_second_step(new.user_id, true);
  end if;
  return null;
end
$$;
create trigger second_step_added after update on auth.mfa_factors
  for each row when (new.status = 'verified' and old.status <> 'verified') execute function app.second_step_added();

create function app.second_step_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.log_second_step(r.user_id, false)
  from (select distinct user_id from removed where status = 'verified') r
  where not app.has_second_step(r.user_id);
  return null;
end
$$;
create trigger second_step_removed after delete on auth.mfa_factors
  referencing old table as removed for each statement execute function app.second_step_removed();

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  app.second_step_done(), app.has_second_step(uuid), app.sign_in_complete(), app.needs_second_step(public.two_step_scope, public.member_role),
  app.platform_needs_second_step(), app.check_two_step_rule(), app.log_second_step(uuid, boolean), app.second_step_added(), app.second_step_removed(),
  public.my_sign_in(), public.member_two_step(uuid), public.set_platform_two_step(boolean)
  from public, anon, authenticated, service_role;
-- Used inside policies.
grant execute on function app.sign_in_complete() to authenticated, service_role;
grant execute on function public.my_sign_in(), public.member_two_step(uuid), public.set_platform_two_step(boolean) to authenticated;
