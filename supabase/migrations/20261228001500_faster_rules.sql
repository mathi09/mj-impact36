-- Speed on a server with several organisations. Who may see or change what
-- stays exactly as it was.
--
-- The functions behind the access rules run with every query. As SQL functions
-- they are planned anew each time, which takes longer than reading the rows.
-- PL/pgSQL keeps the plan as long as the connection lives. "rows" says how few
-- results to expect. Without it, the database expects 1,000 and reads the
-- enrolments of every organisation to find those of one person.

create or replace function app.second_step_done() returns boolean
language plpgsql stable set search_path = '' as $$
begin
  return coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
end
$$;

create or replace function app.has_second_step(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from auth.mfa_factors where user_id = p_user and status = 'verified');
end
$$;

create or replace function app.sign_in_complete() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return app.second_step_done() or not app.has_second_step(auth.uid());
end
$$;

create or replace function app.needs_second_step(p_scope public.two_step_scope, p_role public.member_role) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  return case p_scope
    when 'nobody'   then false
    when 'admins'   then p_role = 'org_admin'
    when 'managers' then p_role in ('org_admin', 'programme_manager')
    when 'staff'    then p_role in ('org_admin', 'programme_manager', 'coach')
    else true
  end;
end
$$;

create or replace function app.is_platform_admin() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
    and (app.second_step_done() or (not app.has_second_step(auth.uid()) and not app.platform_needs_second_step()));
end
$$;

create or replace function app.org_ids_for(variadic p_roles public.member_role[]) returns setof uuid
language plpgsql stable security definer rows 2 set search_path = '' as $$
begin
  return query
  select m.organisation_id
  from public.memberships m join public.organisations o on o.id = m.organisation_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and o.archived_at is null and m.role = any (p_roles)
    and ((select app.second_step_done())
      or (not (select app.has_second_step(auth.uid())) and not app.needs_second_step(o.two_step_for, m.role)));
end
$$;

create or replace function app.managed_programme_ids() returns setof uuid
language plpgsql stable security definer rows 5 set search_path = '' as $$
begin
  return query
  select p.id from public.programmes p
  where p.organisation_id in (select app.org_ids_for('org_admin'))
  union
  select pm.programme_id from public.programme_managers pm
  where pm.user_id = (select auth.uid())
    and pm.organisation_id in (select app.org_ids_for('programme_manager'));
end
$$;

create or replace function app.visible_cohort_ids() returns setof uuid
language plpgsql stable security definer rows 10 set search_path = '' as $$
begin
  return query
  select c.id from public.cohorts c where c.programme_id in (select app.managed_programme_ids())
  union
  select cc.cohort_id from public.cohort_coaches cc
  where cc.user_id = (select auth.uid())
    and cc.organisation_id in (select app.org_ids_for('coach'));
end
$$;

create or replace function app.visible_programme_ids() returns setof uuid
language plpgsql stable security definer rows 5 set search_path = '' as $$
begin
  return query
  select app.managed_programme_ids()
  union
  select c.programme_id from public.cohorts c where c.id in (select app.visible_cohort_ids());
end
$$;

create or replace function app.visible_enrolment_ids() returns setof uuid
language plpgsql stable security definer rows 200 set search_path = '' as $$
begin
  return query
  select e.id from public.enrolments e where e.cohort_id in (select app.visible_cohort_ids());
end
$$;

create or replace function app.managed_enrolment_ids() returns setof uuid
language plpgsql stable security definer rows 200 set search_path = '' as $$
begin
  return query
  select e.id from public.enrolments e where e.programme_id in (select app.managed_programme_ids());
end
$$;

create or replace function app.managed_participant_ids() returns setof uuid
language plpgsql stable security definer rows 200 set search_path = '' as $$
begin
  return query
  select p.id from public.participants p where p.organisation_id in (select app.org_ids_for('org_admin'))
  union
  select e.participant_id from public.enrolments e where e.programme_id in (select app.managed_programme_ids());
end
$$;

create or replace function app.visible_participant_ids() returns setof uuid
language plpgsql stable security definer rows 200 set search_path = '' as $$
begin
  return query
  select app.managed_participant_ids()
  union
  select e.participant_id from public.enrolments e
  where e.status <> 'void' and e.cohort_id in (select app.visible_cohort_ids());
end
$$;

create or replace function app.shared_report_ids() returns setof uuid
language plpgsql stable security definer rows 5 set search_path = '' as $$
begin
  return query
  select s.report_id
  from public.report_shares s join public.reports r on r.id = s.report_id
  where s.viewer_id = (select auth.uid())
    and s.revoked_at is null
    and r.status = 'approved'
    and not r.needs_review
    and s.organisation_id in (select app.org_ids_for('viewer'));
end
$$;

-- With the organisation in front, a query for one organisation does not read
-- the permissions of all others. A person belongs to one organisation, so the
-- result is the same.
create index consent_records_by_purpose on public.consent_records (organisation_id, purpose, participant_id, seq desc);
create or replace view public.current_consents with (security_invoker = true) as
  select distinct on (organisation_id, participant_id, purpose)
    organisation_id, participant_id, purpose, status, notice_id, recorded_on, method, recorded_by, created_at
  from public.consent_records
  order by organisation_id, participant_id, purpose, seq desc;
