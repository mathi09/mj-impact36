-- Reports, approved snapshots, restricted sharing and the export log.
--
-- An approved report is stored twice. report_snapshots holds the internal copy.
-- report_publications holds the external copy, already reduced to aggregates
-- with small groups removed. A funder can only ever read the second table.

create table public.reports (
  id                     uuid primary key default gen_random_uuid(),
  organisation_id        uuid not null,
  programme_id           uuid not null,
  cohort_id              uuid,
  family_id              uuid not null default gen_random_uuid(),
  version                integer not null default 1 check (version > 0),
  title                  text not null check (char_length(btrim(title)) between 3 and 200),
  language               public.language_code not null default 'en',
  instrument_version_id  uuid,
  baseline_wave_id       uuid not null,
  comparison_wave_id     uuid not null,
  period_from            date,
  period_to              date,
  next_steps             text check (char_length(next_steps) <= 3000),
  limitations            text check (char_length(limitations) <= 3000),
  status                 public.report_status not null default 'draft',
  submitted_by           uuid references public.profiles (user_id),
  submitted_at           timestamptz,
  returned_note          text check (char_length(returned_note) <= 1000),
  approved_by            uuid references public.profiles (user_id),
  approved_at            timestamptz,
  revoked_by             uuid references public.profiles (user_id),
  revoked_at             timestamptz,
  revoke_reason          text check (char_length(revoke_reason) <= 1000),
  needs_review           boolean not null default false,
  review_reason          text,
  flagged_at             timestamptz,
  resolved_by            uuid references public.profiles (user_id),
  resolved_at            timestamptz,
  resolution_note        text check (char_length(resolution_note) <= 1000),
  created_by             uuid not null default auth.uid() references public.profiles (user_id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check (baseline_wave_id <> comparison_wave_id),
  check (period_to is null or period_from is null or period_to >= period_from),
  check ((status in ('approved', 'revoked')) = (approved_at is not null)),
  check ((status = 'revoked') = (revoked_at is not null)),
  unique (organisation_id, id),
  unique (family_id, version),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id),
  foreign key (organisation_id, programme_id, cohort_id) references public.cohorts (organisation_id, programme_id, id),
  foreign key (organisation_id, instrument_version_id) references public.instrument_versions (organisation_id, id),
  foreign key (organisation_id, programme_id, baseline_wave_id) references public.programme_waves (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, comparison_wave_id) references public.programme_waves (organisation_id, programme_id, id)
);
create index reports_programme_idx on public.reports (programme_id, created_at desc);

create table public.report_snapshots (
  report_id        uuid primary key,
  organisation_id  uuid not null,
  content          jsonb not null,
  filters          jsonb not null,
  formula_version  text not null,
  language         public.language_code not null,
  content_hash     text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  approved_by      uuid not null references public.profiles (user_id),
  approved_at      timestamptz not null,
  foreign key (organisation_id, report_id) references public.reports (organisation_id, id)
);
create trigger report_snapshots_permanent before update or delete on public.report_snapshots
  for each row execute function app.block_change();

create table public.report_publications (
  report_id        uuid primary key,
  organisation_id  uuid not null,
  content          jsonb not null,
  formula_version  text not null,
  language         public.language_code not null,
  min_group_size   integer not null,
  approved_at      timestamptz not null,
  foreign key (organisation_id, report_id) references public.reports (organisation_id, id)
);
create trigger report_publications_permanent before update or delete on public.report_publications
  for each row execute function app.block_change();

-- Who contributed to an approved report. Used to find reports affected by a
-- withdrawn permission and to warn when two versions differ by a few people.
create table public.report_members (
  report_id        uuid not null,
  organisation_id  uuid not null,
  enrolment_id     uuid not null,
  is_matched       boolean not null,
  primary key (report_id, enrolment_id),
  foreign key (organisation_id, report_id) references public.reports (organisation_id, id),
  foreign key (organisation_id, enrolment_id) references public.enrolments (organisation_id, id)
);
create index report_members_enrolment_idx on public.report_members (enrolment_id);
create trigger report_members_permanent before update or delete on public.report_members
  for each row execute function app.block_change();

create table public.report_shares (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  report_id        uuid not null,
  viewer_id        uuid not null,
  shared_by        uuid not null references public.profiles (user_id),
  shared_at        timestamptz not null default now(),
  revoked_at       timestamptz,
  foreign key (organisation_id, report_id) references public.reports (organisation_id, id),
  foreign key (organisation_id, viewer_id) references public.memberships (organisation_id, user_id)
);
create unique index report_shares_one_active on public.report_shares (report_id, viewer_id) where revoked_at is null;
create index report_shares_viewer_idx on public.report_shares (viewer_id) where revoked_at is null;

create table public.export_log (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null,
  programme_id       uuid not null,
  purpose            public.export_purpose not null,
  layout             text not null check (layout in ('long', 'wide')),
  language           public.language_code not null,
  filters            jsonb not null default '{}'::jsonb,
  formula_version    text not null,
  participant_count  integer not null check (participant_count >= 0),
  row_count          integer not null check (row_count >= 0),
  file_hash          text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  exported_by        uuid not null references public.profiles (user_id),
  exported_at        timestamptz not null default now(),
  needs_review       boolean not null default false,
  flagged_at         timestamptz,
  resolved_by        uuid references public.profiles (user_id),
  resolved_at        timestamptz,
  resolution_note    text check (char_length(resolution_note) <= 1000),
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id) references public.programmes (organisation_id, id)
);
create index export_log_org_idx on public.export_log (organisation_id, exported_at desc);

create table public.export_members (
  export_id        uuid not null,
  organisation_id  uuid not null,
  enrolment_id     uuid not null,
  primary key (export_id, enrolment_id),
  foreign key (organisation_id, export_id) references public.export_log (organisation_id, id),
  foreign key (organisation_id, enrolment_id) references public.enrolments (organisation_id, id)
);
create index export_members_enrolment_idx on public.export_members (enrolment_id);

-- ---------------------------------------------------------------------------
-- A withdrawn permission flags everything that relied on it. Flagged reports
-- stop being visible to funders at once, because the access rule checks the flag.
-- ---------------------------------------------------------------------------

create function app.flag_after_consent_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'granted' then
    return null;
  end if;

  if new.purpose = 'programme_monitoring' then
    update public.reports r
       set needs_review = true, review_reason = 'programme_monitoring_withdrawn', flagged_at = now(),
           resolved_by = null, resolved_at = null, resolution_note = null
     where r.organisation_id = new.organisation_id
       and r.status = 'approved'
       and exists (
         select 1 from public.report_members m join public.enrolments e on e.id = m.enrolment_id
         where m.report_id = r.id and e.participant_id = new.participant_id);
  end if;

  if new.purpose in ('programme_monitoring', 'research_use') then
    update public.export_log x
       set needs_review = true, flagged_at = now(), resolved_by = null, resolved_at = null, resolution_note = null
     where x.organisation_id = new.organisation_id
       and (x.purpose = 'research' or new.purpose = 'programme_monitoring')
       and exists (
         select 1 from public.export_members m join public.enrolments e on e.id = m.enrolment_id
         where m.export_id = x.id and e.participant_id = new.participant_id);
  end if;
  return null;
end
$$;
create trigger consent_records_flag after insert on public.consent_records
  for each row execute function app.flag_after_consent_change();

create trigger reports_touch before update on public.reports for each row execute function app.touch();
create trigger reports_audit after insert or update on public.reports
  for each row execute function app.audit('title,version,status,language,needs_review,review_reason,cohort_id,period_from,period_to');
create trigger report_shares_audit after insert or update on public.report_shares
  for each row execute function app.audit('report_id,viewer_id,revoked_at');
create trigger export_log_audit after insert or update on public.export_log
  for each row execute function app.audit('purpose,layout,participant_count,row_count,needs_review');
