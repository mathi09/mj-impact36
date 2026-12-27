import { malaysianDate } from "@/domain/dates";
import type { ProgrammeFacts, Scale } from "@/domain/metrics";
import { fetchAll, must, type Db } from "./client";

export interface WaveInfo {
  id: string;
  code: string;
  kind: "baseline" | "post" | "follow_up";
  day_offset: number;
  label_en: string;
  label_ms: string;
  position: number;
  is_active: boolean;
}

export interface VersionInfo {
  id: string;
  version: number;
  status: "draft" | "published" | "retired";
  scoring: "direct" | "sum_of_items";
  direction: "higher_is_better" | "lower_is_better";
  score_min: number;
  score_max: number;
  unit_en: string;
  unit_ms: string;
  instrument: { id: string; code: string; name_en: string; name_ms: string };
}

export interface TargetInfo {
  id: string;
  label_en: string;
  label_ms: string;
  measure: "relative_gain" | "score_gain";
  operator: "more_than" | "at_least";
  threshold: number;
  goal_share: number | null;
}

export interface IndicatorInfo {
  id: string;
  code: string;
  label_en: string;
  label_ms: string;
  value_type: "currency" | "count" | "scale" | "codes";
  unit: string;
  value_min: number | null;
  value_max: number | null;
  direction: "higher_is_better" | "lower_is_better";
  needs_month: boolean;
  options: { code: string; en: string; ms: string }[];
}

export interface CohortInfo {
  id: string;
  code: string;
  name: string;
  venue: string | null;
  starts_on: string;
  ends_on: string;
  target_enrolment: number | null;
  archived_at: string | null;
}

/** Everything needed to calculate, label and check one programme. */
export interface ProgrammeData {
  facts: ProgrammeFacts;
  programme: {
    id: string;
    code: string;
    name: string;
    objectives: string | null;
    location: string | null;
    venue: string | null;
    funder_name: string | null;
    starts_on: string;
    ends_on: string;
    target_enrolment: number | null;
    instrument_id: string | null;
    archived_at: string | null;
    owner_id: string;
    owner_name: string | null;
  };
  cohorts: CohortInfo[];
  waves: WaveInfo[];
  versions: VersionInfo[];
  targets: TargetInfo[];
  indicators: IndicatorInfo[];
  /** Enrolment to participant, for staff lists and exports. Holds no names. */
  people: Map<string, { participantId: string; participantCode: string; exportCode: string; cohortId: string }>;
}

/**
 * Reads one programme as the signed-in person. Row-level security already
 * limits a coach to assigned cohorts, so the same call gives a coach figures
 * for those cohorts only. Every query also names the organisation.
 */
export async function loadProgramme(db: Db, orgId: string, programmeId: string, today = malaysianDate()): Promise<ProgrammeData> {
  const inProgramme = { organisation_id: orgId, programme_id: programmeId };
  const [programme, cohorts, waves, targets, indicators, enrolments, consents, sessions, attendance, scores, outcomes, followUps] = await Promise.all([
    db
      .from("programmes")
      .select(
        "id, code, name, objectives, location, venue, funder_name, starts_on, ends_on, target_enrolment, instrument_id, archived_at, owner_id, owner:memberships!programmes_organisation_id_owner_id_fkey(profiles(full_name))",
      )
      .eq("organisation_id", orgId)
      .eq("id", programmeId)
      .single()
      .then(must),
    db
      .from("cohorts")
      .select("id, code, name, venue, starts_on, ends_on, target_enrolment, archived_at")
      .match(inProgramme)
      .order("code")
      .then(must),
    db
      .from("programme_waves")
      .select("id, code, kind, day_offset, label_en, label_ms, position, is_active")
      .match(inProgramme)
      .order("position")
      .then(must),
    db
      .from("programme_targets")
      .select("id, label_en, label_ms, measure, operator, threshold, goal_share")
      .match(inProgramme)
      .order("position")
      .then(must),
    db
      .from("outcome_indicators")
      .select("id, code, label_en, label_ms, value_type, unit, value_min, value_max, direction, needs_month, options")
      .eq("organisation_id", orgId)
      .eq("is_active", true)
      .order("position")
      .then(must),
    fetchAll((from, to) =>
      db
        .from("enrolments")
        .select("id, cohort_id, status, export_code, participant_id, participants!inner(code, district, age_band, business_sector, business_stage)")
        .match(inProgramme)
        .neq("status", "void")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("current_consents")
        .select("participant_id, status")
        .eq("organisation_id", orgId)
        .eq("purpose", "programme_monitoring")
        .order("participant_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db.from("sessions").select("id, cohort_id, kind, status, session_date").match(inProgramme).order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("attendance")
        .select("session_id, enrolment_id, status")
        .match(inProgramme)
        .order("session_id")
        .order("enrolment_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("assessments")
        .select("enrolment_id, wave_id, instrument_version_id, state, total_score, assessed_on")
        .match(inProgramme)
        .eq("status", "finalised")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("outcome_records")
        .select("enrolment_id, wave_id, indicator_id, state, value, codes, unit, reference_month, source, asked_on")
        .match(inProgramme)
        .eq("is_current", true)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db.from("follow_ups").select("id, enrolment_id, status, due_on").match(inProgramme).order("id").range(from, to),
    ),
  ]);

  // Versions of the programme's own instrument, plus any other version that already has scores.
  const used = [...new Set(scores.map((s) => s.instrument_version_id))];
  const versionQuery = db
    .from("instrument_versions")
    .select("id, version, status, scoring, direction, score_min, score_max, unit_en, unit_ms, instrument:instruments!inner(id, code, name_en, name_ms)")
    .eq("organisation_id", orgId)
    .order("version", { ascending: false });
  const versions = must(await versionQuery).filter((v) => v.instrument.id === programme.instrument_id || used.includes(v.id));

  const permission = new Map(consents.map((c) => [c.participant_id, c.status]));
  const scales: Record<string, Scale> = {};
  for (const v of versions) scales[v.id] = { min: v.score_min, max: v.score_max, direction: v.direction };

  const facts: ProgrammeFacts = {
    today,
    cohorts: cohorts.map((c) => ({ id: c.id, code: c.code, name: c.name, startsOn: c.starts_on, endsOn: c.ends_on })),
    waves: waves.map((w) => ({ id: w.id, code: w.code, kind: w.kind, dayOffset: w.day_offset, position: w.position, isActive: w.is_active })),
    enrolments: enrolments.map((e) => ({
      enrolmentId: e.id,
      cohortId: e.cohort_id,
      status: e.status as "active" | "completed" | "withdrawn",
      permission: permission.get(e.participant_id) ?? "not_recorded",
      groups: {
        district: e.participants.district,
        ageBand: e.participants.age_band,
        businessSector: e.participants.business_sector,
        businessStage: e.participants.business_stage,
      },
    })),
    scores: scores.map((s) => ({
      enrolmentId: s.enrolment_id,
      waveId: s.wave_id,
      instrumentVersionId: s.instrument_version_id,
      state: s.state,
      score: s.total_score,
      assessedOn: s.assessed_on,
    })),
    scales,
    targets: targets.map((t) => ({ id: t.id, measure: t.measure, operator: t.operator, threshold: t.threshold, goalShare: t.goal_share })),
    sessions: sessions.map((s) => ({ id: s.id, cohortId: s.cohort_id, kind: s.kind, status: s.status, date: s.session_date })),
    attendance: attendance.map((a) => ({ sessionId: a.session_id, enrolmentId: a.enrolment_id, status: a.status })),
    indicators: indicators.map((i) => ({
      id: i.id,
      code: i.code,
      valueType: i.value_type,
      unit: i.unit,
      direction: i.direction,
      needsMonth: i.needs_month,
    })),
    outcomes: outcomes.map((o) => ({
      enrolmentId: o.enrolment_id,
      waveId: o.wave_id,
      indicatorId: o.indicator_id,
      state: o.state,
      value: o.value,
      codes: o.codes,
      unit: o.unit,
      referenceMonth: o.reference_month,
      source: o.source,
      askedOn: o.asked_on,
    })),
    followUps: followUps.map((f) => ({ id: f.id, enrolmentId: f.enrolment_id, status: f.status, dueOn: f.due_on })),
  };

  const { owner, ...details } = programme;
  return {
    facts,
    programme: { ...details, owner_name: owner?.profiles?.full_name ?? null },
    cohorts,
    waves,
    versions,
    targets,
    indicators: indicators.map((i) => ({ ...i, options: (i.options ?? []) as IndicatorInfo["options"] })),
    people: new Map(
      enrolments.map((e) => [
        e.id,
        { participantId: e.participant_id, participantCode: e.participants.code, exportCode: e.export_code, cohortId: e.cohort_id },
      ]),
    ),
  };
}

/** The version new assessments use: the newest published one of the programme's instrument. */
export function currentVersion(data: Pick<ProgrammeData, "versions" | "programme">): VersionInfo | null {
  const own = data.versions.filter((v) => v.instrument.id === data.programme.instrument_id);
  return own.find((v) => v.status === "published") ?? own.find((v) => v.status === "retired") ?? null;
}
