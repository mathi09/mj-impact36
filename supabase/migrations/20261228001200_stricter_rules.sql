-- Four additions for organisations with stricter rules of their own:
--   1. a second person has to approve a report,
--   2. a record of who opened a participant,
--   3. a decision to keep somebody's details longer, with a date and a reason,
--   4. the day on which a business value was asked.

alter table public.organisations
  add column second_approver boolean not null default false,
  add column record_reading  boolean not null default false;
comment on column public.organisations.second_approver is 'Whoever sent a report for approval cannot approve it.';
comment on column public.organisations.record_reading is 'Keep a record of who opened which participant on which day.';

grant update (second_approver, record_reading) on public.organisations to authenticated;
drop trigger organisations_audit on public.organisations;
create trigger organisations_audit after insert or update on public.organisations
  for each row execute function app.audit('name,default_language,min_group_size,retention_months,two_step_for,second_approver,record_reading,archived_at,is_synthetic');

-- ---------------------------------------------------------------------------
-- 1. Approval by a second person
-- ---------------------------------------------------------------------------

create or replace function public.approve_report(
  p_report uuid, p_actor uuid, p_content jsonb, p_external jsonb, p_filters jsonb,
  p_formula_version text, p_content_hash text, p_members jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r      public.reports;
  v_now  timestamptz := now();
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into r from public.reports where id = p_report for update;
  if r.id is null or not exists (
    select 1 from public.memberships m join public.organisations o on o.id = m.organisation_id
    where m.organisation_id = r.organisation_id and m.user_id = p_actor and m.role = 'org_admin' and m.status = 'active' and o.archived_at is null
  ) then
    perform app.deny();
  end if;
  if r.status <> 'in_review' then perform app.fail('report_wrong_step'); end if;
  if r.submitted_by = p_actor and (select o.second_approver from public.organisations o where o.id = r.organisation_id) then
    perform app.fail('report_needs_second_person');
  end if;

  -- Permission is checked again at the moment of approval.
  if exists (
    select 1 from jsonb_array_elements(p_members) m
    join public.enrolments e on e.id = (m ->> 'enrolment_id')::uuid
    where e.programme_id <> r.programme_id or not app.has_consent(e.participant_id, 'programme_monitoring')
  ) then
    perform app.fail('report_data_changed');
  end if;

  update public.reports set status = 'approved', approved_by = p_actor, approved_at = v_now where id = r.id;
  insert into public.report_snapshots (report_id, organisation_id, content, filters, formula_version, language, content_hash, approved_by, approved_at)
  values (r.id, r.organisation_id, p_content, p_filters, p_formula_version, r.language, p_content_hash, p_actor, v_now);
  insert into public.report_publications (report_id, organisation_id, content, formula_version, language, min_group_size, approved_at)
  select r.id, r.organisation_id, p_external, p_formula_version, r.language, o.min_group_size, v_now
  from public.organisations o where o.id = r.organisation_id;
  insert into public.report_members (report_id, organisation_id, enrolment_id, is_matched)
  select r.id, r.organisation_id, (m ->> 'enrolment_id')::uuid, (m ->> 'is_matched')::boolean from jsonb_array_elements(p_members) m;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Who opened a participant
-- ---------------------------------------------------------------------------

-- One line for each person, participant and day. It says nothing about what was
-- read, and lists of participants are not covered.
create table public.reading_log (
  organisation_id  uuid not null,
  participant_id   uuid not null,
  reader_id        uuid not null,
  read_on          date not null,
  primary key (participant_id, reader_id, read_on),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id),
  foreign key (organisation_id, reader_id) references public.memberships (organisation_id, user_id)
);
create index reading_log_newest on public.reading_log (organisation_id, read_on desc);

alter table public.reading_log enable row level security;
revoke all on public.reading_log from anon, authenticated;
grant select, insert, update, delete on public.reading_log to service_role;
grant select on public.reading_log to authenticated;
create policy reading_log_read on public.reading_log for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin')));

-- The application calls this for every page about one person. It writes only
-- where the organisation asks for a record, and drops lines after a year.
create function public.log_reading(p_participant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid;
  v_on   boolean;
begin
  if not coalesce(p_participant in (select app.visible_participant_ids()), false) then perform app.deny(); end if;
  select o.id, o.record_reading into v_org, v_on
  from public.participants p join public.organisations o on o.id = p.organisation_id where p.id = p_participant;
  if not v_on then return; end if;
  insert into public.reading_log (organisation_id, participant_id, reader_id, read_on)
  values (v_org, p_participant, app.actor_id(), app.today())
  on conflict do nothing;
  if found then
    delete from public.reading_log where organisation_id = v_org and read_on < (app.today() - interval '12 months')::date;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. Keeping details longer
-- ---------------------------------------------------------------------------

create table public.retention_holds (
  participant_id   uuid primary key,
  organisation_id  uuid not null,
  keep_until       date not null,
  reason           text not null check (char_length(btrim(reason)) between 3 and 300),
  decided_by       uuid not null,
  decided_at       timestamptz not null default now(),
  foreign key (organisation_id, participant_id) references public.participants (organisation_id, id),
  foreign key (organisation_id, decided_by) references public.memberships (organisation_id, user_id)
);
create index retention_holds_organisation on public.retention_holds (organisation_id, keep_until);

alter table public.retention_holds enable row level security;
revoke all on public.retention_holds from anon, authenticated;
grant select, insert, update, delete on public.retention_holds to service_role;
grant select on public.retention_holds to authenticated;
create policy retention_holds_read on public.retention_holds for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin')));

-- The reason stays out of the change history, because it may be about the person.
create trigger retention_holds_audit after insert or update or delete on public.retention_holds
  for each row execute function app.audit('keep_until', 'participant_id');

create function public.set_retention_hold(p_participant uuid, p_until date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.participants;
begin
  select * into p from public.participants where id = p_participant for update;
  perform app.require_org_admin(p.organisation_id);
  if p.anonymised_at is not null then perform app.fail('participant_already_removed'); end if;
  if nullif(btrim(p_reason), '') is null then perform app.fail('reason_required'); end if;
  if p_until is null or p_until <= app.today() or p_until > (app.today() + interval '10 years')::date then
    perform app.fail('keep_until_wrong');
  end if;
  insert into public.retention_holds (participant_id, organisation_id, keep_until, reason, decided_by)
  values (p.id, p.organisation_id, p_until, btrim(p_reason), app.actor_id())
  on conflict (participant_id) do update
    set keep_until = excluded.keep_until, reason = excluded.reason, decided_by = excluded.decided_by, decided_at = now();
end
$$;

create function public.end_retention_hold(p_participant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_org_admin((select organisation_id from public.participants where id = p_participant));
  delete from public.retention_holds where participant_id = p_participant;
end
$$;

-- The review comes back on the day after the last day of a longer period.
create or replace function app.retention_dates(p_org uuid) returns table (participant_id uuid, code text, last_ended_on date, review_on date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.code, max(c.ends_on), greatest((max(c.ends_on) + make_interval(months => o.retention_months))::date, h.keep_until + 1)
  from public.participants p
  join public.organisations o on o.id = p.organisation_id
  join public.enrolments e on e.participant_id = p.id
  join public.cohorts c on c.id = e.cohort_id
  left join public.retention_holds h on h.participant_id = p.id
  where p.organisation_id = p_org and p.anonymised_at is null
  group by p.id, p.code, o.retention_months, h.keep_until
$$;

create or replace function public.anonymise_participant(p_participant uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p              public.participants;
  v_enrolments   uuid[];
  v_removed      constant text := '(removed)';
begin
  select * into p from public.participants where id = p_participant for update;
  perform app.require_org_admin(p.organisation_id);
  if nullif(btrim(p_reason), '') is null then perform app.fail('reason_required'); end if;
  if p.anonymised_at is not null then perform app.fail('participant_already_removed'); end if;
  if exists (
    select 1 from public.enrolments e join public.cohorts c on c.id = e.cohort_id
    where e.participant_id = p.id and e.status = 'active' and c.ends_on >= app.today()
  ) then
    perform app.fail('participant_still_active');
  end if;
  if exists (select 1 from public.retention_holds h where h.participant_id = p.id and h.keep_until >= app.today()) then
    perform app.fail('participant_kept');
  end if;
  select array_agg(id) into v_enrolments from public.enrolments where participant_id = p.id;
  perform set_config('app.removing_person', 'yes', true);

  delete from public.participant_contacts where participant_id = p.id;
  delete from public.participant_identities where participant_id = p.id;
  delete from public.coaching_notes where enrolment_id = any (v_enrolments);
  delete from public.retention_holds where participant_id = p.id;
  update public.follow_ups
     set challenge = v_removed, action_agreed = v_removed, progress = null, evidence_ref = null,
         result = case when result is not null then v_removed end
   where enrolment_id = any (v_enrolments);
  -- A coaching visit to this person alone. Its title or venue may name them too.
  update public.sessions s
     set title = v_removed, objectives = null, venue = null, online_link = null,
         shared_summary = case when s.shared_summary is not null then v_removed end
   where s.format = 'individual'
     and exists (select 1 from public.attendance a where a.session_id = s.id and a.enrolment_id = any (v_enrolments))
     and not exists (select 1 from public.attendance a where a.session_id = s.id and a.enrolment_id <> all (v_enrolments));
  update public.enrolments set end_reason = v_removed where participant_id = p.id and end_reason is not null;
  update public.enrolment_transfers set reason = v_removed where enrolment_id = any (v_enrolments);
  update public.consent_records set note = null where participant_id = p.id and note is not null;
  update public.assessments set correction_reason = v_removed where enrolment_id = any (v_enrolments) and correction_reason is not null;
  update public.outcome_records
     set evidence_note = null, correction_reason = case when correction_reason is not null then v_removed end
   where enrolment_id = any (v_enrolments) and (evidence_note is not null or correction_reason is not null);
  -- The fingerprint of an uploaded row is made from the name and phone number.
  update public.import_rows set fingerprint = 'removed:' || id where result_enrolment_id = any (v_enrolments);
  update public.audit_events set details = details - 'reason'
   where organisation_id = p.organisation_id and details ? 'reason' and entity_id in (
     select p.id
     union all select unnest(v_enrolments)
     union all select id from public.attendance where enrolment_id = any (v_enrolments)
     union all select id from public.assessments where enrolment_id = any (v_enrolments)
     union all select id from public.outcome_records where enrolment_id = any (v_enrolments)
     union all select id from public.follow_ups where enrolment_id = any (v_enrolments)
     union all select id from public.enrolment_transfers where enrolment_id = any (v_enrolments)
     union all select id from public.consent_records where participant_id = p.id);
  perform set_config('app.removing_person', '', true);

  perform set_config('app.reason', btrim(p_reason), true);
  update public.participants set anonymised_at = now(), district = null where id = p.id;
  perform set_config('app.reason', '', true);
end
$$;

-- ---------------------------------------------------------------------------
-- 4. The day a business value was asked
-- ---------------------------------------------------------------------------

alter table public.outcome_records add column asked_on date;
comment on column public.outcome_records.asked_on is 'Day of the conversation. Empty for values saved before this was asked.';
drop trigger outcome_records_audit on public.outcome_records;
create trigger outcome_records_audit after insert or update on public.outcome_records
  for each row execute function app.audit('enrolment_id,wave_id,indicator_id,state,value,asked_on,revision,is_current');

create or replace function app.check_outcome() returns trigger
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
  if new.asked_on > app.today() then
    perform app.fail('date_in_future');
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
    if new.reference_month > new.asked_on then
      perform app.fail('outcome_month_after_asked');
    end if;
  end if;
  return new;
end
$$;

-- p_values: [{"indicator_id", "state", "value", "codes", "reference_month", "source", "evidence_note", "asked_on"}, ...]
create or replace function public.save_outcomes(p_enrolment uuid, p_wave uuid, p_values jsonb, p_reason text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  e          public.enrolments;
  x          jsonb;
  i          public.outcome_indicators;
  v_current  public.outcome_records;
  v_state    public.value_state;
  v_value    numeric;
  v_codes    text[];
  v_month    date;
  v_source   public.value_source;
  v_note     text;
  v_asked    date;
  v_saved    integer := 0;
begin
  perform app.require_visible_enrolment(p_enrolment);
  select * into e from public.enrolments where id = p_enrolment for update;
  perform app.require_open_cohort(e.cohort_id);
  if e.status = 'void' then perform app.fail('enrolment_not_active'); end if;
  if not exists (select 1 from public.programme_waves where id = p_wave and programme_id = e.programme_id) then
    perform app.fail('wave_not_in_programme');
  end if;

  for x in select * from jsonb_array_elements(p_values) loop
    select * into i from public.outcome_indicators where id = (x ->> 'indicator_id')::uuid and organisation_id = e.organisation_id;
    if i.id is null then perform app.fail('indicator_not_found'); end if;
    v_state  := (x ->> 'state')::public.value_state;
    v_value  := case when v_state = 'recorded' then nullif(x ->> 'value', '')::numeric end;
    v_codes  := case when v_state = 'recorded' and jsonb_typeof(x -> 'codes') = 'array'
                     then array(select jsonb_array_elements_text(x -> 'codes') order by 1) end;
    v_month  := nullif(x ->> 'reference_month', '')::date;
    v_source := nullif(x ->> 'source', '')::public.value_source;
    v_note   := nullif(btrim(x ->> 'evidence_note'), '');
    v_asked  := nullif(x ->> 'asked_on', '')::date;

    select * into v_current from public.outcome_records
     where enrolment_id = e.id and wave_id = p_wave and indicator_id = i.id and is_current;
    -- Values from before this column existed have no date. Nobody has to invent one.
    if v_asked is null and (v_current.id is null or v_current.asked_on is not null) then perform app.fail('outcome_needs_date'); end if;
    if v_current.id is not null then
      continue when (v_current.state, v_current.value, v_current.codes, v_current.reference_month, v_current.source, v_current.evidence_note, v_current.asked_on)
        is not distinct from (v_state, v_value, v_codes, v_month, v_source, v_note, v_asked);
      if nullif(btrim(p_reason), '') is null then perform app.fail('correction_needs_reason'); end if;
      perform set_config('app.reason', btrim(p_reason), true);
      update public.outcome_records set is_current = false where id = v_current.id;
    end if;

    insert into public.outcome_records (organisation_id, programme_id, enrolment_id, wave_id, indicator_id, state, value, codes, unit, reference_month,
      source, evidence_note, asked_on, revision, supersedes_id, correction_reason, recorded_by)
    values (e.organisation_id, e.programme_id, e.id, p_wave, i.id, v_state, v_value, v_codes, i.unit, v_month, v_source, v_note, v_asked,
      coalesce(v_current.revision, 0) + 1, v_current.id, case when v_current.id is not null then btrim(p_reason) end, app.actor_id());
    v_saved := v_saved + 1;
  end loop;
  perform set_config('app.reason', '', true);
  return v_saved;
end
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.log_reading(uuid), public.set_retention_hold(uuid, date, text), public.end_retention_hold(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.log_reading(uuid), public.set_retention_hold(uuid, date, text), public.end_retention_hold(uuid) to authenticated;
