import type { ConsentPurpose } from "@/domain/options";
import type { PermissionStatus } from "@/domain/metrics";
import { fetchAll, maybe, must, type Db } from "./client";

/** Names by enrolment. Kept apart from scores, which are loaded without names. */
export async function loadNames(db: Db, orgId: string, programmeId: string): Promise<Map<string, string>> {
  const rows = await fetchAll((from, to) =>
    db
      .from("enrolments")
      .select("id, participants!inner(participant_identities(full_name))")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .neq("status", "void")
      .order("id")
      .range(from, to),
  );
  return new Map(rows.map((r) => [r.id, r.participants.participant_identities[0]?.full_name ?? ""]));
}

export interface OpenAction {
  id: string;
  enrolmentId: string;
  action: string;
  dueOn: string;
}

/** The next open action for each enrolment. */
export async function loadNextActions(db: Db, orgId: string, programmeId: string): Promise<Map<string, OpenAction>> {
  const rows = await fetchAll((from, to) =>
    db
      .from("follow_ups")
      .select("id, enrolment_id, action_agreed, due_on")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .in("status", ["open", "in_progress"])
      .order("due_on")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const next = new Map<string, OpenAction>();
  for (const r of rows) if (!next.has(r.enrolment_id)) next.set(r.enrolment_id, { id: r.id, enrolmentId: r.enrolment_id, action: r.action_agreed, dueOn: r.due_on });
  return next;
}

export interface NoticeText {
  purpose: ConsentPurpose;
  version: number;
  body_en: string;
  body_ms: string;
}

export async function loadNotices(db: Db, orgId: string): Promise<NoticeText[]> {
  const rows = must(await db.from("consent_notices").select("purpose, version, body_en, body_ms").eq("organisation_id", orgId).order("version", { ascending: false }));
  return rows.filter((r, i) => rows.findIndex((x) => x.purpose === r.purpose) === i);
}

export async function loadDistricts(db: Db, orgId: string): Promise<string[]> {
  return must(await db.from("organisations").select("location_options").eq("id", orgId).single()).location_options;
}

const WAVE = "wave:programme_waves(label_en, label_ms, kind, position)";

/** One person with everything this user may see. null when there is no such record for them. */
export async function loadParticipant(db: Db, orgId: string, id: string) {
  const person = maybe(
    await db
      .from("participants")
      .select(
        "id, code, district, age_band, business_sector, business_stage, preferred_language, anonymised_at, participant_identities(full_name, registration_ref), participant_contacts(phone)",
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!person) return null;

  const [consents, enrolments] = await Promise.all([
    db
      .from("consent_records")
      .select("id, purpose, status, recorded_on, note, notice:consent_notices(version), recorder:profiles(full_name)")
      .eq("organisation_id", orgId)
      .eq("participant_id", id)
      .order("seq", { ascending: false })
      .then(must),
    db
      .from("enrolments")
      .select(
        "id, status, enrolled_on, ended_on, end_reason, programme_id, cohort_id, cohort:cohorts(code, name, archived_at, programme:programmes(code, name, archived_at, starts_on))",
      )
      .eq("organisation_id", orgId)
      .eq("participant_id", id)
      .order("enrolled_on", { ascending: false })
      .then(must),
  ]);
  const ids = enrolments.map((e) => e.id);
  const mine = { column: "enrolment_id" as const, ids: ids.length ? ids : ["00000000-0000-0000-0000-000000000000"] };

  const [assessments, attendance, notes, followUps, outcomes, transfers] = await Promise.all([
    db
      .from("assessments")
      .select(
        `id, enrolment_id, wave_id, status, state, assessed_on, total_score, revision, supersedes_id, correction_reason, finalised_at, ${WAVE}, version:instrument_versions(id, version, score_min, score_max, direction, unit_en, unit_ms, instrument:instruments(name_en, name_ms))`,
      )
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .in("status", ["finalised", "superseded"])
      .order("finalised_at", { ascending: false })
      .then(must),
    db
      .from("attendance")
      .select("id, enrolment_id, status, session:sessions(id, title, kind, session_date, status)")
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .neq("status", "unmarked")
      .then(must),
    db
      .from("coaching_notes")
      .select("id, enrolment_id, note, author_id, updated_at, session:sessions(id, title, session_date), author:profiles(full_name)")
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .then(must),
    db
      .from("follow_ups")
      .select("id, enrolment_id, challenge, action_agreed, due_on, status, result, completed_at, created_at")
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .order("due_on")
      .then(must),
    db
      .from("outcome_records")
      .select(`id, enrolment_id, wave_id, recorded_at, asked_on, state, ${WAVE}`)
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .eq("is_current", true)
      .then(must),
    db
      .from("enrolment_transfers")
      .select(
        "id, enrolment_id, reason, transferred_on, from:cohorts!enrolment_transfers_organisation_id_programme_id_from_coho_fkey(code), to:cohorts!enrolment_transfers_organisation_id_programme_id_to_cohort_fkey(code)",
      )
      .eq("organisation_id", orgId)
      .in(mine.column, mine.ids)
      .then(must),
  ]);

  const identity = person.participant_identities[0];
  return {
    id: person.id,
    code: person.code,
    name: identity?.full_name ?? null,
    registrationRef: identity?.registration_ref ?? null,
    phone: person.participant_contacts[0]?.phone ?? null,
    district: person.district,
    ageBand: person.age_band,
    businessSector: person.business_sector,
    businessStage: person.business_stage,
    preferredLanguage: person.preferred_language,
    anonymisedAt: person.anonymised_at,
    consents,
    enrolments,
    assessments,
    attendance,
    notes,
    followUps,
    outcomes,
    transfers,
  };
}

export type ParticipantRecord = NonNullable<Awaited<ReturnType<typeof loadParticipant>>>;

/** Latest answer for a purpose. No record counts as not given. */
export const permissionOf = (consents: { purpose: ConsentPurpose; status: Exclude<PermissionStatus, "not_recorded"> }[], purpose: ConsentPurpose): PermissionStatus =>
  consents.find((c) => c.purpose === purpose)?.status ?? "not_recorded";
