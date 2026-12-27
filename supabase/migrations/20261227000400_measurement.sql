-- Assessment instruments with locked versions, assessments with traceable
-- corrections, and separate business outcomes.

create table public.instruments (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id),
  code             text not null check (code ~ '^[A-Z][A-Z0-9_]{1,19}$'),
  name_en          text not null check (char_length(btrim(name_en)) between 3 and 160),
  name_ms          text not null check (char_length(btrim(name_ms)) between 3 and 160),
  created_at       timestamptz not null default now(),
  unique (organisation_id, code),
  unique (organisation_id, id)
);

create table public.instrument_versions (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  instrument_id    uuid not null,
  version          integer not null check (version > 0),
  status           public.version_status not null default 'draft',
  scoring          public.scoring_method not null default 'direct',
  direction        public.score_direction not null default 'higher_is_better',
  score_min        numeric(8, 3) not null default 0,
  score_max        numeric(8, 3) not null default 10,
  unit_en          text not null default 'points' check (char_length(btrim(unit_en)) between 1 and 40),
  unit_ms          text not null default 'mata' check (char_length(btrim(unit_ms)) between 1 and 40),
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  check (score_max > score_min),
  check ((status = 'draft') = (published_at is null)),
  unique (instrument_id, version),
  unique (organisation_id, id),
  foreign key (organisation_id, instrument_id) references public.instruments (organisation_id, id)
);

create table public.instrument_items (
  id                     uuid primary key default gen_random_uuid(),
  organisation_id        uuid not null,
  instrument_version_id  uuid not null,
  position               integer not null check (position > 0),
  text_en                text not null check (char_length(btrim(text_en)) between 3 and 1000),
  text_ms                text not null check (char_length(btrim(text_ms)) between 3 and 1000),
  value_min              numeric(8, 3) not null default 0,
  value_max              numeric(8, 3) not null default 1,
  is_required            boolean not null default true,
  check (value_max > value_min),
  unique (instrument_version_id, position),
  unique (instrument_version_id, id),
  foreign key (organisation_id, instrument_version_id) references public.instrument_versions (organisation_id, id) on delete cascade
);

alter table public.programmes add column instrument_id uuid;
alter table public.programmes add foreign key (organisation_id, instrument_id) references public.instruments (organisation_id, id);
comment on column public.programmes.instrument_id is 'Instrument used for the before and after comparison.';

create table public.assessments (
  id                     uuid primary key default gen_random_uuid(),
  organisation_id        uuid not null,
  programme_id           uuid not null,
  enrolment_id           uuid not null,
  wave_id                uuid not null,
  instrument_version_id  uuid not null,
  status                 public.assessment_status not null default 'draft',
  state                  public.value_state not null default 'recorded',
  assessed_on            date not null,
  total_score            numeric(8, 3),
  revision               integer not null default 1 check (revision > 0),
  supersedes_id          uuid,
  correction_reason      text check (char_length(btrim(correction_reason)) between 3 and 500),
  recorded_by            uuid not null references public.profiles (user_id),
  recorded_at            timestamptz not null default now(),
  finalised_at           timestamptz,
  check (status = 'draft' or (state = 'recorded') = (total_score is not null)),
  check ((status = 'draft') = (finalised_at is null)),
  check ((revision = 1) = (supersedes_id is null)),
  check (revision = 1 or correction_reason is not null),
  unique (organisation_id, id),
  unique (instrument_version_id, id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, wave_id) references public.programme_waves (organisation_id, programme_id, id),
  foreign key (organisation_id, instrument_version_id) references public.instrument_versions (organisation_id, id),
  foreign key (organisation_id, supersedes_id) references public.assessments (organisation_id, id)
);
-- One current finalised response for each enrolment, instrument version and wave.
create unique index assessments_one_final on public.assessments (enrolment_id, instrument_version_id, wave_id) where status = 'finalised';
create unique index assessments_one_draft on public.assessments (enrolment_id, instrument_version_id, wave_id) where status = 'draft';
create index assessments_programme_idx on public.assessments (programme_id, status);

create table public.assessment_items (
  assessment_id          uuid not null,
  organisation_id        uuid not null,
  instrument_version_id  uuid not null,
  item_id                uuid not null,
  state                  public.value_state not null default 'recorded',
  value                  numeric(8, 3),
  primary key (assessment_id, item_id),
  check ((state = 'recorded') = (value is not null)),
  foreign key (instrument_version_id, assessment_id) references public.assessments (instrument_version_id, id) on delete cascade,
  foreign key (organisation_id, assessment_id) references public.assessments (organisation_id, id) on delete cascade,
  foreign key (instrument_version_id, item_id) references public.instrument_items (instrument_version_id, id)
);

-- A version is locked from its first response. Only retiring it stays possible.
create function app.version_is_used(p_version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assessments where instrument_version_id = p_version)
$$;

create function app.guard_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if app.version_is_used(old.id) then perform app.fail('instrument_version_locked'); end if;
    return old;
  end if;
  if app.version_is_used(old.id)
     and (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    perform app.fail('instrument_version_locked');
  end if;
  return new;
end
$$;
create trigger instrument_versions_lock before update or delete on public.instrument_versions
  for each row execute function app.guard_version();

create function app.guard_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_version uuid := case when tg_op = 'DELETE' then old.instrument_version_id else new.instrument_version_id end;
begin
  if app.version_is_used(v_version)
     or (tg_op = 'UPDATE' and app.version_is_used(old.instrument_version_id)) then
    perform app.fail('instrument_version_locked');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
create trigger instrument_items_lock before insert or update or delete on public.instrument_items
  for each row execute function app.guard_items();

-- Scores must fit the scale of their version, whichever path wrote them.
create function app.check_assessment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v public.instrument_versions;
begin
  if tg_op = 'UPDATE' and app.removing_person() and (to_jsonb(new) - 'correction_reason') = (to_jsonb(old) - 'correction_reason') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    if old.status = 'finalised' and new.status = 'superseded'
       and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
      return new;
    end if;
    perform app.fail('assessment_is_final');
  end if;
  select * into v from public.instrument_versions where id = new.instrument_version_id;
  if v.status = 'draft' then
    perform app.fail('instrument_not_published');
  end if;
  if new.total_score is not null and (new.total_score < v.score_min or new.total_score > v.score_max) then
    perform app.fail('score_out_of_range');
  end if;
  return new;
end
$$;
create trigger assessments_check before insert or update on public.assessments
  for each row execute function app.check_assessment();

-- ---------------------------------------------------------------------------
-- Business outcomes. Each indicator stands alone; nothing is combined into an index.
-- ---------------------------------------------------------------------------

create table public.outcome_indicators (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id),
  code             text not null check (code ~ '^[a-z][a-z0-9_]{2,39}$'),
  label_en         text not null check (char_length(btrim(label_en)) between 2 and 120),
  label_ms         text not null check (char_length(btrim(label_ms)) between 2 and 120),
  value_type       public.indicator_type not null,
  unit             text not null check (char_length(btrim(unit)) between 1 and 40),
  value_min        numeric(14, 2),
  value_max        numeric(14, 2),
  direction        public.score_direction not null default 'higher_is_better',
  options          jsonb not null default '[]'::jsonb,
  needs_month      boolean not null default false,
  is_active        boolean not null default true,
  position         integer not null default 1,
  unique (organisation_id, code),
  unique (organisation_id, id),
  check (value_max is null or value_min is null or value_max > value_min)
);
comment on column public.outcome_indicators.unit is 'Unit code such as MYR_PER_MONTH. Two values are compared only when their units match.';

create table public.outcome_records (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null,
  programme_id       uuid not null,
  enrolment_id       uuid not null,
  wave_id            uuid not null,
  indicator_id       uuid not null,
  state              public.value_state not null default 'recorded',
  value              numeric(14, 2),
  codes              text[],
  unit               text not null,
  reference_month    date check (reference_month = date_trunc('month', reference_month)::date),
  source             public.value_source,
  evidence_note      text check (char_length(evidence_note) <= 500),
  is_current         boolean not null default true,
  revision           integer not null default 1 check (revision > 0),
  supersedes_id      uuid,
  correction_reason  text check (char_length(btrim(correction_reason)) between 3 and 500),
  recorded_by        uuid not null references public.profiles (user_id),
  recorded_at        timestamptz not null default now(),
  check ((state = 'recorded') = (value is not null or codes is not null)),
  check (value is null or codes is null),
  check (state <> 'recorded' or source is not null),
  check ((revision = 1) = (supersedes_id is null)),
  check (revision = 1 or correction_reason is not null),
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, wave_id) references public.programme_waves (organisation_id, programme_id, id),
  foreign key (organisation_id, indicator_id) references public.outcome_indicators (organisation_id, id),
  foreign key (organisation_id, supersedes_id) references public.outcome_records (organisation_id, id)
);
create unique index outcome_records_one_current on public.outcome_records (enrolment_id, wave_id, indicator_id) where is_current;
create index outcome_records_programme_idx on public.outcome_records (programme_id) where is_current;

create function app.check_outcome() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v public.outcome_indicators;
begin
  if tg_op = 'UPDATE' then
    if app.removing_person() and (to_jsonb(new) - '{evidence_note,correction_reason}'::text[]) = (to_jsonb(old) - '{evidence_note,correction_reason}'::text[]) then
      return new;
    end if;
    if old.is_current and not new.is_current
       and (to_jsonb(new) - 'is_current') = (to_jsonb(old) - 'is_current') then
      return new;
    end if;
    perform app.fail('outcome_is_final');
  end if;
  select * into v from public.outcome_indicators where id = new.indicator_id;
  if new.state = 'recorded' then
    if (v.value_type = 'codes') <> (new.codes is not null) then
      perform app.fail('outcome_wrong_type');
    end if;
    if new.value is not null and (new.value < v.value_min or new.value > v.value_max) then
      perform app.fail('outcome_out_of_range');
    end if;
    if v.value_type = 'count' and new.value <> trunc(new.value) then
      perform app.fail('outcome_must_be_whole');
    end if;
    if new.codes is not null and exists (
      select 1 from unnest(new.codes) c where not exists (
        select 1 from jsonb_array_elements(v.options) o where o ->> 'code' = c)
    ) then
      perform app.fail('outcome_unknown_option');
    end if;
    if v.needs_month and new.reference_month is null then
      perform app.fail('outcome_needs_month');
    end if;
    if new.reference_month > app.today() then
      perform app.fail('outcome_month_in_future');
    end if;
  end if;
  return new;
end
$$;
create trigger outcome_records_check before insert or update on public.outcome_records
  for each row execute function app.check_outcome();

create trigger instruments_audit after insert or update on public.instruments
  for each row execute function app.audit('code');
create trigger instrument_versions_audit after insert or update or delete on public.instrument_versions
  for each row execute function app.audit('version,status,scoring,direction,score_min,score_max');
create trigger assessments_audit after insert or update on public.assessments
  for each row execute function app.audit('enrolment_id,wave_id,status,state,total_score,revision');
create trigger outcome_indicators_audit after insert or update on public.outcome_indicators
  for each row execute function app.audit('code,unit,value_min,value_max,is_active');
create trigger outcome_records_audit after insert or update on public.outcome_records
  for each row execute function app.audit('enrolment_id,wave_id,indicator_id,state,value,revision,is_current');
