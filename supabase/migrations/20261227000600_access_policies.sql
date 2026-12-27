-- Row-level security. Every table is closed first, then opened row by row.
--
-- The set-returning helpers below run once for each statement. They read
-- memberships and assignments with elevated rights, so the policies that use
-- them do not call themselves in a loop.

create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
$$;

create function app.org_ids_for(variadic p_roles public.member_role[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.organisation_id
  from public.memberships m join public.organisations o on o.id = m.organisation_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and o.archived_at is null and m.role = any (p_roles)
$$;

create function app.managed_programme_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.programmes p
  where p.organisation_id in (select app.org_ids_for('org_admin'))
  union
  select pm.programme_id from public.programme_managers pm
  where pm.user_id = (select auth.uid())
    and pm.organisation_id in (select app.org_ids_for('programme_manager'))
$$;

create function app.visible_cohort_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.cohorts c where c.programme_id in (select app.managed_programme_ids())
  union
  select cc.cohort_id from public.cohort_coaches cc
  where cc.user_id = (select auth.uid())
    and cc.organisation_id in (select app.org_ids_for('coach'))
$$;

create function app.visible_programme_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select app.managed_programme_ids()
  union
  select c.programme_id from public.cohorts c where c.id in (select app.visible_cohort_ids())
$$;

create function app.visible_enrolment_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.enrolments e where e.cohort_id in (select app.visible_cohort_ids())
$$;

create function app.managed_enrolment_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.enrolments e where e.programme_id in (select app.managed_programme_ids())
$$;

create function app.managed_participant_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p where p.organisation_id in (select app.org_ids_for('org_admin'))
  union
  select e.participant_id from public.enrolments e where e.programme_id in (select app.managed_programme_ids())
$$;

create function app.visible_participant_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select app.managed_participant_ids()
  union
  select e.participant_id from public.enrolments e
  where e.status <> 'void' and e.cohort_id in (select app.visible_cohort_ids())
$$;

-- Reports a funder may open: shared with them, approved, not revoked, not
-- waiting for a permission review, and only while their own access is active.
create function app.shared_report_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.report_id
  from public.report_shares s join public.reports r on r.id = s.report_id
  where s.viewer_id = (select auth.uid())
    and s.revoked_at is null
    and r.status = 'approved'
    and not r.needs_review
    and s.organisation_id in (select app.org_ids_for('viewer'))
$$;

-- Close everything.
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
    execute format('grant select, insert, update, delete on public.%I to service_role', t.tablename);
  end loop;
end
$$;
revoke all on public.current_consents from anon, authenticated;
grant select on public.current_consents to authenticated, service_role;

-- Organisations -------------------------------------------------------------
grant select on public.organisations to authenticated;
grant update (name, default_language, location_options, min_group_size, retention_months, participant_code_prefix) on public.organisations to authenticated;
create policy organisations_read on public.organisations for select to authenticated using (
  id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach', 'viewer')) or (select app.is_platform_admin()));
create policy organisations_change on public.organisations for update to authenticated
  using (id in (select app.org_ids_for('org_admin')))
  with check (id in (select app.org_ids_for('org_admin')));

-- People --------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, preferred_language) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated using (
  user_id = (select auth.uid())
  -- Staff see the names of colleagues. A funder sees only their own profile.
  or user_id in (
    select m.user_id from public.memberships m
    where m.organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')))
  or ((select app.is_platform_admin()) and user_id in (
    select m.user_id from public.memberships m where m.role = 'org_admin')));
create policy profiles_change on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.platform_admins to authenticated;
create policy platform_admins_read on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.memberships to authenticated;
create policy memberships_read on public.memberships for select to authenticated using (
  user_id = (select auth.uid())
  or organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach'))
  or ((select app.is_platform_admin()) and role = 'org_admin'));

grant select (id, organisation_id, email, role, expires_at, invited_by, accepted_at, accepted_by, revoked_at, created_at) on public.invitations to authenticated;
create policy invitations_read on public.invitations for select to authenticated using (
  organisation_id in (select app.org_ids_for('org_admin'))
  or ((select app.is_platform_admin()) and role = 'org_admin'));

grant select on public.audit_events to authenticated;
create policy audit_events_read on public.audit_events for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin')));

-- Programmes and cohorts ----------------------------------------------------
grant select on public.programmes, public.cohorts, public.programme_waves, public.programme_targets,
  public.programme_managers, public.cohort_coaches to authenticated;
grant insert (organisation_id, code, name, objectives, location, venue, funder_name, starts_on, ends_on, owner_id, target_enrolment, instrument_id)
  on public.programmes to authenticated;
grant update (code, name, objectives, location, venue, funder_name, starts_on, ends_on, owner_id, target_enrolment, instrument_id, archived_at)
  on public.programmes to authenticated;
grant insert (organisation_id, programme_id, code, name, venue, starts_on, ends_on, target_enrolment) on public.cohorts to authenticated;
grant update (code, name, venue, starts_on, ends_on, target_enrolment, archived_at) on public.cohorts to authenticated;
grant insert (organisation_id, programme_id, code, kind, day_offset, label_en, label_ms, position) on public.programme_waves to authenticated;
grant update (label_en, label_ms, is_active) on public.programme_waves to authenticated;
grant insert (organisation_id, programme_id, label_en, label_ms, measure, operator, threshold, goal_share, position) on public.programme_targets to authenticated;
grant update (label_en, label_ms, measure, operator, threshold, goal_share, position) on public.programme_targets to authenticated;
grant delete on public.programme_targets to authenticated;
grant insert (organisation_id, programme_id, user_id), delete on public.programme_managers to authenticated;
grant insert (organisation_id, cohort_id, user_id), delete on public.cohort_coaches to authenticated;

-- The first test reads the row itself, so a programme can be returned by the statement that creates it.
create policy programmes_read on public.programmes for select to authenticated using (
  organisation_id in (select app.org_ids_for('org_admin')) or id in (select app.visible_programme_ids()));
create policy programmes_add on public.programmes for insert to authenticated with check (organisation_id in (select app.org_ids_for('org_admin')));
create policy programmes_change on public.programmes for update to authenticated
  using (id in (select app.managed_programme_ids())) with check (id in (select app.managed_programme_ids()));

create policy cohorts_read on public.cohorts for select to authenticated using (
  programme_id in (select app.managed_programme_ids()) or id in (select app.visible_cohort_ids()));
create policy cohorts_add on public.cohorts for insert to authenticated with check (programme_id in (select app.managed_programme_ids()));
create policy cohorts_change on public.cohorts for update to authenticated
  using (programme_id in (select app.managed_programme_ids())) with check (programme_id in (select app.managed_programme_ids()));

create policy programme_waves_read on public.programme_waves for select to authenticated using (programme_id in (select app.visible_programme_ids()));
create policy programme_waves_add on public.programme_waves for insert to authenticated with check (programme_id in (select app.managed_programme_ids()));
create policy programme_waves_change on public.programme_waves for update to authenticated
  using (programme_id in (select app.managed_programme_ids())) with check (programme_id in (select app.managed_programme_ids()));

create policy programme_targets_read on public.programme_targets for select to authenticated using (programme_id in (select app.visible_programme_ids()));
create policy programme_targets_add on public.programme_targets for insert to authenticated with check (programme_id in (select app.managed_programme_ids()));
create policy programme_targets_change on public.programme_targets for update to authenticated
  using (programme_id in (select app.managed_programme_ids())) with check (programme_id in (select app.managed_programme_ids()));
create policy programme_targets_remove on public.programme_targets for delete to authenticated using (programme_id in (select app.managed_programme_ids()));

-- Only an organisation administrator decides who manages a programme.
create policy programme_managers_read on public.programme_managers for select to authenticated using (programme_id in (select app.visible_programme_ids()));
create policy programme_managers_add on public.programme_managers for insert to authenticated with check (organisation_id in (select app.org_ids_for('org_admin')));
create policy programme_managers_remove on public.programme_managers for delete to authenticated using (organisation_id in (select app.org_ids_for('org_admin')));

create policy cohort_coaches_read on public.cohort_coaches for select to authenticated using (cohort_id in (select app.visible_cohort_ids()));
create policy cohort_coaches_add on public.cohort_coaches for insert to authenticated with check (
  cohort_id in (select c.id from public.cohorts c where c.programme_id in (select app.managed_programme_ids())));
create policy cohort_coaches_remove on public.cohort_coaches for delete to authenticated using (
  cohort_id in (select c.id from public.cohorts c where c.programme_id in (select app.managed_programme_ids())));

-- Participants --------------------------------------------------------------
grant select on public.participants, public.participant_identities, public.participant_contacts,
  public.consent_notices, public.consent_records, public.enrolments, public.enrolment_transfers to authenticated;
grant update (district, age_band, business_sector, business_stage, preferred_language) on public.participants to authenticated;
grant update (full_name, registration_ref) on public.participant_identities to authenticated;
grant insert (participant_id, organisation_id, phone), update (phone), delete on public.participant_contacts to authenticated;

create policy participants_read on public.participants for select to authenticated using (id in (select app.visible_participant_ids()));
create policy participants_change on public.participants for update to authenticated
  using (id in (select app.managed_participant_ids())) with check (id in (select app.managed_participant_ids()));

create policy participant_identities_read on public.participant_identities for select to authenticated using (participant_id in (select app.visible_participant_ids()));
create policy participant_identities_change on public.participant_identities for update to authenticated
  using (participant_id in (select app.managed_participant_ids())) with check (participant_id in (select app.managed_participant_ids()));

-- A coach reads a phone number only while the person permits future contact.
create policy participant_contacts_read on public.participant_contacts for select to authenticated using (
  participant_id in (select app.managed_participant_ids())
  or (participant_id in (select app.visible_participant_ids()) and app.has_consent(participant_id, 'future_contact')));
create policy participant_contacts_add on public.participant_contacts for insert to authenticated with check (participant_id in (select app.managed_participant_ids()));
create policy participant_contacts_change on public.participant_contacts for update to authenticated
  using (participant_id in (select app.managed_participant_ids())) with check (participant_id in (select app.managed_participant_ids()));
create policy participant_contacts_remove on public.participant_contacts for delete to authenticated using (participant_id in (select app.managed_participant_ids()));

create policy consent_notices_read on public.consent_notices for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')));
create policy consent_records_read on public.consent_records for select to authenticated using (participant_id in (select app.visible_participant_ids()));

create policy enrolments_read on public.enrolments for select to authenticated using (id in (select app.visible_enrolment_ids()));
create policy enrolment_transfers_read on public.enrolment_transfers for select to authenticated using (enrolment_id in (select app.visible_enrolment_ids()));

grant select on public.import_batches, public.import_rows to authenticated;
create policy import_batches_read on public.import_batches for select to authenticated using (programme_id in (select app.managed_programme_ids()));
create policy import_rows_read on public.import_rows for select to authenticated using (programme_id in (select app.managed_programme_ids()));

-- Sessions, attendance, coaching --------------------------------------------
grant select on public.sessions, public.attendance, public.coaching_notes, public.follow_ups to authenticated;
grant update (title, objectives, facilitator_id, facilitator_name, session_date, starts_at, ends_at, mode, venue, online_link, status)
  on public.sessions to authenticated;
grant insert (organisation_id, programme_id, session_id, enrolment_id, note), update (note), delete on public.coaching_notes to authenticated;

create policy sessions_read on public.sessions for select to authenticated using (cohort_id in (select app.visible_cohort_ids()));
create policy sessions_change on public.sessions for update to authenticated
  using (programme_id in (select app.managed_programme_ids()) or (kind = 'coaching' and cohort_id in (select app.visible_cohort_ids())))
  with check (programme_id in (select app.managed_programme_ids()) or (kind = 'coaching' and cohort_id in (select app.visible_cohort_ids())));
create policy attendance_read on public.attendance for select to authenticated using (enrolment_id in (select app.visible_enrolment_ids()));

-- Private notes: the author, and the manager assigned to the programme. An
-- organisation administrator does not read them unless also assigned.
create policy coaching_notes_read on public.coaching_notes for select to authenticated using (
  (author_id = (select auth.uid()) and enrolment_id in (select app.visible_enrolment_ids()))
  or programme_id in (
    select pm.programme_id from public.programme_managers pm
    where pm.user_id = (select auth.uid()) and pm.programme_id in (select app.managed_programme_ids())));
create policy coaching_notes_add on public.coaching_notes for insert to authenticated with check (
  author_id = (select auth.uid()) and enrolment_id in (select app.visible_enrolment_ids())
  and session_id in (select s.id from public.sessions s where s.kind = 'coaching' and s.cohort_id in (select app.visible_cohort_ids()))
  and exists (select 1 from public.attendance a where a.session_id = coaching_notes.session_id and a.enrolment_id = coaching_notes.enrolment_id));
create policy coaching_notes_change on public.coaching_notes for update to authenticated
  using (author_id = (select auth.uid()) and enrolment_id in (select app.visible_enrolment_ids()))
  with check (author_id = (select auth.uid()) and enrolment_id in (select app.visible_enrolment_ids()));
create policy coaching_notes_remove on public.coaching_notes for delete to authenticated
  using (author_id = (select auth.uid()) and enrolment_id in (select app.visible_enrolment_ids()));

create policy follow_ups_read on public.follow_ups for select to authenticated using (enrolment_id in (select app.visible_enrolment_ids()));

-- Measurement ---------------------------------------------------------------
grant select on public.instruments, public.instrument_versions, public.instrument_items, public.assessments,
  public.assessment_items, public.outcome_indicators, public.outcome_records to authenticated;
grant update (label_en, label_ms, is_active, position) on public.outcome_indicators to authenticated;

create policy instruments_read on public.instruments for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')));
create policy instrument_versions_read on public.instrument_versions for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')));
create policy instrument_items_read on public.instrument_items for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')));
create policy assessments_read on public.assessments for select to authenticated using (enrolment_id in (select app.visible_enrolment_ids()));
create policy assessment_items_read on public.assessment_items for select to authenticated
  using (assessment_id in (select a.id from public.assessments a where a.enrolment_id in (select app.visible_enrolment_ids())));
create policy outcome_indicators_read on public.outcome_indicators for select to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin', 'programme_manager', 'coach')));
create policy outcome_indicators_change on public.outcome_indicators for update to authenticated
  using (organisation_id in (select app.org_ids_for('org_admin'))) with check (organisation_id in (select app.org_ids_for('org_admin')));
create policy outcome_records_read on public.outcome_records for select to authenticated using (enrolment_id in (select app.visible_enrolment_ids()));

-- Reports and exports -------------------------------------------------------
grant select on public.reports, public.report_snapshots, public.report_publications, public.report_members,
  public.report_shares, public.export_log to authenticated;
grant insert (organisation_id, programme_id, cohort_id, title, language, instrument_version_id, baseline_wave_id, comparison_wave_id,
  period_from, period_to, next_steps, limitations) on public.reports to authenticated;
grant update (cohort_id, title, language, instrument_version_id, baseline_wave_id, comparison_wave_id,
  period_from, period_to, next_steps, limitations) on public.reports to authenticated;

create policy reports_read on public.reports for select to authenticated using (programme_id in (select app.managed_programme_ids()));
create policy reports_add on public.reports for insert to authenticated with check (programme_id in (select app.managed_programme_ids()) and status = 'draft');
create policy reports_change on public.reports for update to authenticated
  using (programme_id in (select app.managed_programme_ids()) and status = 'draft')
  with check (programme_id in (select app.managed_programme_ids()) and status = 'draft');

create policy report_snapshots_read on public.report_snapshots for select to authenticated
  using (report_id in (select r.id from public.reports r where r.programme_id in (select app.managed_programme_ids())));
create policy report_members_read on public.report_members for select to authenticated
  using (report_id in (select r.id from public.reports r where r.programme_id in (select app.managed_programme_ids())));
create policy report_publications_read on public.report_publications for select to authenticated using (
  report_id in (select app.shared_report_ids())
  or report_id in (select r.id from public.reports r where r.programme_id in (select app.managed_programme_ids())));
create policy report_shares_read on public.report_shares for select to authenticated using (
  report_id in (select r.id from public.reports r where r.programme_id in (select app.managed_programme_ids()))
  or (viewer_id = (select auth.uid()) and report_id in (select app.shared_report_ids())));

create policy export_log_read on public.export_log for select to authenticated using (programme_id in (select app.managed_programme_ids()));

-- Function grants are set in one place, at the end of the administration migration.
