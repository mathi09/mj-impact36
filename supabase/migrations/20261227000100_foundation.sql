-- Foundation: organisations, people who sign in, roles, invitations, audit trail.

create extension if not exists pgcrypto with schema extensions;

-- A function can be called only when a migration grants it explicitly.
alter default privileges for role postgres revoke execute on functions from public;

-- Private helpers. This schema is not exposed through the data API.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

create type public.language_code      as enum ('en', 'ms');
create type public.member_role        as enum ('org_admin', 'programme_manager', 'coach', 'viewer');
create type public.member_status      as enum ('active', 'suspended');
create type public.consent_purpose    as enum ('programme_monitoring', 'future_contact', 'research_use', 'identifiable_stories', 'photographs');
create type public.consent_status     as enum ('granted', 'declined', 'withdrawn');
create type public.enrolment_status   as enum ('active', 'completed', 'withdrawn', 'void');
create type public.session_kind       as enum ('training', 'coaching');
create type public.session_format     as enum ('group', 'individual');
create type public.delivery_mode      as enum ('in_person', 'online');
create type public.session_status     as enum ('scheduled', 'delivered', 'cancelled');
create type public.attendance_status  as enum ('present', 'absent', 'excused', 'unmarked');
create type public.follow_up_status   as enum ('open', 'in_progress', 'completed', 'cancelled');
create type public.responsible_party  as enum ('participant', 'coach', 'organisation');
create type public.wave_kind          as enum ('baseline', 'post', 'follow_up');
create type public.version_status     as enum ('draft', 'published', 'retired');
create type public.score_direction    as enum ('higher_is_better', 'lower_is_better');
create type public.scoring_method     as enum ('direct', 'sum_of_items');
create type public.assessment_status  as enum ('draft', 'finalised', 'superseded');
create type public.value_state        as enum ('recorded', 'missing', 'declined');
create type public.value_source       as enum ('self_reported', 'documented');
create type public.indicator_type     as enum ('currency', 'count', 'scale', 'codes');
create type public.target_operator    as enum ('more_than', 'at_least');
create type public.target_measure     as enum ('relative_gain', 'score_gain');
create type public.report_status      as enum ('draft', 'in_review', 'approved', 'revoked');
create type public.export_purpose     as enum ('monitoring', 'research');

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------

create function app.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date
$$;
comment on function app.today() is 'Calendar date in Malaysia. All due dates and waves use this, never the server date.';

-- The person acting. Trusted server calls run without a signed-in session and
-- state the actor explicitly for the length of their transaction.
create function app.actor_id() returns uuid
language sql stable set search_path = '' as $$
  select coalesce(auth.uid(), nullif(current_setting('app.actor_id', true), '')::uuid)
$$;

-- Raises a keyed error. The application translates the key into English or Malay.
create function app.fail(p_key text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_key;
end
$$;

create function app.deny() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '42501', message = 'not_allowed';
end
$$;

create function app.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- National identity numbers must not be stored. This catches the MyKad shape
-- (six digits, two digits, four digits) in fields that hold short text.
create function app.looks_like_identity_number(p_value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_value ~ '(^|[^0-9])[0-9]{6}[- ]?[0-9]{2}[- ]?[0-9]{4}([^0-9]|$)', false)
$$;

-- ---------------------------------------------------------------------------
-- Organisations and people
-- ---------------------------------------------------------------------------

create table public.organisations (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null check (char_length(btrim(name)) between 2 and 160),
  slug                     text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  default_language         public.language_code not null default 'en',
  participant_code_prefix  text not null default 'P' check (participant_code_prefix ~ '^[A-Z]{1,6}$'),
  location_options         text[] not null default array[
    'Baling', 'Bandar Baharu', 'Kota Setar', 'Kuala Muda', 'Kubang Pasu', 'Kulim',
    'Langkawi', 'Padang Terap', 'Pendang', 'Pokok Sena', 'Sik', 'Yan'
  ],
  min_group_size           integer not null default 5 check (min_group_size between 3 and 50),
  retention_months         integer not null default 24 check (retention_months between 1 and 240),
  is_synthetic             boolean not null default false,
  archived_at              timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
comment on column public.organisations.min_group_size is 'External reports hide results for participant groups smaller than this.';
comment on column public.organisations.is_synthetic is 'Marks a workspace that holds only fictional people.';

-- Running number behind participant codes. Kept apart so that enrolling a person
-- does not count as a change to the organisation.
create table app.participant_counters (
  organisation_id  uuid primary key references public.organisations (id),
  last_number      integer not null check (last_number > 0)
);

create table public.profiles (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  full_name           text not null check (char_length(btrim(full_name)) between 2 and 160),
  preferred_language  public.language_code not null default 'en',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.platform_admins (
  user_id     uuid primary key references public.profiles (user_id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id),
  user_id          uuid not null references public.profiles (user_id),
  role             public.member_role not null,
  status           public.member_status not null default 'active',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organisation_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.invitations (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id),
  email            text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role             public.member_role not null,
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at       timestamptz not null,
  invited_by       uuid not null references public.profiles (user_id),
  accepted_at      timestamptz,
  accepted_by      uuid references public.profiles (user_id),
  revoked_at       timestamptz,
  created_at       timestamptz not null default now()
);
comment on column public.invitations.token_hash is 'SHA-256 of the link token. The token itself is shown once and never stored.';
create unique index invitations_one_open on public.invitations (organisation_id, email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------

create table public.audit_events (
  id               bigint generated always as identity primary key,
  organisation_id  uuid references public.organisations (id),
  actor_id         uuid,
  action           text not null,
  entity           text not null,
  entity_id        uuid,
  details          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index audit_events_org_idx on public.audit_events (organisation_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity, entity_id);
comment on table public.audit_events is 'Append only. Holds field names, and values only for columns listed as safe by each trigger. Never names or phone numbers.';

-- True only while public.anonymise_participant runs. The data API offers no way
-- to change a setting, so nobody can switch this on from outside.
create function app.removing_person() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.removing_person', true), '') = 'yes'
$$;

-- Keeps a record as it was written. The argument names the one free-text field
-- that may be cleared while a person's details are being removed.
create function app.block_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_nargs = 1 and app.removing_person()
     and (to_jsonb(new) #- tg_argv[0]::text[]) = (to_jsonb(old) #- tg_argv[0]::text[]) then
    return new;
  end if;
  raise exception using errcode = 'P0001', message = 'record_is_permanent';
end
$$;

create trigger audit_events_permanent before update or delete on public.audit_events
  for each row execute function app.block_change('{details,reason}');

create function app.log_event(p_org uuid, p_action text, p_entity text, p_entity_id uuid, p_details jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_events (organisation_id, actor_id, action, entity, entity_id, details)
  values (p_org, app.actor_id(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb))
$$;

-- Generic audit trigger.
--   argument 1: comma separated columns whose values may be stored
--   argument 2: column that identifies the record (default id)
create function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new      jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old      jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_row      jsonb := coalesce(case when tg_op = 'DELETE' then null else to_jsonb(new) end, to_jsonb(old));
  v_safe     text[] := case when tg_nargs > 0 then string_to_array(tg_argv[0], ',') else '{}'::text[] end;
  v_id_col   text := case when tg_nargs > 1 then tg_argv[1] else 'id' end;
  v_changed  text[];
  v_details  jsonb;
  v_reason   text := nullif(current_setting('app.reason', true), '');
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_changed
    from jsonb_object_keys(v_new) as k
    where v_new -> k is distinct from v_old -> k
      and k not in ('updated_at', 'marked_at');
    if v_changed is null then
      return null;
    end if;
    v_details := jsonb_build_object(
      'fields', to_jsonb(v_changed),
      'before', (select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb) from unnest(v_changed) k where k = any (v_safe)),
      'after',  (select coalesce(jsonb_object_agg(k, v_new -> k), '{}'::jsonb) from unnest(v_changed) k where k = any (v_safe))
    );
  else
    v_details := jsonb_build_object(
      case when tg_op = 'INSERT' then 'after' else 'before' end,
      (select coalesce(jsonb_object_agg(k, v_row -> k), '{}'::jsonb) from unnest(v_safe) k where v_row ? k)
    );
  end if;

  if v_reason is not null then
    v_details := v_details || jsonb_build_object('reason', v_reason);
  end if;

  perform app.log_event(
    case when tg_table_name = 'organisations' then (v_row ->> 'id')::uuid else (v_row ->> 'organisation_id')::uuid end,
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    (v_row ->> v_id_col)::uuid,
    v_details
  );
  return null;
end
$$;

create trigger organisations_touch before update on public.organisations for each row execute function app.touch();
create trigger profiles_touch before update on public.profiles for each row execute function app.touch();
create trigger memberships_touch before update on public.memberships for each row execute function app.touch();

create trigger organisations_audit after insert or update on public.organisations
  for each row execute function app.audit('name,default_language,min_group_size,retention_months,archived_at,is_synthetic');
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function app.audit('user_id,role,status', 'user_id');
create trigger invitations_audit after insert or update on public.invitations
  for each row execute function app.audit('role,expires_at,accepted_at,revoked_at');
