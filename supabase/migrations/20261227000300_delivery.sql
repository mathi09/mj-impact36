-- Training and coaching sessions, attendance, private notes and follow-up actions.

create table public.sessions (
  id                   uuid primary key default gen_random_uuid(),
  organisation_id      uuid not null,
  programme_id         uuid not null,
  cohort_id            uuid not null,
  kind                 public.session_kind not null,
  format               public.session_format not null default 'group',
  title                text not null check (char_length(btrim(title)) between 3 and 200),
  objectives           text check (char_length(objectives) <= 2000),
  facilitator_id       uuid,
  facilitator_name     text check (char_length(facilitator_name) <= 160),
  session_date         date not null,
  starts_at            time,
  ends_at              time,
  mode                 public.delivery_mode not null default 'in_person',
  venue                text check (char_length(venue) <= 200),
  online_link          text check (online_link ~ '^https://' and char_length(online_link) <= 500),
  status               public.session_status not null default 'scheduled',
  shared_summary       text check (char_length(shared_summary) <= 6000),
  report_submitted_at  timestamptz,
  report_submitted_by  uuid references public.profiles (user_id),
  created_by           uuid not null default auth.uid() references public.profiles (user_id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (facilitator_id is not null or facilitator_name is not null),
  check (kind = 'coaching' or format = 'group'),
  check (report_submitted_at is null or (kind = 'coaching' and shared_summary is not null)),
  unique (organisation_id, id),
  unique (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, cohort_id) references public.cohorts (organisation_id, programme_id, id),
  foreign key (organisation_id, facilitator_id) references public.memberships (organisation_id, user_id)
);
create index sessions_cohort_idx on public.sessions (cohort_id, session_date);
create index sessions_programme_idx on public.sessions (programme_id, session_date);
comment on column public.sessions.shared_summary is 'Shared with the whole coaching group. Private observations belong in coaching_notes.';

create table public.attendance (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  session_id       uuid not null,
  enrolment_id     uuid not null,
  status           public.attendance_status not null default 'unmarked',
  marked_by        uuid references public.profiles (user_id),
  marked_at        timestamptz,
  created_at       timestamptz not null default now(),
  unique (session_id, enrolment_id),
  foreign key (organisation_id, programme_id, session_id) references public.sessions (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id)
);
create index attendance_enrolment_idx on public.attendance (enrolment_id);
create index attendance_programme_idx on public.attendance (programme_id);

create table public.coaching_notes (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  session_id       uuid not null,
  enrolment_id     uuid not null,
  author_id        uuid not null default auth.uid() references public.profiles (user_id),
  note             text not null check (char_length(btrim(note)) between 1 and 4000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (session_id, enrolment_id, author_id),
  foreign key (organisation_id, programme_id, session_id) references public.sessions (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id)
);
create index coaching_notes_enrolment_idx on public.coaching_notes (enrolment_id);
comment on table public.coaching_notes is 'Private. Read by the author and the assigned programme manager only. Never used in reports or exports.';

create table public.follow_ups (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  enrolment_id     uuid not null,
  session_id       uuid,
  previous_id      uuid,
  challenge        text not null check (char_length(btrim(challenge)) between 3 and 1000),
  action_agreed    text not null check (char_length(btrim(action_agreed)) between 3 and 1000),
  responsible      public.responsible_party not null default 'participant',
  assigned_to      uuid not null,
  due_on           date not null,
  status           public.follow_up_status not null default 'open',
  progress         text check (char_length(progress) <= 2000),
  result           text check (char_length(result) <= 2000),
  evidence_ref     text check (char_length(evidence_ref) <= 500),
  completed_at     timestamptz,
  completed_by     uuid references public.profiles (user_id),
  created_by       uuid not null default auth.uid() references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((status = 'completed') = (completed_at is not null)),
  check (status <> 'completed' or result is not null),
  check (previous_id is null or previous_id <> id),
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id, enrolment_id) references public.enrolments (organisation_id, programme_id, id),
  foreign key (organisation_id, programme_id, session_id) references public.sessions (organisation_id, programme_id, id),
  foreign key (organisation_id, previous_id) references public.follow_ups (organisation_id, id),
  foreign key (organisation_id, assigned_to) references public.memberships (organisation_id, user_id)
);
create index follow_ups_due_idx on public.follow_ups (programme_id, status, due_on);
create index follow_ups_assignee_idx on public.follow_ups (assigned_to, status, due_on);
create index follow_ups_enrolment_idx on public.follow_ups (enrolment_id);

-- ---------------------------------------------------------------------------
-- Roster. Group sessions list every person in the cohort who had enrolled by
-- the session date. Everyone starts as unmarked, so a gap is always visible.
-- ---------------------------------------------------------------------------

create function app.roster_from_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.format = 'group' and new.status <> 'cancelled' then
    insert into public.attendance (organisation_id, programme_id, session_id, enrolment_id)
    select e.organisation_id, e.programme_id, new.id, e.id
    from public.enrolments e
    where e.cohort_id = new.cohort_id
      and e.status in ('active', 'completed')
      and e.enrolled_on <= new.session_date
    on conflict (session_id, enrolment_id) do nothing;
  end if;
  return null;
end
$$;
create trigger sessions_roster after insert or update of session_date, status on public.sessions
  for each row execute function app.roster_from_session();

create function app.roster_from_enrolment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_from date := new.enrolled_on;
begin
  if tg_op = 'UPDATE' and new.cohort_id <> old.cohort_id then
    -- A transfer keeps the attendance already taken and moves only what is still to come.
    delete from public.attendance a using public.sessions s
    where a.enrolment_id = new.id and a.session_id = s.id and a.status = 'unmarked'
      and s.cohort_id = old.cohort_id and s.session_date >= app.today();
    v_from := greatest(app.today(), new.enrolled_on);
  end if;

  if new.status in ('active', 'completed') then
    insert into public.attendance (organisation_id, programme_id, session_id, enrolment_id)
    select s.organisation_id, s.programme_id, s.id, new.id
    from public.sessions s
    where s.cohort_id = new.cohort_id and s.format = 'group' and s.status <> 'cancelled'
      and s.session_date >= v_from
    on conflict (session_id, enrolment_id) do nothing;
  else
    delete from public.attendance a using public.sessions s
    where a.enrolment_id = new.id and a.session_id = s.id and a.status = 'unmarked'
      and (new.status = 'void' or s.session_date >= coalesce(new.ended_on, app.today()));
  end if;
  return null;
end
$$;
create trigger enrolments_roster after insert or update of cohort_id, status, enrolled_on on public.enrolments
  for each row execute function app.roster_from_enrolment();

create trigger sessions_touch before update on public.sessions for each row execute function app.touch();
create trigger coaching_notes_touch before update on public.coaching_notes for each row execute function app.touch();
create trigger follow_ups_touch before update on public.follow_ups for each row execute function app.touch();

create trigger sessions_audit after insert or update on public.sessions
  for each row execute function app.audit('kind,format,session_date,status,report_submitted_at');
create trigger attendance_audit after update on public.attendance
  for each row execute function app.audit('session_id,enrolment_id,status');
create trigger coaching_notes_audit after insert or update or delete on public.coaching_notes
  for each row execute function app.audit('session_id,enrolment_id');
create trigger follow_ups_audit after insert or update on public.follow_ups
  for each row execute function app.audit('enrolment_id,status,due_on,responsible,assigned_to');
