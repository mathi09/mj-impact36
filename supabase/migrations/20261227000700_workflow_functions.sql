-- Workflow functions. Each one is a single transaction, checks who is calling,
-- and applies the same rules whichever screen or script calls it.

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------

create function app.require_managed_programme(p_programme uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(p_programme in (select app.managed_programme_ids()), false) then
    perform app.deny();
  end if;
end
$$;

create function app.require_org_admin(p_org uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(p_org in (select app.org_ids_for('org_admin')), false) then
    perform app.deny();
  end if;
end
$$;

create function app.require_visible_cohort(p_cohort uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(p_cohort in (select app.visible_cohort_ids()), false) then
    perform app.deny();
  end if;
end
$$;

create function app.require_visible_enrolment(p_enrolment uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(p_enrolment in (select app.visible_enrolment_ids()), false) then
    perform app.deny();
  end if;
end
$$;

-- An archived programme or cohort is read only until it is restored.
create function app.require_open_cohort(p_cohort uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.cohorts c join public.programmes p on p.id = c.programme_id
    where c.id = p_cohort and (c.archived_at is not null or p.archived_at is not null)
  ) then
    perform app.fail('programme_archived');
  end if;
end
$$;

-- The same rule for changes made directly through the data API.
create function app.block_when_archived() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if not app.removing_person() and exists (
    select 1 from public.programmes p left join public.cohorts c on c.programme_id = p.id and c.id = (v_row ->> 'cohort_id')::uuid
    where (p.id = (v_row ->> 'programme_id')::uuid or c.id is not null)
      and (p.archived_at is not null or c.archived_at is not null)
  ) then
    perform app.fail('programme_archived');
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
create trigger cohorts_open before insert or update on public.cohorts for each row execute function app.block_when_archived();
create trigger programme_waves_open before insert or update on public.programme_waves for each row execute function app.block_when_archived();
create trigger programme_targets_open before insert or update or delete on public.programme_targets for each row execute function app.block_when_archived();
create trigger cohort_coaches_open before insert on public.cohort_coaches for each row execute function app.block_when_archived();
create trigger sessions_open before insert or update on public.sessions for each row execute function app.block_when_archived();
create trigger coaching_notes_open before insert or update on public.coaching_notes for each row execute function app.block_when_archived();

-- While archived, the only change allowed on the record itself is to restore it.
create function app.keep_archived() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.archived_at is not null and new.archived_at is not null then
    perform app.fail('programme_archived');
  end if;
  return new;
end
$$;
create trigger programmes_keep_archived before update on public.programmes for each row execute function app.keep_archived();
create trigger cohorts_keep_archived before update on public.cohorts for each row execute function app.keep_archived();

create function app.latest_notice(p_org uuid, p_purpose public.consent_purpose) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.consent_notices where organisation_id = p_org and purpose = p_purpose order by version desc limit 1
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

create function app.write_consent(
  p_org uuid, p_participant uuid, p_purpose public.consent_purpose, p_status public.consent_status,
  p_on date, p_method text, p_note text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice uuid := app.latest_notice(p_org, p_purpose);
begin
  if v_notice is null then
    perform app.fail('consent_notice_missing');
  end if;
  if p_on is null or p_on > app.today() then
    perform app.fail('date_in_future');
  end if;
  insert into public.consent_records (organisation_id, participant_id, purpose, status, notice_id, recorded_on, method, note, recorded_by)
  values (p_org, p_participant, p_purpose, p_status, v_notice, p_on, coalesce(p_method, 'written'), nullif(btrim(p_note), ''), app.actor_id());
end
$$;

create function public.record_consent(
  p_participant uuid, p_purpose public.consent_purpose, p_status public.consent_status,
  p_recorded_on date, p_method text default 'written', p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org         uuid;
  v_current     public.consent_status;
  v_current_on  date;
begin
  if not coalesce(p_participant in (select app.managed_participant_ids()), false) then
    -- A coach may record that someone has withdrawn, never that they agreed.
    if not (p_status = 'withdrawn' and coalesce(p_participant in (select app.visible_participant_ids()), false)) then
      perform app.deny();
    end if;
  end if;
  select organisation_id into v_org from public.participants where id = p_participant;
  select status, recorded_on into v_current, v_current_on from public.consent_records
   where participant_id = p_participant and purpose = p_purpose order by seq desc limit 1;
  if v_current is not distinct from p_status then
    perform app.fail('consent_unchanged');
  end if;
  if p_recorded_on < v_current_on then
    perform app.fail('consent_older_than_latest');
  end if;
  if p_status = 'withdrawn' and v_current is distinct from 'granted' then
    perform app.fail('consent_nothing_to_withdraw');
  end if;
  perform app.write_consent(v_org, p_participant, p_purpose, p_status, p_recorded_on, p_method, p_note);
end
$$;

-- ---------------------------------------------------------------------------
-- Enrolment
-- ---------------------------------------------------------------------------

create function app.reference_owner(p_org uuid, p_ref text) returns uuid
language sql stable security definer set search_path = '' as $$
  select participant_id from public.participant_identities
  where organisation_id = p_org and lower(registration_ref) = lower(nullif(btrim(p_ref), ''))
$$;

create function app.enrol(
  p_cohort uuid, p_participant uuid, p_person jsonb, p_consents jsonb,
  p_consent_date date, p_consent_method text, p_enrolled_on date
) returns table (participant_id uuid, enrolment_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c              public.cohorts;
  v_participant  uuid := p_participant;
  v_enrolment    uuid;
  v_purpose      text;
  v_status       text;
  v_current      public.consent_status;
  v_current_on   date;
  v_given_on     date := coalesce(p_consent_date, app.today());
begin
  select * into c from public.cohorts where id = p_cohort;
  perform app.require_open_cohort(p_cohort);
  if coalesce(p_enrolled_on, app.today()) > app.today() then
    perform app.fail('date_in_future');
  end if;

  if v_participant is null then
    if app.reference_owner(c.organisation_id, p_person ->> 'registration_ref') is not null then
      perform app.fail('reference_in_use');
    end if;
    insert into public.participants (organisation_id, district, age_band, business_sector, business_stage, preferred_language, created_by)
    values (c.organisation_id, nullif(p_person ->> 'district', ''), nullif(p_person ->> 'age_band', ''),
            nullif(p_person ->> 'business_sector', ''), nullif(p_person ->> 'business_stage', ''),
            nullif(p_person ->> 'preferred_language', '')::public.language_code, app.actor_id())
    returning id into v_participant;
    insert into public.participant_identities (participant_id, organisation_id, full_name, registration_ref)
    values (v_participant, c.organisation_id, btrim(p_person ->> 'full_name'), nullif(btrim(p_person ->> 'registration_ref'), ''));
    if nullif(p_person ->> 'phone', '') is not null then
      insert into public.participant_contacts (participant_id, organisation_id, phone)
      values (v_participant, c.organisation_id, p_person ->> 'phone');
    end if;
  else
    if not exists (select 1 from public.participants p where p.id = v_participant and p.organisation_id = c.organisation_id and p.anonymised_at is null) then
      perform app.fail('participant_not_found');
    end if;
    if exists (select 1 from public.enrolments e where e.participant_id = v_participant and e.programme_id = c.programme_id and e.status = 'active') then
      perform app.fail('already_enrolled');
    end if;
  end if;

  insert into public.enrolments (organisation_id, programme_id, cohort_id, participant_id, enrolled_on, created_by)
  values (c.organisation_id, c.programme_id, c.id, v_participant, coalesce(p_enrolled_on, app.today()), app.actor_id())
  returning id into v_enrolment;

  for v_purpose, v_status in select key, value from jsonb_each_text(coalesce(p_consents, '{}'::jsonb)) loop
    if v_status in ('granted', 'declined') then
      select r.status, r.recorded_on into v_current, v_current_on from public.consent_records r
       where r.participant_id = v_participant and r.purpose = v_purpose::public.consent_purpose order by r.seq desc limit 1;
      -- An older form or list never replaces a newer answer, and never undoes a withdrawal made on the same day.
      if not found or (v_current::text <> v_status and v_given_on >= v_current_on
          and not (v_current = 'withdrawn' and v_given_on = v_current_on)) then
        perform app.write_consent(c.organisation_id, v_participant, v_purpose::public.consent_purpose,
                                  v_status::public.consent_status, v_given_on, p_consent_method, null);
      end if;
    end if;
  end loop;

  return query select v_participant, v_enrolment;
end
$$;

create function public.enrol_participant(
  p_cohort uuid,
  p_participant uuid default null,
  p_full_name text default null, p_phone text default null, p_registration_ref text default null,
  p_district text default null, p_age_band text default null, p_business_sector text default null,
  p_business_stage text default null, p_preferred_language public.language_code default null,
  p_consents jsonb default '{}'::jsonb, p_consent_date date default null, p_consent_method text default 'written',
  p_enrolled_on date default null
) returns table (participant_id uuid, enrolment_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_programme uuid;
  v_org       uuid;
begin
  select c.programme_id, c.organisation_id into v_programme, v_org from public.cohorts c where c.id = p_cohort;
  perform app.require_managed_programme(v_programme);
  -- An existing record can be used by someone who already manages it, or when a
  -- phone number or reference proves the match. A shared name is not proof.
  if p_participant is not null
     and not coalesce(p_participant in (select app.managed_participant_ids()), false)
     and not exists (
       select 1 from public.find_participant_matches(v_org, p_full_name, p_phone, p_registration_ref) m
       where m.participant_id = p_participant and m.match_kind <> 'name') then
    perform app.fail('participant_not_found');
  end if;
  return query select * from app.enrol(
    p_cohort, p_participant,
    jsonb_build_object('full_name', p_full_name, 'phone', p_phone, 'registration_ref', p_registration_ref, 'district', p_district,
      'age_band', p_age_band, 'business_sector', p_business_sector, 'business_stage', p_business_stage, 'preferred_language', p_preferred_language),
    p_consents, p_consent_date, p_consent_method, p_enrolled_on);
end
$$;

-- Possible existing records for a person being enrolled. The result says why
-- each one matched, so a person decides. A shared name is never enough to merge.
create function public.find_participant_matches(p_org uuid, p_full_name text, p_phone text default null, p_registration_ref text default null)
returns table (participant_id uuid, code text, full_name text, district text, match_kind text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not coalesce(p_org in (select app.org_ids_for('org_admin', 'programme_manager')), false) then
    perform app.deny();
  end if;
  return query
  select p.id, p.code, i.full_name, p.district,
    case
      when nullif(btrim(p_registration_ref), '') is not null and lower(i.registration_ref) = lower(btrim(p_registration_ref)) then 'reference'
      when c.phone = p_phone and i.name_key = app.name_key(p_full_name) then 'phone_and_name'
      when c.phone = p_phone then 'phone'
      else 'name'
    end
  from public.participants p
  join public.participant_identities i on i.participant_id = p.id
  left join public.participant_contacts c on c.participant_id = p.id
  where p.organisation_id = p_org
    and p.anonymised_at is null
    and (i.name_key = app.name_key(p_full_name)
      or c.phone = p_phone
      or (nullif(btrim(p_registration_ref), '') is not null and lower(i.registration_ref) = lower(btrim(p_registration_ref))))
  order by 5, p.code
  limit 10;
end
$$;

create function public.transfer_enrolment(p_enrolment uuid, p_to_cohort uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.enrolments;
  c public.cohorts;
begin
  select * into e from public.enrolments where id = p_enrolment for update;
  perform app.require_managed_programme(e.programme_id);
  select * into c from public.cohorts where id = p_to_cohort;
  if c.id is null or c.programme_id <> e.programme_id then
    perform app.fail('cohort_not_in_programme');
  end if;
  if c.id = e.cohort_id then perform app.fail('already_in_cohort'); end if;
  if e.status <> 'active' then perform app.fail('enrolment_not_active'); end if;
  perform app.require_open_cohort(e.cohort_id);
  perform app.require_open_cohort(p_to_cohort);
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then perform app.fail('reason_required'); end if;
  perform set_config('app.reason', btrim(p_reason), true);
  insert into public.enrolment_transfers (organisation_id, programme_id, enrolment_id, from_cohort_id, to_cohort_id, reason, transferred_by)
  values (e.organisation_id, e.programme_id, e.id, e.cohort_id, c.id, btrim(p_reason), app.actor_id());
  update public.enrolments set cohort_id = c.id where id = e.id;
end
$$;

create function public.set_enrolment_status(p_enrolment uuid, p_status public.enrolment_status, p_on date default null, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.enrolments;
begin
  select * into e from public.enrolments where id = p_enrolment for update;
  perform app.require_managed_programme(e.programme_id);
  perform app.require_open_cohort(e.cohort_id);
  if e.status = p_status then return; end if;
  if p_status in ('withdrawn', 'void') and nullif(btrim(p_reason), '') is null then
    perform app.fail('reason_required');
  end if;
  if coalesce(p_on, app.today()) > app.today() then perform app.fail('date_in_future'); end if;
  if p_status = 'active' and exists (
    select 1 from public.enrolments x where x.programme_id = e.programme_id and x.participant_id = e.participant_id and x.status = 'active' and x.id <> e.id
  ) then
    perform app.fail('already_enrolled');
  end if;
  perform set_config('app.reason', coalesce(btrim(p_reason), ''), true);
  update public.enrolments
     set status = p_status,
         ended_on = case when p_status = 'active' then null else coalesce(p_on, app.today()) end,
         end_reason = case when p_status = 'active' then null else nullif(btrim(p_reason), '') end
   where id = e.id;
end
$$;

-- ---------------------------------------------------------------------------
-- CSV import: stage, decide, confirm
-- ---------------------------------------------------------------------------

create function app.is_enrolled(p_participant uuid, p_programme uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments e where e.participant_id = p_participant and e.programme_id = p_programme and e.status = 'active')
$$;

-- Compares each row with the people on record and with the earlier rows of the
-- same file. Runs when the file is uploaded and again when it is confirmed,
-- because people may have been added in between. The second time only rows whose
-- result is different are changed. Returns how many rows that were.
create function app.judge_import(p_batch uuid, p_again boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b          public.import_batches;
  v_changed  integer;
begin
  select * into b from public.import_batches where id = p_batch;

  with valid as (
    select r.id, r.row_number, r.fingerprint,
           nullif(r.data ->> 'phone', '') as phone,
           lower(nullif(btrim(r.data ->> 'registration_ref'), '')) as ref,
           app.name_key(r.data ->> 'full_name') as name_key
    from public.import_rows r
    where r.batch_id = b.id and r.errors = '[]'::jsonb
  ), checked as (
    select v.*,
           -- First row of the file with the same details. It is the row itself when nothing came before it.
           least(
             min(v.row_number) over (partition by v.fingerprint),
             case when v.ref is not null then min(v.row_number) over (partition by v.ref) end,
             case when v.phone is not null then min(v.row_number) over (partition by v.phone, v.name_key) end
           ) as repeats,
           least(
             min(v.row_number) over (partition by v.name_key),
             case when v.phone is not null then min(v.row_number) over (partition by v.phone) end
           ) as resembles,
           exists (
             select 1 from public.import_rows x
             where x.programme_id = b.programme_id and x.fingerprint = v.fingerprint and x.outcome in ('created', 'linked')
           ) as imported
    from valid v
  ), matched as (
    -- When several people share a name or phone, the newest record is shown.
    select k.*,
           coalesce(
             app.reference_owner(b.organisation_id, k.ref),
             (select p.id from public.participant_contacts pc
                join public.participant_identities i on i.participant_id = pc.participant_id
                join public.participants p on p.id = pc.participant_id
               where pc.organisation_id = b.organisation_id and pc.phone = k.phone and i.name_key = k.name_key
               order by p.created_at desc, p.id limit 1)
           ) as same_person,
           (select p.id from public.participant_contacts pc join public.participants p on p.id = pc.participant_id
             where pc.organisation_id = b.organisation_id and pc.phone = k.phone order by p.created_at desc, p.id limit 1) as same_phone,
           (select p.id from public.participant_identities i join public.participants p on p.id = i.participant_id
             where i.organisation_id = b.organisation_id and i.name_key = k.name_key order by p.created_at desc, p.id limit 1) as same_name
    from checked k
  ), judged as (
    select m.id,
           case
             when m.imported then 'already_imported'
             when m.repeats < m.row_number then 'repeated_in_file'
             when m.same_person is not null and app.is_enrolled(m.same_person, b.programme_id) then 'already_enrolled'
             when m.same_person is not null then 'same_person'
             when m.same_phone is not null then 'same_phone'
             when m.same_name is not null then 'same_name'
             when m.resembles < m.row_number then 'similar_in_file'
           end as kind,
           case when not m.imported and m.repeats = m.row_number then coalesce(m.same_person, m.same_phone, m.same_name) end as match,
           case when m.repeats < m.row_number then m.repeats when m.resembles < m.row_number then m.resembles end as earlier_row
    from matched m
  )
  update public.import_rows t
     set duplicate_kind = j.kind,
         matched_participant_id = j.match,
         matched_row = j.earlier_row,
         decision = case
           when j.kind is null then 'create'
           when j.kind in ('already_imported', 'already_enrolled', 'repeated_in_file') then 'skip'
           when j.kind = 'same_person' then 'link'
         end  -- the same phone or the same name alone waits for a person to decide
    from judged j
   where t.id = j.id
     and (not p_again
       or (t.decision in ('create', 'link') and (t.duplicate_kind, t.matched_participant_id) is distinct from (j.kind, j.match)));
  get diagnostics v_changed = row_count;
  return v_changed;
end
$$;

create function public.stage_import(p_cohort uuid, p_file_name text, p_file_hash text, p_mapping jsonb, p_rows jsonb) returns uuid
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare
  c        public.cohorts;
  v_batch  uuid;
begin
  select * into c from public.cohorts where id = p_cohort;
  perform app.require_managed_programme(c.programme_id);
  perform app.require_open_cohort(p_cohort);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then perform app.fail('import_empty'); end if;
  if jsonb_array_length(p_rows) > 2000 then perform app.fail('import_too_large'); end if;

  -- Uploaded personal data is not kept in unfinished previews.
  delete from public.import_batches
   where programme_id = c.programme_id and status = 'preview'
     and (created_at < now() - interval '7 days' or (created_by = app.actor_id() and file_hash = p_file_hash));

  insert into public.import_batches (organisation_id, programme_id, cohort_id, file_name, file_hash, mapping, created_by)
  values (c.organisation_id, c.programme_id, c.id, p_file_name, p_file_hash, p_mapping, app.actor_id())
  returning id into v_batch;

  insert into public.import_rows (organisation_id, batch_id, programme_id, row_number, fingerprint, data, errors)
  select c.organisation_id, v_batch, c.programme_id, (x ->> 'row_number')::integer, x ->> 'fingerprint', x -> 'data', coalesce(x -> 'errors', '[]'::jsonb)
  from jsonb_array_elements(p_rows) x;

  perform app.judge_import(v_batch, false);
  update public.import_batches set error_count = (select count(*) from public.import_rows where batch_id = v_batch and errors <> '[]'::jsonb) where id = v_batch;
  return v_batch;
end
$$;

-- Who each row of a preview was compared with: the same few details the enrolment form shows.
create function public.import_matches(p_batch uuid) returns table (row_id uuid, participant_id uuid, code text, full_name text, district text, is_enrolled boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, p.id, p.code, i.full_name, p.district, app.is_enrolled(p.id, b.programme_id)
  from public.import_batches b
  join public.import_rows r on r.batch_id = b.id
  join public.participants p on p.id = r.matched_participant_id
  join public.participant_identities i on i.participant_id = p.id
  where b.id = p_batch and b.status = 'preview' and b.programme_id in (select app.managed_programme_ids())
  order by r.row_number
$$;

create function public.decide_import_row(p_row uuid, p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r        public.import_rows;
  v_status text;
begin
  select * into r from public.import_rows where id = p_row;
  perform app.require_managed_programme(r.programme_id);
  select status into v_status from public.import_batches where id = r.batch_id;
  if v_status <> 'preview' then perform app.fail('import_already_confirmed'); end if;
  if r.errors <> '[]'::jsonb or r.duplicate_kind in ('already_imported', 'already_enrolled', 'repeated_in_file') then
    perform app.fail('import_row_fixed');
  end if;
  if p_decision = 'link' and coalesce(r.duplicate_kind, '') not in ('same_person', 'same_phone') then
    perform app.fail('never_merge_on_name');
  end if;
  if p_decision = 'link' and app.is_enrolled(r.matched_participant_id, r.programme_id) then
    perform app.fail('already_enrolled');
  end if;
  if p_decision = 'create' and app.reference_owner(r.organisation_id, r.data ->> 'registration_ref') is not null then
    perform app.fail('reference_in_use');
  end if;
  update public.import_rows set decision = p_decision where id = p_row;
end
$$;

-- Imports nothing while "changed" is above zero: those rows need another look first.
create function public.commit_import(p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare
  b          public.import_batches;
  r          public.import_rows;
  v_enrol    uuid;
  v_created  integer := 0;
  v_linked   integer := 0;
  v_skipped  integer := 0;
  v_errors   integer := 0;
  v_changed  integer;
begin
  select * into b from public.import_batches where id = p_batch for update;
  perform app.require_managed_programme(b.programme_id);
  if b.status <> 'preview' then perform app.fail('import_already_confirmed'); end if;

  -- One import at a time in an organisation, so two lists cannot add the same person.
  perform pg_advisory_xact_lock(hashtextextended('import ' || b.organisation_id, 0));
  v_changed := app.judge_import(b.id, true);
  if v_changed > 0 then
    return jsonb_build_object('created', 0, 'linked', 0, 'skipped', 0, 'errors', 0, 'changed', v_changed);
  end if;
  if exists (select 1 from public.import_rows where batch_id = b.id and errors = '[]'::jsonb and decision is null) then
    perform app.fail('import_needs_decisions');
  end if;

  for r in select * from public.import_rows where batch_id = b.id order by row_number loop
    if r.errors <> '[]'::jsonb then
      v_errors := v_errors + 1;
      update public.import_rows set outcome = 'error' where id = r.id;
    -- Two rows of one file can point to the same person. The second one has nothing left to do.
    elsif r.decision = 'skip' or (r.decision = 'link' and app.is_enrolled(r.matched_participant_id, b.programme_id)) then
      v_skipped := v_skipped + 1;
      update public.import_rows set outcome = 'skipped' where id = r.id;
    else
      if r.decision = 'link' and coalesce(r.duplicate_kind, '') not in ('same_person', 'same_phone') then
        perform app.fail('never_merge_on_name');
      end if;
      select x.enrolment_id into v_enrol from app.enrol(
        b.cohort_id,
        case when r.decision = 'link' then r.matched_participant_id end,
        r.data, r.data -> 'consents', nullif(r.data ->> 'consent_date', '')::date, 'written', app.today()) x;
      update public.import_rows
         set outcome = case when r.decision = 'link' then 'linked' else 'created' end, result_enrolment_id = v_enrol
       where id = r.id;
      if r.decision = 'link' then v_linked := v_linked + 1; else v_created := v_created + 1; end if;
    end if;
  end loop;

  update public.import_rows set data = null where batch_id = b.id;
  update public.import_batches
     set status = 'committed', committed_at = now(), created_count = v_created, linked_count = v_linked,
         skipped_count = v_skipped, error_count = v_errors
   where id = b.id;
  return jsonb_build_object('created', v_created, 'linked', v_linked, 'skipped', v_skipped, 'errors', v_errors, 'changed', 0);
end
$$;

create function public.discard_import(p_batch uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.import_batches;
begin
  select * into b from public.import_batches where id = p_batch for update;
  perform app.require_managed_programme(b.programme_id);
  if b.status <> 'preview' then perform app.fail('import_already_confirmed'); end if;
  delete from public.import_rows where batch_id = b.id;
  update public.import_batches set status = 'discarded' where id = b.id;
end
$$;

-- ---------------------------------------------------------------------------
-- Sessions, attendance, coaching
-- ---------------------------------------------------------------------------

create function public.create_session(
  p_cohort uuid, p_kind public.session_kind, p_title text, p_session_date date,
  p_format public.session_format default 'group', p_objectives text default null,
  p_facilitator uuid default null, p_facilitator_name text default null,
  p_starts_at time default null, p_ends_at time default null,
  p_mode public.delivery_mode default 'in_person', p_venue text default null, p_online_link text default null,
  p_enrolments uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c          public.cohorts;
  v_session  uuid;
begin
  select * into c from public.cohorts where id = p_cohort;
  -- Coaches plan coaching. Training sessions belong to the programme manager.
  if p_kind = 'coaching' then
    perform app.require_visible_cohort(p_cohort);
  else
    perform app.require_managed_programme(c.programme_id);
  end if;
  perform app.require_open_cohort(p_cohort);

  insert into public.sessions (organisation_id, programme_id, cohort_id, kind, format, title, objectives, facilitator_id, facilitator_name,
    session_date, starts_at, ends_at, mode, venue, online_link, created_by)
  values (c.organisation_id, c.programme_id, c.id, p_kind, p_format, btrim(p_title), nullif(btrim(p_objectives), ''), p_facilitator, nullif(btrim(p_facilitator_name), ''),
    p_session_date, p_starts_at, p_ends_at, p_mode, nullif(btrim(p_venue), ''), nullif(btrim(p_online_link), ''), app.actor_id())
  returning id into v_session;

  if p_format = 'individual' then
    if coalesce(array_length(p_enrolments, 1), 0) = 0 then perform app.fail('choose_participant'); end if;
    if exists (select 1 from unnest(p_enrolments) x left join public.enrolments e on e.id = x and e.cohort_id = c.id and e.status in ('active', 'completed') where e.id is null) then
      perform app.fail('participant_not_in_cohort');
    end if;
    insert into public.attendance (organisation_id, programme_id, session_id, enrolment_id)
    select c.organisation_id, c.programme_id, v_session, x from unnest(p_enrolments) x
    on conflict do nothing;
  end if;
  return v_session;
end
$$;

-- p_marks: [{"enrolment_id": "...", "status": "present"}, ...]
create function public.mark_attendance(p_session uuid, p_marks jsonb, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s            public.sessions;
  m            record;
  v_old        public.attendance_status;
  v_changed    integer := 0;
  v_corrected  integer := 0;
begin
  select * into s from public.sessions where id = p_session for update;
  perform app.require_visible_cohort(s.cohort_id);
  perform app.require_open_cohort(s.cohort_id);
  if s.status = 'cancelled' then perform app.fail('session_cancelled'); end if;
  if s.session_date > app.today() then perform app.fail('session_in_future'); end if;

  for m in select (x ->> 'enrolment_id')::uuid as enrolment_id, (x ->> 'status')::public.attendance_status as status
           from jsonb_array_elements(p_marks) x loop
    select status into v_old from public.attendance where session_id = s.id and enrolment_id = m.enrolment_id for update;
    if not found then perform app.fail('participant_not_in_session'); end if;
    continue when v_old = m.status;
    if v_old <> 'unmarked' then
      if nullif(btrim(p_reason), '') is null then perform app.fail('correction_needs_reason'); end if;
      v_corrected := v_corrected + 1;
      perform set_config('app.reason', btrim(p_reason), true);
    else
      perform set_config('app.reason', '', true);
    end if;
    update public.attendance set status = m.status, marked_by = app.actor_id(), marked_at = now()
     where session_id = s.id and enrolment_id = m.enrolment_id;
    v_changed := v_changed + 1;
  end loop;
  perform set_config('app.reason', '', true);

  if s.status = 'scheduled' and exists (select 1 from public.attendance where session_id = s.id and status = 'present') then
    update public.sessions set status = 'delivered' where id = s.id;
  end if;
  return jsonb_build_object('changed', v_changed, 'corrected', v_corrected);
end
$$;

create function public.save_coaching_summary(p_session uuid, p_summary text, p_submit boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions;
begin
  select * into s from public.sessions where id = p_session for update;
  perform app.require_visible_cohort(s.cohort_id);
  perform app.require_open_cohort(s.cohort_id);
  if s.kind <> 'coaching' then perform app.fail('not_a_coaching_session'); end if;
  if p_submit and nullif(btrim(p_summary), '') is null then perform app.fail('summary_required'); end if;
  if p_submit and s.session_date > app.today() then perform app.fail('session_in_future'); end if;
  update public.sessions
     set shared_summary = nullif(btrim(p_summary), ''),
         report_submitted_at = case when p_submit then now() when nullif(btrim(p_summary), '') is null then null else report_submitted_at end,
         report_submitted_by = case when p_submit then app.actor_id() when nullif(btrim(p_summary), '') is null then null else report_submitted_by end,
         status = case when p_submit and status = 'scheduled' then 'delivered' else status end
   where id = s.id;
end
$$;

create function app.can_follow_up(p_org uuid, p_programme uuid, p_cohort uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organisation_id = p_org and m.user_id = p_user and m.status = 'active' and (
      m.role = 'org_admin'
      or (m.role = 'programme_manager' and exists (select 1 from public.programme_managers x where x.programme_id = p_programme and x.user_id = p_user))
      or (m.role = 'coach' and exists (select 1 from public.cohort_coaches x where x.cohort_id = p_cohort and x.user_id = p_user))))
$$;

create function public.create_follow_up(
  p_enrolment uuid, p_challenge text, p_action text, p_due_on date,
  p_responsible public.responsible_party default 'participant', p_assigned_to uuid default null, p_session uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e       public.enrolments;
  v_user  uuid := coalesce(p_assigned_to, app.actor_id());
  v_id    uuid;
begin
  perform app.require_visible_enrolment(p_enrolment);
  select * into e from public.enrolments where id = p_enrolment;
  perform app.require_open_cohort(e.cohort_id);
  if e.status = 'void' then perform app.fail('enrolment_not_active'); end if;
  if p_session is not null and not exists (select 1 from public.attendance a where a.session_id = p_session and a.enrolment_id = e.id) then
    perform app.fail('participant_not_in_session');
  end if;
  if not app.can_follow_up(e.organisation_id, e.programme_id, e.cohort_id, v_user) then perform app.fail('assignee_has_no_access'); end if;
  insert into public.follow_ups (organisation_id, programme_id, enrolment_id, session_id, challenge, action_agreed, responsible, assigned_to, due_on, created_by)
  values (e.organisation_id, e.programme_id, e.id, p_session, btrim(p_challenge), btrim(p_action), p_responsible, v_user, p_due_on, app.actor_id())
  returning id into v_id;
  return v_id;
end
$$;

-- Hands an open action to somebody else, for example when a coach leaves.
create function public.reassign_follow_up(p_follow_up uuid, p_assigned_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f public.follow_ups;
  e public.enrolments;
begin
  select * into f from public.follow_ups where id = p_follow_up for update;
  perform app.require_managed_programme(f.programme_id);
  select * into e from public.enrolments where id = f.enrolment_id;
  perform app.require_open_cohort(e.cohort_id);
  if f.status in ('completed', 'cancelled') then perform app.fail('follow_up_closed'); end if;
  if not app.can_follow_up(f.organisation_id, f.programme_id, e.cohort_id, p_assigned_to) then perform app.fail('assignee_has_no_access'); end if;
  update public.follow_ups set assigned_to = p_assigned_to where id = f.id;
end
$$;

-- Records progress or completion, and can open the next action in the same
-- step. The challenge, participant and coach carry over from this action. If
-- that coach has left, the next action goes to the manager recording this one.
create function public.update_follow_up(
  p_follow_up uuid, p_status public.follow_up_status,
  p_progress text default null, p_result text default null, p_evidence_ref text default null, p_due_on date default null,
  p_next_action text default null, p_next_due_on date default null, p_next_responsible public.responsible_party default null, p_next_challenge text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  f       public.follow_ups;
  e       public.enrolments;
  v_next  uuid;
begin
  select * into f from public.follow_ups where id = p_follow_up for update;
  if f.id is null then perform app.deny(); end if;
  perform app.require_visible_enrolment(f.enrolment_id);
  if f.assigned_to is distinct from app.actor_id() and f.programme_id not in (select app.managed_programme_ids()) then
    perform app.deny();
  end if;
  select * into e from public.enrolments where id = f.enrolment_id;
  perform app.require_open_cohort(e.cohort_id);
  if f.status in ('completed', 'cancelled') then perform app.fail('follow_up_closed'); end if;
  if p_status = 'completed' and nullif(btrim(p_result), '') is null then perform app.fail('result_required'); end if;

  update public.follow_ups
     set status = p_status,
         progress = coalesce(nullif(btrim(p_progress), ''), progress),
         result = coalesce(nullif(btrim(p_result), ''), result),
         evidence_ref = coalesce(nullif(btrim(p_evidence_ref), ''), evidence_ref),
         due_on = coalesce(p_due_on, due_on),
         completed_at = case when p_status = 'completed' then now() end,
         completed_by = case when p_status = 'completed' then app.actor_id() end
   where id = f.id;

  if nullif(btrim(p_next_action), '') is not null then
    if p_next_due_on is null then perform app.fail('due_date_required'); end if;
    insert into public.follow_ups (organisation_id, programme_id, enrolment_id, session_id, previous_id, challenge, action_agreed, responsible, assigned_to, due_on, created_by)
    values (f.organisation_id, f.programme_id, f.enrolment_id, f.session_id, f.id, coalesce(nullif(btrim(p_next_challenge), ''), f.challenge),
            btrim(p_next_action), coalesce(p_next_responsible, f.responsible),
            case when app.can_follow_up(f.organisation_id, f.programme_id, e.cohort_id, f.assigned_to) then f.assigned_to else app.actor_id() end,
            p_next_due_on, app.actor_id())
    returning id into v_next;
  end if;
  return v_next;
end
$$;

-- ---------------------------------------------------------------------------
-- Assessments and outcomes
-- ---------------------------------------------------------------------------

-- p_items: [{"item_id": "...", "state": "recorded", "value": 1}, ...]
create function public.save_assessment(
  p_enrolment uuid, p_wave uuid, p_version uuid, p_assessed_on date,
  p_state public.value_state default 'recorded', p_score numeric default null, p_items jsonb default '[]'::jsonb,
  p_finalise boolean default true, p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e          public.enrolments;
  v          public.instrument_versions;
  w          public.programme_waves;
  v_current  public.assessments;
  v_draft    uuid;
  v_id       uuid;
  v_total    numeric := p_score;
  v_missing  integer;
begin
  perform app.require_visible_enrolment(p_enrolment);
  select * into e from public.enrolments where id = p_enrolment for update;
  perform app.require_open_cohort(e.cohort_id);
  if e.status = 'void' then perform app.fail('enrolment_not_active'); end if;
  if p_assessed_on > app.today() then perform app.fail('date_in_future'); end if;
  select * into w from public.programme_waves where id = p_wave and programme_id = e.programme_id;
  if w.id is null then perform app.fail('wave_not_in_programme'); end if;
  select * into v from public.instrument_versions where id = p_version and organisation_id = e.organisation_id;
  if v.id is null then perform app.fail('instrument_not_found'); end if;
  if v.status = 'draft' then perform app.fail('instrument_not_published'); end if;

  if p_state = 'recorded' and v.scoring = 'sum_of_items' then
    if exists (
      select 1 from jsonb_array_elements(p_items) x join public.instrument_items i on i.id = (x ->> 'item_id')::uuid
      where i.instrument_version_id = v.id and nullif(x ->> 'value', '') is not null
        and ((x ->> 'value')::numeric < i.value_min or (x ->> 'value')::numeric > i.value_max)
    ) then
      perform app.fail('item_out_of_range');
    end if;
    select count(*) filter (where i.is_required and x.value is null), sum(x.value) filter (where i.is_required)
      into v_missing, v_total
    from public.instrument_items i
    left join (select (j ->> 'item_id')::uuid as item_id, nullif(j ->> 'value', '')::numeric as value from jsonb_array_elements(p_items) j) x on x.item_id = i.id
    where i.instrument_version_id = v.id;
    if v_missing > 0 then
      if p_finalise then perform app.fail('required_items_missing'); end if;
      v_total := null;
    end if;
  end if;
  if p_state <> 'recorded' then v_total := null; end if;
  if p_finalise and p_state = 'recorded' and v_total is null then perform app.fail('score_required'); end if;

  select * into v_current from public.assessments
   where enrolment_id = e.id and instrument_version_id = v.id and wave_id = w.id and status = 'finalised';

  select id into v_draft from public.assessments
   where enrolment_id = e.id and instrument_version_id = v.id and wave_id = w.id and status = 'draft';
  if v_draft is not null then
    delete from public.assessments where id = v_draft;
  end if;

  if v_current.id is not null then
    if not p_finalise then perform app.fail('assessment_is_final'); end if;
    if nullif(btrim(p_reason), '') is null then perform app.fail('correction_needs_reason'); end if;
    perform set_config('app.reason', btrim(p_reason), true);
    update public.assessments set status = 'superseded' where id = v_current.id;
  end if;

  insert into public.assessments (organisation_id, programme_id, enrolment_id, wave_id, instrument_version_id, status, state, assessed_on, total_score,
    revision, supersedes_id, correction_reason, recorded_by, finalised_at)
  values (e.organisation_id, e.programme_id, e.id, w.id, v.id, case when p_finalise then 'finalised' else 'draft' end::public.assessment_status, p_state, p_assessed_on, v_total,
    coalesce(v_current.revision, 0) + 1, v_current.id, case when v_current.id is not null then btrim(p_reason) end, app.actor_id(), case when p_finalise then now() end)
  returning id into v_id;

  if v.scoring = 'sum_of_items' and p_state = 'recorded' then
    insert into public.assessment_items (assessment_id, organisation_id, instrument_version_id, item_id, state, value)
    select v_id, e.organisation_id, v.id, i.id,
      case when x.value is not null then 'recorded' when x.state = 'declined' then 'declined' else 'missing' end::public.value_state, x.value
    from public.instrument_items i
    left join (select (j ->> 'item_id')::uuid as item_id, j ->> 'state' as state, nullif(j ->> 'value', '')::numeric as value from jsonb_array_elements(p_items) j) x on x.item_id = i.id
    where i.instrument_version_id = v.id;
  end if;
  perform set_config('app.reason', '', true);
  return v_id;
end
$$;

-- p_values: [{"indicator_id", "state", "value", "codes", "reference_month", "source", "evidence_note"}, ...]
create function public.save_outcomes(p_enrolment uuid, p_wave uuid, p_values jsonb, p_reason text default null) returns integer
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

    select * into v_current from public.outcome_records
     where enrolment_id = e.id and wave_id = p_wave and indicator_id = i.id and is_current;
    if v_current.id is not null then
      continue when (v_current.state, v_current.value, v_current.codes, v_current.reference_month, v_current.source, v_current.evidence_note)
        is not distinct from (v_state, v_value, v_codes, v_month, v_source, v_note);
      if nullif(btrim(p_reason), '') is null then perform app.fail('correction_needs_reason'); end if;
      perform set_config('app.reason', btrim(p_reason), true);
      update public.outcome_records set is_current = false where id = v_current.id;
    end if;

    insert into public.outcome_records (organisation_id, programme_id, enrolment_id, wave_id, indicator_id, state, value, codes, unit, reference_month,
      source, evidence_note, revision, supersedes_id, correction_reason, recorded_by)
    values (e.organisation_id, e.programme_id, e.id, p_wave, i.id, v_state, v_value, v_codes, i.unit, v_month, v_source, v_note,
      coalesce(v_current.revision, 0) + 1, v_current.id, case when v_current.id is not null then btrim(p_reason) end, app.actor_id());
    v_saved := v_saved + 1;
  end loop;
  perform set_config('app.reason', '', true);
  return v_saved;
end
$$;

-- ---------------------------------------------------------------------------
-- Report workflow: draft, review, approval, restricted sharing
-- ---------------------------------------------------------------------------

create function public.submit_report(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report for update;
  perform app.require_managed_programme(r.programme_id);
  if r.status <> 'draft' then perform app.fail('report_wrong_step'); end if;
  update public.reports set status = 'in_review', submitted_by = app.actor_id(), submitted_at = now(), returned_note = null where id = r.id;
end
$$;

create function public.return_report(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report for update;
  perform app.require_org_admin(r.organisation_id);
  if r.status <> 'in_review' then perform app.fail('report_wrong_step'); end if;
  if nullif(btrim(p_note), '') is null then perform app.fail('reason_required'); end if;
  update public.reports set status = 'draft', returned_note = btrim(p_note) where id = r.id;
end
$$;

-- Called only by the application server, which calculates both copies. The
-- database still confirms that the approver is an administrator here.
create function public.approve_report(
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

create function public.revoke_report(p_report uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report for update;
  perform app.require_org_admin(r.organisation_id);
  if r.status <> 'approved' then perform app.fail('report_wrong_step'); end if;
  if nullif(btrim(p_reason), '') is null then perform app.fail('reason_required'); end if;
  update public.reports
     set status = 'revoked', revoked_by = app.actor_id(), revoked_at = now(), revoke_reason = btrim(p_reason),
         needs_review = false, resolved_by = case when needs_review then app.actor_id() end, resolved_at = case when needs_review then now() end
   where id = r.id;
  update public.report_shares set revoked_at = now() where report_id = r.id and revoked_at is null;
end
$$;

create function public.resolve_report_review(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report for update;
  perform app.require_org_admin(r.organisation_id);
  if not r.needs_review then perform app.fail('report_wrong_step'); end if;
  if nullif(btrim(p_note), '') is null then perform app.fail('reason_required'); end if;
  update public.reports set needs_review = false, resolved_by = app.actor_id(), resolved_at = now(), resolution_note = btrim(p_note) where id = r.id;
end
$$;

create function public.new_report_version(p_report uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r     public.reports;
  v_id  uuid;
begin
  select * into r from public.reports where id = p_report;
  perform app.require_managed_programme(r.programme_id);
  if r.status not in ('approved', 'revoked') then perform app.fail('report_wrong_step'); end if;
  if exists (select 1 from public.reports where family_id = r.family_id and status in ('draft', 'in_review')) then
    perform app.fail('report_draft_exists');
  end if;
  insert into public.reports (organisation_id, programme_id, cohort_id, family_id, version, title, language, instrument_version_id,
    baseline_wave_id, comparison_wave_id, period_from, period_to, next_steps, limitations, created_by)
  select r.organisation_id, r.programme_id, r.cohort_id, r.family_id, (select max(version) + 1 from public.reports where family_id = r.family_id),
    r.title, r.language, r.instrument_version_id, r.baseline_wave_id, r.comparison_wave_id, r.period_from, r.period_to, r.next_steps, r.limitations, app.actor_id()
  returning id into v_id;
  return v_id;
end
$$;

create function public.share_report(p_report uuid, p_viewer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report for update;
  perform app.require_org_admin(r.organisation_id);
  if r.status <> 'approved' then perform app.fail('report_not_approved'); end if;
  if r.needs_review then perform app.fail('report_needs_review'); end if;
  if not exists (select 1 from public.memberships where organisation_id = r.organisation_id and user_id = p_viewer and role = 'viewer' and status = 'active') then
    perform app.fail('viewer_not_found');
  end if;
  insert into public.report_shares (organisation_id, report_id, viewer_id, shared_by)
  values (r.organisation_id, r.id, p_viewer, app.actor_id())
  on conflict (report_id, viewer_id) where revoked_at is null do nothing;
end
$$;

create function public.stop_sharing(p_share uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.report_shares;
begin
  select * into s from public.report_shares where id = p_share for update;
  perform app.require_org_admin(s.organisation_id);
  update public.report_shares set revoked_at = now() where id = s.id and revoked_at is null;
end
$$;

-- ---------------------------------------------------------------------------
-- Exports
-- ---------------------------------------------------------------------------

-- The server logs an export before it hands over the file. Permission is
-- checked again here, so a person who withdrew a second ago is not exported.
create function public.log_export(
  p_programme uuid, p_purpose public.export_purpose, p_layout text, p_language public.language_code, p_filters jsonb,
  p_formula_version text, p_row_count integer, p_file_hash text, p_enrolments uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid;
  v_id   uuid;
begin
  perform app.require_managed_programme(p_programme);
  select organisation_id into v_org from public.programmes where id = p_programme;
  if exists (
    select 1 from unnest(p_enrolments) x left join public.enrolments e on e.id = x and e.programme_id = p_programme
    where e.id is null
       or not app.has_consent(e.participant_id, 'programme_monitoring')
       or (p_purpose = 'research' and not app.has_consent(e.participant_id, 'research_use'))
  ) then
    perform app.fail('export_permission_changed');
  end if;
  insert into public.export_log (organisation_id, programme_id, purpose, layout, language, filters, formula_version, participant_count, row_count, file_hash, exported_by)
  values (v_org, p_programme, p_purpose, p_layout, p_language, p_filters, p_formula_version, coalesce(array_length(p_enrolments, 1), 0), p_row_count, p_file_hash, app.actor_id())
  returning id into v_id;
  insert into public.export_members (export_id, organisation_id, enrolment_id) select v_id, v_org, x from unnest(p_enrolments) x;
  return v_id;
end
$$;

create function public.resolve_export_review(p_export uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.export_log;
begin
  select * into x from public.export_log where id = p_export for update;
  perform app.require_org_admin(x.organisation_id);
  if not x.needs_review then perform app.fail('report_wrong_step'); end if;
  if nullif(btrim(p_note), '') is null then perform app.fail('reason_required'); end if;
  update public.export_log set needs_review = false, resolved_by = app.actor_id(), resolved_at = now(), resolution_note = btrim(p_note) where id = x.id;
end
$$;
