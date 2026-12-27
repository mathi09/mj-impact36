-- Setting up organisations, inviting people, managing roles, notices,
-- instruments and indicators, and the retention review.

-- ---------------------------------------------------------------------------
-- Defaults
-- ---------------------------------------------------------------------------

-- The code of a follow-up always equals its number of days, so an export can
-- never describe a 45-day measurement as a 30-day one.
create function app.default_waves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.programme_waves (organisation_id, programme_id, code, kind, day_offset, label_en, label_ms, position) values
    (new.organisation_id, new.id, 'baseline', 'baseline', 0, 'Before training', 'Sebelum latihan', 0),
    (new.organisation_id, new.id, 'post', 'post', 0, 'After training', 'Selepas latihan', 1),
    (new.organisation_id, new.id, 'fu30', 'follow_up', 30, '30-day follow-up', 'Susulan 30 hari', 31),
    (new.organisation_id, new.id, 'fu90', 'follow_up', 90, '90-day follow-up', 'Susulan 90 hari', 91),
    (new.organisation_id, new.id, 'fu180', 'follow_up', 180, '180-day follow-up', 'Susulan 180 hari', 181);
  return null;
end
$$;
create trigger programmes_waves after insert on public.programmes for each row execute function app.default_waves();

create function app.set_up_organisation(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_instrument uuid;
begin
  insert into public.consent_notices (organisation_id, purpose, version, body_en, body_ms, published_by) values
    (p_org, 'programme_monitoring', 1,
      'We record your attendance, training scores and business progress so that we can run this programme and see whether it helps participants. Only staff assigned to the programme can see these records. You can say no and still join the training.',
      'Kami merekodkan kehadiran, markah latihan dan perkembangan perniagaan anda supaya kami dapat mengendalikan program ini dan melihat sama ada ia membantu peserta. Hanya kakitangan yang ditugaskan untuk program ini boleh melihat rekod tersebut. Anda boleh menolak dan masih boleh mengikuti latihan.', app.actor_id()),
    (p_org, 'future_contact', 1,
      'We may phone or message you after a session to follow up on actions you agreed, or to tell you about later activities. You can ask us to stop at any time.',
      'Kami mungkin menelefon atau menghantar mesej kepada anda selepas sesi untuk membuat susulan tentang tindakan yang dipersetujui, atau untuk memaklumkan aktiviti akan datang. Anda boleh meminta kami berhenti pada bila-bila masa.', app.actor_id()),
    (p_org, 'research_use', 1,
      'Your answers may be used for research after your name and contact details are removed. A code replaces your name. You can withdraw, and your answers will be left out of any new research file.',
      'Jawapan anda mungkin digunakan untuk penyelidikan selepas nama dan butiran hubungan anda dikeluarkan. Satu kod menggantikan nama anda. Anda boleh menarik diri, dan jawapan anda tidak akan dimasukkan dalam mana-mana fail penyelidikan yang baharu.', app.actor_id()),
    (p_org, 'identifiable_stories', 1,
      'We may ask to share your story with your name or the name of your business. We will show you the final text before it is used.',
      'Kami mungkin meminta untuk berkongsi kisah anda bersama nama anda atau nama perniagaan anda. Kami akan menunjukkan teks akhir kepada anda sebelum ia digunakan.', app.actor_id()),
    (p_org, 'photographs', 1,
      'We would like to take photographs or video of you during activities and use them in programme materials. We do this only if you agree. You can change your mind at any time.',
      'Kami ingin mengambil gambar atau video anda semasa aktiviti dan menggunakannya dalam bahan program. Kami hanya berbuat demikian jika anda bersetuju. Anda boleh menukar fikiran pada bila-bila masa.', app.actor_id());

  insert into public.instruments (organisation_id, code, name_en, name_ms)
  values (p_org, 'KNOWLEDGE', 'Knowledge score', 'Skor pengetahuan') returning id into v_instrument;
  insert into public.instrument_versions (organisation_id, instrument_id, version, status, scoring, direction, score_min, score_max, unit_en, unit_ms, published_at)
  values (p_org, v_instrument, 1, 'published', 'direct', 'higher_is_better', 0, 10, 'points', 'mata', now());

  insert into public.outcome_indicators (organisation_id, code, label_en, label_ms, value_type, unit, value_min, value_max, direction, needs_month, position, options) values
    (p_org, 'monthly_sales', 'Monthly sales', 'Jualan bulanan', 'currency', 'MYR_PER_MONTH', 0, null, 'higher_is_better', true, 1, '[]'),
    (p_org, 'monthly_net_profit', 'Monthly net profit', 'Untung bersih bulanan', 'currency', 'MYR_PER_MONTH', null, null, 'higher_is_better', true, 2, '[]'),
    (p_org, 'digital_practices', 'Digital practices adopted', 'Amalan digital yang diguna pakai', 'count', 'PRACTICES', 0, 50, 'higher_is_better', false, 3, '[]'),
    (p_org, 'confidence', 'Confidence in selling online', 'Keyakinan berjualan dalam talian', 'scale', 'SCORE_0_10', 0, 10, 'higher_is_better', false, 4, '[]'),
    (p_org, 'business_challenges', 'Business challenges', 'Cabaran perniagaan', 'codes', 'CHALLENGE_CODES', null, null, 'lower_is_better', false, 5, '[
      {"code": "capital", "en": "Access to capital", "ms": "Akses kepada modal"},
      {"code": "customers", "en": "Finding customers", "ms": "Mencari pelanggan"},
      {"code": "digital_skills", "en": "Digital skills", "ms": "Kemahiran digital"},
      {"code": "internet", "en": "Internet access", "ms": "Capaian internet"},
      {"code": "logistics", "en": "Delivery and logistics", "ms": "Penghantaran dan logistik"},
      {"code": "pricing", "en": "Pricing and costs", "ms": "Harga dan kos"},
      {"code": "time", "en": "Time and caregiving", "ms": "Masa dan penjagaan keluarga"},
      {"code": "none", "en": "No major challenge", "ms": "Tiada cabaran utama"}
    ]');
end
$$;

-- ---------------------------------------------------------------------------
-- Platform administration
-- ---------------------------------------------------------------------------

create function public.create_organisation(
  p_name text, p_slug text, p_language public.language_code default 'en', p_code_prefix text default 'P', p_synthetic boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  if not app.is_platform_admin() then perform app.deny(); end if;
  insert into public.organisations (name, slug, default_language, participant_code_prefix, is_synthetic)
  values (btrim(p_name), p_slug, p_language, p_code_prefix, p_synthetic) returning id into v_org;
  perform app.set_up_organisation(v_org);
  return v_org;
end
$$;

create function public.archive_organisation(p_org uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then perform app.deny(); end if;
  update public.organisations set archived_at = case when p_archived then now() end where id = p_org;
end
$$;

-- ---------------------------------------------------------------------------
-- Invitations and members
-- ---------------------------------------------------------------------------

create function public.create_invitation(p_org uuid, p_email text, p_role public.member_role, p_token_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_email  text := lower(btrim(p_email));
  v_id     uuid;
begin
  -- A platform administrator appoints organisation administrators and no one else.
  if not (coalesce(p_org in (select app.org_ids_for('org_admin')), false) or (app.is_platform_admin() and p_role = 'org_admin')) then
    perform app.deny();
  end if;
  if exists (
    select 1 from public.memberships m join auth.users u on u.id = m.user_id
    where m.organisation_id = p_org and lower(u.email) = v_email
  ) then
    perform app.fail('already_member');
  end if;
  update public.invitations set revoked_at = now()
   where organisation_id = p_org and email = v_email and accepted_at is null and revoked_at is null;
  insert into public.invitations (organisation_id, email, role, token_hash, expires_at, invited_by)
  values (p_org, v_email, p_role, p_token_hash, now() + interval '7 days', app.actor_id())
  returning id into v_id;
  return v_id;
end
$$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
begin
  select * into i from public.invitations where id = p_invitation for update;
  if i.id is null or not (coalesce(i.organisation_id in (select app.org_ids_for('org_admin')), false) or (app.is_platform_admin() and i.role = 'org_admin')) then
    perform app.deny();
  end if;
  update public.invitations set revoked_at = now() where id = i.id and accepted_at is null and revoked_at is null;
end
$$;

-- Called only by the application server, after it has verified the person.
create function public.accept_invitation(p_token_hash text, p_user uuid, p_full_name text, p_language public.language_code) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
begin
  perform set_config('app.actor_id', p_user::text, true);
  select * into i from public.invitations where token_hash = p_token_hash for update;
  if i.id is null or i.accepted_at is not null or i.revoked_at is not null or i.expires_at < now() then
    perform app.fail('invitation_not_valid');
  end if;
  if not exists (select 1 from auth.users where id = p_user and lower(email) = i.email) then
    perform app.fail('invitation_other_person');
  end if;
  insert into public.profiles (user_id, full_name, preferred_language) values (p_user, btrim(p_full_name), p_language)
  on conflict (user_id) do nothing;
  insert into public.memberships (organisation_id, user_id, role) values (i.organisation_id, p_user, i.role);
  update public.invitations set accepted_at = now(), accepted_by = p_user where id = i.id;
  return i.organisation_id;
end
$$;

create function public.set_member(p_org uuid, p_user uuid, p_role public.member_role, p_status public.member_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
begin
  select * into m from public.memberships where organisation_id = p_org and user_id = p_user for update;
  if m.id is null then perform app.deny(); end if;
  if not coalesce(p_org in (select app.org_ids_for('org_admin')), false)
     and not (app.is_platform_admin() and m.role = 'org_admin' and p_role = 'org_admin') then
    perform app.deny();
  end if;
  if m.role = 'org_admin' and m.status = 'active' and (p_role <> 'org_admin' or p_status <> 'active') and not exists (
    select 1 from public.memberships x where x.organisation_id = p_org and x.role = 'org_admin' and x.status = 'active' and x.user_id <> p_user
  ) then
    perform app.fail('last_administrator');
  end if;
  update public.memberships set role = p_role, status = p_status where id = m.id;
  if p_role <> 'programme_manager' then delete from public.programme_managers where organisation_id = p_org and user_id = p_user; end if;
  if p_role <> 'coach' then delete from public.cohort_coaches where organisation_id = p_org and user_id = p_user; end if;
  if p_role <> 'viewer' then
    update public.report_shares set revoked_at = now() where organisation_id = p_org and viewer_id = p_user and revoked_at is null;
  end if;
end
$$;

-- Assignments are accepted only for people who hold the matching role.
create function app.check_manager_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships where organisation_id = new.organisation_id and user_id = new.user_id and role = 'programme_manager' and status = 'active') then
    perform app.fail('person_is_not_a_manager');
  end if;
  return new;
end
$$;
create trigger programme_managers_role before insert on public.programme_managers for each row execute function app.check_manager_role();

create function app.check_coach_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships where organisation_id = new.organisation_id and user_id = new.user_id and role = 'coach' and status = 'active') then
    perform app.fail('person_is_not_a_coach');
  end if;
  return new;
end
$$;
create trigger cohort_coaches_role before insert on public.cohort_coaches for each row execute function app.check_coach_role();

-- ---------------------------------------------------------------------------
-- Notices, instruments and indicators
-- ---------------------------------------------------------------------------

create function public.publish_consent_notice(p_org uuid, p_purpose public.consent_purpose, p_body_en text, p_body_ms text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform app.require_org_admin(p_org);
  insert into public.consent_notices (organisation_id, purpose, version, body_en, body_ms, published_by)
  select p_org, p_purpose, coalesce(max(version), 0) + 1, btrim(p_body_en), btrim(p_body_ms), app.actor_id()
  from public.consent_notices where organisation_id = p_org and purpose = p_purpose
  returning id into v_id;
  return v_id;
end
$$;

create function app.require_instrument_editor(p_org uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(p_org in (select app.org_ids_for('org_admin', 'programme_manager')), false) then
    perform app.deny();
  end if;
end
$$;

create function public.create_instrument(p_org uuid, p_code text, p_name_en text, p_name_ms text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform app.require_instrument_editor(p_org);
  insert into public.instruments (organisation_id, code, name_en, name_ms) values (p_org, p_code, btrim(p_name_en), btrim(p_name_ms)) returning id into v_id;
  insert into public.instrument_versions (organisation_id, instrument_id, version) values (p_org, v_id, 1);
  return v_id;
end
$$;

-- p_items: [{"text_en", "text_ms", "value_min", "value_max", "is_required"}, ...] in display order
create function public.save_instrument_version(
  p_version uuid, p_scoring public.scoring_method, p_direction public.score_direction, p_score_min numeric, p_score_max numeric,
  p_unit_en text, p_unit_ms text, p_items jsonb default '[]'::jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.instrument_versions;
begin
  select * into v from public.instrument_versions where id = p_version for update;
  perform app.require_instrument_editor(v.organisation_id);
  if v.status <> 'draft' then perform app.fail('instrument_version_locked'); end if;
  update public.instrument_versions
     set scoring = p_scoring, direction = p_direction, score_min = p_score_min, score_max = p_score_max, unit_en = btrim(p_unit_en), unit_ms = btrim(p_unit_ms)
   where id = v.id;
  delete from public.instrument_items where instrument_version_id = v.id;
  if p_scoring = 'sum_of_items' then
    insert into public.instrument_items (organisation_id, instrument_version_id, position, text_en, text_ms, value_min, value_max, is_required)
    select v.organisation_id, v.id, x.ord::integer, btrim(x.j ->> 'text_en'), btrim(x.j ->> 'text_ms'),
      coalesce(nullif(x.j ->> 'value_min', '')::numeric, 0), coalesce(nullif(x.j ->> 'value_max', '')::numeric, 1), coalesce((x.j ->> 'is_required')::boolean, true)
    from jsonb_array_elements(p_items) with ordinality as x(j, ord);
  end if;
end
$$;

create function public.publish_instrument_version(p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v      public.instrument_versions;
  v_min  numeric;
  v_max  numeric;
begin
  select * into v from public.instrument_versions where id = p_version for update;
  perform app.require_instrument_editor(v.organisation_id);
  if v.status <> 'draft' then perform app.fail('instrument_version_locked'); end if;
  if v.scoring = 'sum_of_items' then
    select sum(value_min), sum(value_max) into v_min, v_max from public.instrument_items where instrument_version_id = v.id and is_required;
    if v_max is null then perform app.fail('instrument_needs_items'); end if;
  end if;
  update public.instrument_versions
     set status = 'published', published_at = now(), score_min = coalesce(v_min, score_min), score_max = coalesce(v_max, score_max)
   where id = v.id;
end
$$;

create function public.new_instrument_version(p_instrument uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  i       public.instruments;
  v_last  public.instrument_versions;
  v_id    uuid;
begin
  select * into i from public.instruments where id = p_instrument for update;
  perform app.require_instrument_editor(i.organisation_id);
  select * into v_last from public.instrument_versions where instrument_id = i.id order by version desc limit 1;
  if v_last.status = 'draft' then return v_last.id; end if;
  insert into public.instrument_versions (organisation_id, instrument_id, version, scoring, direction, score_min, score_max, unit_en, unit_ms)
  values (i.organisation_id, i.id, v_last.version + 1, v_last.scoring, v_last.direction, v_last.score_min, v_last.score_max, v_last.unit_en, v_last.unit_ms)
  returning id into v_id;
  insert into public.instrument_items (organisation_id, instrument_version_id, position, text_en, text_ms, value_min, value_max, is_required)
  select organisation_id, v_id, position, text_en, text_ms, value_min, value_max, is_required from public.instrument_items where instrument_version_id = v_last.id;
  return v_id;
end
$$;

create function public.retire_instrument_version(p_version uuid, p_retired boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.instrument_versions;
begin
  select * into v from public.instrument_versions where id = p_version for update;
  perform app.require_instrument_editor(v.organisation_id);
  if v.status = 'draft' then perform app.fail('instrument_not_published'); end if;
  update public.instrument_versions set status = case when p_retired then 'retired' else 'published' end::public.version_status where id = v.id;
end
$$;

create function public.create_indicator(
  p_org uuid, p_code text, p_label_en text, p_label_ms text, p_type public.indicator_type, p_unit text,
  p_min numeric default null, p_max numeric default null, p_needs_month boolean default false, p_options jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform app.require_org_admin(p_org);
  if p_type = 'codes' and jsonb_array_length(p_options) = 0 then perform app.fail('indicator_needs_options'); end if;
  insert into public.outcome_indicators (organisation_id, code, label_en, label_ms, value_type, unit, value_min, value_max, needs_month, options, position)
  select p_org, p_code, btrim(p_label_en), btrim(p_label_ms), p_type, p_unit, p_min, p_max, p_needs_month, p_options, coalesce(max(position), 0) + 1
  from public.outcome_indicators where organisation_id = p_org
  returning id into v_id;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Retention review
-- ---------------------------------------------------------------------------

-- The review date is the end of the person's last cohort plus the period the organisation chose.
create function app.retention_dates(p_org uuid) returns table (participant_id uuid, code text, last_ended_on date, review_on date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.code, max(c.ends_on), (max(c.ends_on) + make_interval(months => o.retention_months))::date
  from public.participants p
  join public.organisations o on o.id = p.organisation_id
  join public.enrolments e on e.participant_id = p.id
  join public.cohorts c on c.id = e.cohort_id
  where p.organisation_id = p_org and p.anonymised_at is null
  group by p.id, p.code, o.retention_months
$$;

create function public.retention_due(p_org uuid) returns table (participant_id uuid, code text, last_ended_on date, review_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_org_admin(p_org);
  return query select r.participant_id, r.code, r.last_ended_on, r.review_on from app.retention_dates(p_org) r
  where r.review_on <= app.today() order by r.review_on, r.code;
end
$$;

-- How many people come up for review in each later month.
create function public.retention_calendar(p_org uuid) returns table (month date, people integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_org_admin(p_org);
  return query select date_trunc('month', r.review_on)::date, count(*)::integer from app.retention_dates(p_org) r
  where r.review_on > app.today() group by 1 order by 1;
end
$$;

-- Removes the name, phone number, reference, private notes and every free text
-- written about one person, reasons in the change history included. Coded
-- outcomes stay, so past aggregates can still be checked. This cannot be undone.
create function public.anonymise_participant(p_participant uuid, p_reason text) returns void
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
  select array_agg(id) into v_enrolments from public.enrolments where participant_id = p.id;
  perform set_config('app.removing_person', 'yes', true);

  delete from public.participant_contacts where participant_id = p.id;
  delete from public.participant_identities where participant_id = p.id;
  delete from public.coaching_notes where enrolment_id = any (v_enrolments);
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
-- Who may call what
-- ---------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as signature from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.signature);
  end loop;

  -- Helpers used inside policies.
  for f in select p.oid::regprocedure as signature from pg_proc p
           where p.pronamespace = 'app'::regnamespace
             and p.proname in ('today', 'actor_id', 'is_platform_admin', 'org_ids_for', 'managed_programme_ids', 'visible_cohort_ids', 'visible_programme_ids',
                               'visible_enrolment_ids', 'managed_enrolment_ids', 'managed_participant_ids', 'visible_participant_ids', 'shared_report_ids', 'has_consent',
                               'name_key', 'looks_like_identity_number') loop
    execute format('grant execute on function %s to authenticated, service_role', f.signature);
  end loop;

  -- Workflow functions, for signed-in people. Two are reserved for the server.
  for f in select p.oid::regprocedure as signature, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    if f.proname in ('approve_report', 'accept_invitation') then
      execute format('grant execute on function %s to service_role', f.signature);
    else
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end
$$;
