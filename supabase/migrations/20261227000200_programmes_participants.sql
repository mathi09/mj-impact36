-- Programmes, cohorts, staff assignments, participants, permissions, enrolments, imports.
--
-- Every child row carries organisation_id, and foreign keys include it. The
-- database therefore refuses a row that points at another organisation's record.

-- ---------------------------------------------------------------------------
-- Programmes and cohorts
-- ---------------------------------------------------------------------------

create table public.programmes (
  id                uuid primary key default gen_random_uuid(),
  organisation_id   uuid not null references public.organisations (id),
  code              text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  name              text not null check (char_length(btrim(name)) between 3 and 200),
  objectives        text check (char_length(objectives) <= 4000),
  location          text check (char_length(location) <= 200),
  venue             text check (char_length(venue) <= 200),
  funder_name       text check (char_length(funder_name) <= 200),
  starts_on         date not null,
  ends_on           date not null,
  owner_id          uuid not null,
  target_enrolment  integer check (target_enrolment between 1 and 100000),
  archived_at       timestamptz,
  created_by        uuid not null default auth.uid() references public.profiles (user_id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (organisation_id, id),
  unique (organisation_id, code),
  foreign key (organisation_id, owner_id) references public.memberships (organisation_id, user_id)
);

create table public.cohorts (
  id                uuid primary key default gen_random_uuid(),
  organisation_id   uuid not null,
  programme_id      uuid not null,
  code              text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
  name              text not null check (char_length(btrim(name)) between 1 and 120),
  venue             text check (char_length(venue) <= 200),
  starts_on         date not null,
  ends_on           date not null,
  target_enrolment  integer check (target_enrolment between 1 and 100000),
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (organisation_id, id),
  unique (organisation_id, programme_id, id),
  unique (programme_id, code),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id)
);
create index cohorts_programme_idx on public.cohorts (programme_id);

-- Assessment points. Follow-ups count days from the last training day of the cohort.
create table public.programme_waves (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  code             text not null check (code ~ '^(baseline|post|fu[1-9][0-9]{0,2})$'),
  kind             public.wave_kind not null,
  day_offset       integer not null default 0 check (day_offset between 0 and 730),
  label_en         text not null check (char_length(btrim(label_en)) between 2 and 80),
  label_ms         text not null check (char_length(btrim(label_ms)) between 2 and 80),
  position         integer not null,
  is_active        boolean not null default true,
  check ((kind = 'baseline') = (code = 'baseline')),
  check ((kind = 'post') = (code = 'post')),
  unique (programme_id, code),
  unique (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id)
);

create table public.programme_targets (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  label_en         text not null check (char_length(btrim(label_en)) between 2 and 160),
  label_ms         text not null check (char_length(btrim(label_ms)) between 2 and 160),
  measure          public.target_measure not null default 'relative_gain',
  operator         public.target_operator not null,
  threshold        numeric(8, 3) not null check (threshold >= 0),
  goal_share       numeric(5, 2) check (goal_share between 0 and 100),
  position         integer not null default 1,
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id) on delete cascade
);
comment on column public.programme_targets.goal_share is 'Percentage of matched participants the programme hopes will reach the threshold.';
create index programme_targets_programme_idx on public.programme_targets (programme_id);

create table public.programme_managers (
  organisation_id  uuid not null,
  programme_id     uuid not null,
  user_id          uuid not null,
  assigned_at      timestamptz not null default now(),
  primary key (programme_id, user_id),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id),
  foreign key (organisation_id, user_id) references public.memberships (organisation_id, user_id)
);
create index programme_managers_user_idx on public.programme_managers (user_id);

create table public.cohort_coaches (
  organisation_id  uuid not null,
  cohort_id        uuid not null,
  user_id          uuid not null,
  assigned_at      timestamptz not null default now(),
  primary key (cohort_id, user_id),
  foreign key (organisation_id, cohort_id) references public.cohorts (organisation_id, id),
  foreign key (organisation_id, user_id) references public.memberships (organisation_id, user_id)
);
create index cohort_coaches_user_idx on public.cohort_coaches (user_id);

-- ---------------------------------------------------------------------------
-- Participants. The name and the phone number live in their own tables, away
-- from outcome records, each with its own access rule.
-- ---------------------------------------------------------------------------

create table public.participants (
  id                  uuid primary key default gen_random_uuid(),
  organisation_id     uuid not null references public.organisations (id),
  code                text not null,
  district            text check (char_length(district) <= 80),
  age_band            text check (age_band in ('18-24', '25-34', '35-44', '45-54', '55-64', '65+')),
  business_sector     text check (business_sector in ('food_beverage', 'fashion_textiles', 'handicraft', 'beauty_wellness', 'agriculture', 'retail', 'services', 'other')),
  business_stage      text check (business_stage in ('idea', 'start_up', 'growing', 'established')),
  preferred_language  public.language_code,
  anonymised_at       timestamptz,
  created_by          uuid not null default auth.uid() references public.profiles (user_id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (organisation_id, id),
  unique (organisation_id, code)
);

create function app.name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(' ' || regexp_replace(lower(p_name), '[^[:alnum:]]+', ' ', 'g') || ' ', ' (bt|bte|bti|binte) ', ' binti ', 'g'),
    '\s+', ' ', 'g'))
$$;

create table public.participant_identities (
  participant_id    uuid primary key,
  organisation_id   uuid not null,
  full_name         text not null check (char_length(btrim(full_name)) between 2 and 160),
  name_key          text generated always as (app.name_key(full_name)) stored,
  registration_ref  text check (char_length(registration_ref) between 1 and 40),
  updated_at        timestamptz not null default now(),
  check (not app.looks_like_identity_number(registration_ref)),
  check (not app.looks_like_identity_number(full_name)),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id) on delete cascade
);
comment on column public.participant_identities.registration_ref is 'Reference used by the organiser, such as a form number. Never a national identity number.';
create unique index participant_identities_ref on public.participant_identities (organisation_id, lower(registration_ref)) where registration_ref is not null;
create index participant_identities_name on public.participant_identities (organisation_id, name_key);

create table public.participant_contacts (
  participant_id   uuid primary key,
  organisation_id  uuid not null,
  phone            text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at       timestamptz not null default now(),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id) on delete cascade
);
create index participant_contacts_phone on public.participant_contacts (organisation_id, phone);

create function app.assign_participant_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_number integer;
  v_prefix text;
begin
  insert into app.participant_counters as c (organisation_id, last_number)
  values (new.organisation_id, 1)
  on conflict (organisation_id) do update set last_number = c.last_number + 1
  returning last_number into v_number;

  select participant_code_prefix into v_prefix from public.organisations where id = new.organisation_id;
  new.code := v_prefix || '-' || lpad(v_number::text, greatest(4, length(v_number::text)), '0');
  return new;
end
$$;
create trigger participants_code before insert on public.participants
  for each row execute function app.assign_participant_code();

create function app.keep_participant_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.code is distinct from old.code or new.organisation_id is distinct from old.organisation_id then
    perform app.fail('participant_code_is_permanent');
  end if;
  return new;
end
$$;
create trigger participants_code_stable before update on public.participants
  for each row execute function app.keep_participant_code();

-- ---------------------------------------------------------------------------
-- Permissions (consent). Notices are versioned and records are append only.
-- ---------------------------------------------------------------------------

create table public.consent_notices (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id),
  purpose          public.consent_purpose not null,
  version          integer not null check (version > 0),
  body_en          text not null check (char_length(btrim(body_en)) between 10 and 4000),
  body_ms          text not null check (char_length(btrim(body_ms)) between 10 and 4000),
  published_by     uuid references public.profiles (user_id),
  published_at     timestamptz not null default now(),
  unique (organisation_id, purpose, version),
  unique (organisation_id, purpose, id)
);
create trigger consent_notices_permanent before update or delete on public.consent_notices
  for each row execute function app.block_change();

create table public.consent_records (
  id               uuid primary key default gen_random_uuid(),
  seq              bigint generated always as identity,
  organisation_id  uuid not null,
  participant_id   uuid not null,
  purpose          public.consent_purpose not null,
  status           public.consent_status not null,
  notice_id        uuid not null,
  recorded_on      date not null,
  method           text not null default 'written' check (method in ('written', 'verbal', 'digital')),
  note             text check (char_length(note) <= 500),
  recorded_by      uuid not null references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id),
  foreign key (organisation_id, purpose, notice_id) references public.consent_notices (organisation_id, purpose, id)
);
create index consent_records_latest on public.consent_records (participant_id, purpose, seq desc);
create trigger consent_records_permanent before update or delete on public.consent_records
  for each row execute function app.block_change('{note}');

create view public.current_consents with (security_invoker = true) as
  select distinct on (participant_id, purpose)
    organisation_id, participant_id, purpose, status, notice_id, recorded_on, method, recorded_by, created_at
  from public.consent_records
  order by participant_id, purpose, seq desc;
comment on view public.current_consents is 'Latest decision for each person and purpose. No row means permission was never recorded, which counts as not given.';

create function app.has_consent(p_participant uuid, p_purpose public.consent_purpose) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select status = 'granted' from public.consent_records
    where participant_id = p_participant and purpose = p_purpose
    order by seq desc limit 1
  ), false)
$$;

-- ---------------------------------------------------------------------------
-- Enrolments
-- ---------------------------------------------------------------------------

create table public.enrolments (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  cohort_id        uuid not null,
  participant_id   uuid not null,
  status           public.enrolment_status not null default 'active',
  enrolled_on      date not null default app.today(),
  ended_on         date,
  end_reason       text check (char_length(end_reason) <= 500),
  export_code      text not null,
  created_by       uuid not null default auth.uid() references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (status not in ('withdrawn', 'void') or end_reason is not null),
  unique (organisation_id, id),
  unique (organisation_id, programme_id, id),
  unique (programme_id, export_code),
  foreign key (organisation_id, programme_id, cohort_id) references public.cohorts (organisation_id, programme_id, id),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id)
);
create unique index enrolments_one_active on public.enrolments (programme_id, participant_id) where status = 'active';
create index enrolments_cohort_idx on public.enrolments (cohort_id);
create index enrolments_participant_idx on public.enrolments (participant_id);
comment on column public.enrolments.export_code is 'Random code used only in exports of this programme. It links waves without revealing the participant code.';

create function app.random_code(p_length integer) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes    bytea := extensions.gen_random_bytes(p_length);
  v_out      text := '';
begin
  for i in 0 .. p_length - 1 loop
    v_out := v_out || substr(v_alphabet, get_byte(v_bytes, i) % 32 + 1, 1);
  end loop;
  return v_out;
end
$$;

create function app.assign_export_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  loop
    new.export_code := 'R' || app.random_code(7);
    exit when not exists (
      select 1 from public.enrolments where programme_id = new.programme_id and export_code = new.export_code
    );
  end loop;
  return new;
end
$$;
create trigger enrolments_export_code before insert on public.enrolments
  for each row execute function app.assign_export_code();

create table public.enrolment_transfers (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  enrolment_id     uuid not null,
  from_cohort_id   uuid not null,
  to_cohort_id     uuid not null,
  reason           text not null check (char_length(btrim(reason)) between 3 and 500),
  transferred_on   date not null default app.today(),
  transferred_by   uuid not null references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  check (from_cohort_id <> to_cohort_id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, from_cohort_id) references public.cohorts (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, to_cohort_id) references public.cohorts (organisation_id, programme_id, id)
);
create index enrolment_transfers_enrolment_idx on public.enrolment_transfers (enrolment_id);
create trigger enrolment_transfers_permanent before update or delete on public.enrolment_transfers
  for each row execute function app.block_change('{reason}');

-- ---------------------------------------------------------------------------
-- CSV imports
-- ---------------------------------------------------------------------------

create table public.import_batches (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  cohort_id        uuid not null,
  file_name        text not null check (char_length(file_name) between 1 and 200),
  file_hash        text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  mapping          jsonb not null,
  status           text not null default 'preview' check (status in ('preview', 'committed', 'discarded')),
  created_count    integer not null default 0,
  linked_count     integer not null default 0,
  skipped_count    integer not null default 0,
  error_count      integer not null default 0,
  created_by       uuid not null references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  committed_at     timestamptz,
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id, cohort_id) references public.cohorts (organisation_id, programme_id, id)
);
create index import_batches_programme_idx on public.import_batches (programme_id, created_at desc);

create table public.import_rows (
  id                      uuid primary key default gen_random_uuid(),
  organisation_id         uuid not null,
  batch_id                uuid not null,
  programme_id            uuid not null,
  row_number              integer not null check (row_number > 0),
  fingerprint             text not null,
  data                    jsonb,
  errors                  jsonb not null default '[]'::jsonb,
  duplicate_kind          text check (duplicate_kind in (
                            'already_imported', 'already_enrolled', 'same_person', 'same_phone', 'same_name', 'repeated_in_file', 'similar_in_file')),
  matched_participant_id  uuid,
  matched_row             integer,
  decision                text check (decision in ('create', 'link', 'skip')),
  outcome                 text check (outcome in ('created', 'linked', 'skipped', 'error')),
  result_enrolment_id     uuid,
  unique (batch_id, row_number),
  foreign key (organisation_id, batch_id) references public.import_batches (organisation_id, id) on delete cascade,
  foreign key (organisation_id, matched_participant_id) references public.participants (organisation_id, id),
  foreign key (organisation_id, result_enrolment_id) references public.enrolments (organisation_id, id)
);
comment on column public.import_rows.data is 'Uploaded values. Cleared as soon as the batch is confirmed or discarded.';
comment on column public.import_rows.matched_row is 'Earlier row of the same file that this row repeats or resembles.';
-- The same source row can enter a programme once, even from a renamed or reordered file.
create unique index import_rows_once on public.import_rows (programme_id, fingerprint) where outcome in ('created', 'linked');

-- ---------------------------------------------------------------------------
-- Timestamps and audit
-- ---------------------------------------------------------------------------

create trigger programmes_touch before update on public.programmes for each row execute function app.touch();
create trigger cohorts_touch before update on public.cohorts for each row execute function app.touch();
create trigger participants_touch before update on public.participants for each row execute function app.touch();
create trigger participant_identities_touch before update on public.participant_identities for each row execute function app.touch();
create trigger participant_contacts_touch before update on public.participant_contacts for each row execute function app.touch();
create trigger enrolments_touch before update on public.enrolments for each row execute function app.touch();

create trigger programmes_audit after insert or update on public.programmes
  for each row execute function app.audit('code,name,starts_on,ends_on,target_enrolment,archived_at,owner_id');
create trigger cohorts_audit after insert or update on public.cohorts
  for each row execute function app.audit('code,name,starts_on,ends_on,target_enrolment,archived_at');
create trigger programme_waves_audit after insert or update or delete on public.programme_waves
  for each row execute function app.audit('code,day_offset,is_active');
create trigger programme_targets_audit after insert or update or delete on public.programme_targets
  for each row execute function app.audit('measure,operator,threshold,goal_share');
create trigger programme_managers_audit after insert or delete on public.programme_managers
  for each row execute function app.audit('user_id,programme_id', 'programme_id');
create trigger cohort_coaches_audit after insert or delete on public.cohort_coaches
  for each row execute function app.audit('user_id,cohort_id', 'cohort_id');
create trigger participants_audit after insert or update on public.participants
  for each row execute function app.audit('code,anonymised_at');
create trigger participant_identities_audit after update or delete on public.participant_identities
  for each row execute function app.audit('', 'participant_id');
create trigger participant_contacts_audit after insert or update or delete on public.participant_contacts
  for each row execute function app.audit('', 'participant_id');
create trigger consent_notices_audit after insert on public.consent_notices
  for each row execute function app.audit('purpose,version');
create trigger consent_records_audit after insert on public.consent_records
  for each row execute function app.audit('participant_id,purpose,status,recorded_on');
create trigger enrolments_audit after insert or update on public.enrolments
  for each row execute function app.audit('status,cohort_id,enrolled_on,ended_on');
create trigger import_batches_audit after insert or update on public.import_batches
  for each row execute function app.audit('status,created_count,linked_count,skipped_count,error_count');
