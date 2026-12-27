import { addDays, malaysianDate } from "@/domain/dates";
import { fetchAll, maybe, must, type Db } from "./client";

const FACILITATOR = "facilitator_name, facilitator:memberships!sessions_organisation_id_facilitator_id_fkey(profiles(full_name))";
const COLUMNS = `id, kind, format, title, session_date, starts_at, ends_at, mode, venue, status, report_submitted_at, cohort_id, programme_id, ${FACILITATOR}, cohort:cohorts(code, name), attendance(status)`;

export interface SessionRow {
  id: string;
  kind: "training" | "coaching";
  format: "group" | "individual";
  title: string;
  date: string;
  startsAt: string | null;
  endsAt: string | null;
  mode: "in_person" | "online";
  venue: string | null;
  status: "scheduled" | "delivered" | "cancelled";
  reportSubmittedAt: string | null;
  cohortId: string;
  cohortCode: string;
  facilitator: string;
  marks: Record<"present" | "absent" | "excused" | "unmarked", number>;
}

export interface SessionFilter {
  programmeId?: string;
  cohortId?: string;
  kind?: "training" | "coaching";
  from?: string;
  to?: string;
  /** Only coaching sessions that have taken place and still lack a submitted report. */
  outstanding?: boolean;
  newestFirst?: boolean;
}

export async function listSessions(db: Db, orgId: string, filter: SessionFilter): Promise<SessionRow[]> {
  const rows = await fetchAll((from, to) => {
    let query = db.from("sessions").select(COLUMNS).eq("organisation_id", orgId);
    if (filter.programmeId) query = query.eq("programme_id", filter.programmeId);
    if (filter.cohortId) query = query.eq("cohort_id", filter.cohortId);
    if (filter.kind) query = query.eq("kind", filter.kind);
    if (filter.from) query = query.gte("session_date", filter.from);
    if (filter.to) query = query.lte("session_date", filter.to);
    if (filter.outstanding) query = query.eq("kind", "coaching").neq("status", "cancelled").is("report_submitted_at", null).lte("session_date", malaysianDate());
    return query
      .order("session_date", { ascending: !filter.newestFirst })
      .order("starts_at", { nullsFirst: false })
      .order("id")
      .range(from, to);
  });
  return rows.map((s) => {
    const marks = { present: 0, absent: 0, excused: 0, unmarked: 0 };
    for (const a of s.attendance) marks[a.status] += 1;
    return {
      id: s.id,
      kind: s.kind,
      format: s.format,
      title: s.title,
      date: s.session_date,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      mode: s.mode,
      venue: s.venue,
      status: s.status,
      reportSubmittedAt: s.report_submitted_at,
      cohortId: s.cohort_id,
      cohortCode: s.cohort.code,
      facilitator: s.facilitator?.profiles?.full_name ?? s.facilitator_name ?? "",
      marks,
    };
  });
}

/** One session with its list, private notes this person may read, and the actions agreed in it. */
export async function loadSession(db: Db, orgId: string, id: string, { withNotes = true } = {}) {
  const session = maybe(
    await db
      .from("sessions")
      .select(
        `id, kind, format, title, objectives, session_date, starts_at, ends_at, mode, venue, online_link, status, shared_summary, report_submitted_at, programme_id, cohort_id, facilitator_id, ${FACILITATOR}, submitter:profiles!sessions_report_submitted_by_fkey(full_name), cohort:cohorts(code, name, archived_at, programme:programmes(name, code, archived_at))`,
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!session) return null;
  const scope = { organisation_id: orgId, session_id: id };
  const [attendance, notes, followUps] = await Promise.all([
    db
      .from("attendance")
      .select("id, enrolment_id, status, enrolment:enrolments!inner(status, participant_id, participants!inner(code, participant_identities(full_name)))")
      .match(scope)
      .then(must),
    withNotes ? db.from("coaching_notes").select("id, enrolment_id, note, author_id, updated_at, author:profiles(full_name)").match(scope).order("updated_at").then(must) : [],
    db
      .from("follow_ups")
      .select(
        "id, enrolment_id, challenge, action_agreed, responsible, due_on, status, result, assignee:memberships!follow_ups_organisation_id_assigned_to_fkey(profiles(full_name))",
      )
      .match(scope)
      .order("due_on")
      .then(must),
  ]);
  const participantIds = attendance.map((a) => a.enrolment.participant_id);
  const consents = participantIds.length
    ? must(await db.from("current_consents").select("participant_id, status").eq("organisation_id", orgId).eq("purpose", "programme_monitoring").in("participant_id", participantIds))
    : [];
  const granted = new Set(consents.filter((c) => c.status === "granted").map((c) => c.participant_id));
  const { facilitator, facilitator_name, ...rest } = session;
  return {
    ...rest,
    programme: session.cohort.programme,
    facilitatorName: facilitator?.profiles?.full_name ?? facilitator_name ?? "",
    outsideName: facilitator_name,
    roster: attendance
      .filter((a) => a.enrolment.status !== "void")
      .map((a) => ({
        enrolmentId: a.enrolment_id,
        participantId: a.enrolment.participant_id,
        code: a.enrolment.participants.code,
        name: a.enrolment.participants.participant_identities[0]?.full_name ?? a.enrolment.participants.code,
        status: a.status,
        permitted: granted.has(a.enrolment.participant_id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    notes,
    followUps: followUps.map(({ assignee, ...f }) => ({ ...f, assigneeName: assignee?.profiles?.full_name ?? "" })),
  };
}

export type SessionRecord = NonNullable<Awaited<ReturnType<typeof loadSession>>>;

export interface RosterChoice {
  enrolmentId: string;
  cohortId: string;
  name: string;
  code: string;
}

/** People who can be chosen for a session, an assessment or an action. */
export async function loadRoster(db: Db, orgId: string, programmeId: string): Promise<RosterChoice[]> {
  const rows = await fetchAll((from, to) =>
    db
      .from("enrolments")
      .select("id, cohort_id, participants!inner(code, participant_identities(full_name))")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .in("status", ["active", "completed"])
      .order("id")
      .range(from, to),
  );
  return rows
    .map((r) => ({ enrolmentId: r.id, cohortId: r.cohort_id, code: r.participants.code, name: r.participants.participant_identities[0]?.full_name ?? r.participants.code }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type DueGroup = "overdue" | "today" | "week" | "later" | "completed" | "open";

export interface FollowUpRow {
  id: string;
  action: string;
  challenge: string;
  dueOn: string;
  status: "open" | "in_progress" | "completed" | "cancelled";
  completedAt: string | null;
  result: string | null;
  assignedTo: string;
  assigneeName: string;
  cohortCode: string;
  participantId: string;
  participantCode: string;
  participantName: string;
  phone: string | null;
}

const FOLLOW_UP =
  "id, action_agreed, challenge, due_on, status, completed_at, result, assigned_to, assignee:memberships!follow_ups_organisation_id_assigned_to_fkey(profiles(full_name)), enrolment:enrolments!inner(participant_id, cohort_id, cohort:cohorts!inner(code), participants!inner(code, participant_identities(full_name), participant_contacts(phone)))";

export async function listFollowUps(
  db: Db,
  orgId: string,
  filter: { programmeId?: string; cohortId?: string; assignedTo?: string; group?: DueGroup; today?: string },
): Promise<FollowUpRow[]> {
  const today = filter.today ?? malaysianDate();
  const rows = await fetchAll((from, to) => {
    let query = db.from("follow_ups").select(FOLLOW_UP).eq("organisation_id", orgId);
    if (filter.programmeId) query = query.eq("programme_id", filter.programmeId);
    if (filter.cohortId) query = query.eq("enrolment.cohort_id", filter.cohortId);
    if (filter.assignedTo) query = query.eq("assigned_to", filter.assignedTo);
    if (filter.group === "completed") query = query.eq("status", "completed").order("completed_at", { ascending: false });
    else {
      query = query.in("status", ["open", "in_progress"]);
      if (filter.group === "overdue") query = query.lt("due_on", today);
      if (filter.group === "today") query = query.eq("due_on", today);
      if (filter.group === "week") query = query.gt("due_on", today).lte("due_on", addDays(today, 7));
      if (filter.group === "later") query = query.gt("due_on", addDays(today, 7));
    }
    return query.order("due_on").order("created_at").order("id").range(from, to);
  });
  return rows.map((f) => ({
    id: f.id,
    action: f.action_agreed,
    challenge: f.challenge,
    dueOn: f.due_on,
    status: f.status,
    completedAt: f.completed_at,
    result: f.result,
    assignedTo: f.assigned_to,
    assigneeName: f.assignee?.profiles?.full_name ?? "",
    cohortCode: f.enrolment.cohort.code,
    participantId: f.enrolment.participant_id,
    participantCode: f.enrolment.participants.code,
    participantName: f.enrolment.participants.participant_identities[0]?.full_name ?? f.enrolment.participants.code,
    phone: f.enrolment.participants.participant_contacts[0]?.phone ?? null,
  }));
}

export async function loadFollowUp(db: Db, orgId: string, id: string) {
  const row = maybe(
    await db
      .from("follow_ups")
      .select(
        "id, enrolment_id, challenge, action_agreed, responsible, due_on, status, progress, result, evidence_ref, completed_at, created_at, assigned_to, previous_id, programme_id, assignee:memberships!follow_ups_organisation_id_assigned_to_fkey(profiles(full_name)), session:sessions(id, title, session_date), enrolment:enrolments!inner(status, participant_id, cohort_id, cohort:cohorts!inner(code, name, archived_at, programme:programmes!inner(name, archived_at)), participants!inner(code, participant_identities(full_name), participant_contacts(phone)))",
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const [previous, next] = await Promise.all([
    row.previous_id
      ? db.from("follow_ups").select("id, action_agreed, result, completed_at").eq("organisation_id", orgId).eq("id", row.previous_id).maybeSingle().then(maybe)
      : null,
    db.from("follow_ups").select("id, action_agreed, due_on").eq("organisation_id", orgId).eq("previous_id", id).order("created_at").then(must),
  ]);
  return { ...row, previous, next: next[0] ?? null };
}
