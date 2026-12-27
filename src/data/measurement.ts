import { fetchAll, maybe, must, type Db } from "./client";

const VERSION = "id, version, status, scoring, direction, score_min, score_max, unit_en, unit_ms";
const ITEMS = "id, position, text_en, text_ms, value_min, value_max, is_required";

/** Which responses exist, so that a cell in the overview table can open the right record. */
export async function listResponses(db: Db, orgId: string, programmeId: string, versionId: string) {
  return fetchAll((from, to) =>
    db
      .from("assessments")
      .select("id, enrolment_id, wave_id, status")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .eq("instrument_version_id", versionId)
      .in("status", ["draft", "finalised"])
      .order("id")
      .range(from, to),
  );
}

/** One enrolment with its measurement points, for the recording forms. null when this person may not see it. */
export async function loadEnrolment(db: Db, orgId: string, id: string) {
  const row = maybe(
    await db
      .from("enrolments")
      .select(
        "id, status, programme_id, cohort_id, participant_id, participants!inner(code, anonymised_at, participant_identities(full_name)), cohort:cohorts!inner(code, name, starts_on, ends_on, archived_at, programme:programmes!inner(name, instrument_id, archived_at))",
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const [waves, consent] = await Promise.all([
    db
      .from("programme_waves")
      .select("id, code, kind, day_offset, label_en, label_ms, position, is_active")
      .eq("organisation_id", orgId)
      .eq("programme_id", row.programme_id)
      .order("position")
      .then(must),
    db.from("current_consents").select("status").eq("organisation_id", orgId).eq("participant_id", row.participant_id).eq("purpose", "programme_monitoring").maybeSingle().then(maybe),
  ]);
  return {
    id: row.id,
    programmeId: row.programme_id,
    cohortId: row.cohort_id,
    participantId: row.participant_id,
    code: row.participants.code,
    name: row.participants.participant_identities[0]?.full_name ?? row.participants.code,
    cohort: row.cohort,
    programme: row.cohort.programme,
    /** Archived work and entries made by mistake can be read, not changed. */
    open: !row.cohort.archived_at && !row.cohort.programme.archived_at && row.status !== "void" && !row.participants.anonymised_at,
    permission: consent?.status ?? ("not_recorded" as const),
    waves,
  };
}
export type EnrolmentRecord = NonNullable<Awaited<ReturnType<typeof loadEnrolment>>>;

export async function loadResponses(db: Db, orgId: string, enrolmentId: string, instrumentId: string | null) {
  const [responses, versions] = await Promise.all([
    db
      .from("assessments")
      .select("id, wave_id, instrument_version_id, status, state, assessed_on, total_score, revision, assessment_items!assessment_items_organisation_id_assessment_id_fkey(item_id, state, value)")
      .eq("organisation_id", orgId)
      .eq("enrolment_id", enrolmentId)
      .in("status", ["draft", "finalised"])
      .then(must),
    db
      .from("instrument_versions")
      .select(`${VERSION}, instrument:instruments!inner(id, name_en, name_ms), instrument_items(${ITEMS})`)
      .eq("organisation_id", orgId)
      .neq("status", "draft")
      .order("version", { ascending: false })
      .then(must),
  ]);
  const used = new Set(responses.map((r) => r.instrument_version_id));
  return {
    responses,
    versions: versions
      .filter((v) => v.instrument.id === instrumentId || used.has(v.id))
      .map((v) => ({ ...v, instrument_items: v.instrument_items.sort((a, b) => a.position - b.position) })),
  };
}
export type VersionRecord = Awaited<ReturnType<typeof loadResponses>>["versions"][number];
export type ResponseRecord = Awaited<ReturnType<typeof loadResponses>>["responses"][number];

/** The versions of one assessment that can be used, newest first, with their questions. */
export async function loadUsableVersions(db: Db, orgId: string, instrumentId: string | null) {
  if (!instrumentId) return [];
  const rows = must(
    await db
      .from("instrument_versions")
      .select(`${VERSION}, instrument:instruments!inner(name_en, name_ms), instrument_items(${ITEMS})`)
      .eq("organisation_id", orgId)
      .eq("instrument_id", instrumentId)
      .neq("status", "draft")
      .order("version", { ascending: false }),
  );
  return rows.map((v) => ({ ...v, instrument_items: v.instrument_items.sort((a, b) => a.position - b.position) }));
}

/** One response with its questions and every earlier revision. */
export async function loadResponse(db: Db, orgId: string, id: string) {
  const row = maybe(
    await db
      .from("assessments")
      .select(
        `id, enrolment_id, wave_id, instrument_version_id, status, wave:programme_waves!inner(code, label_en, label_ms), version:instrument_versions!inner(${VERSION}, instrument:instruments!inner(name_en, name_ms), instrument_items(${ITEMS}))`,
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const revisions = must(
    await db
      .from("assessments")
      .select("id, status, state, assessed_on, total_score, revision, correction_reason, recorded_at, recorder:profiles(full_name), assessment_items!assessment_items_organisation_id_assessment_id_fkey(item_id, state, value)")
      .eq("organisation_id", orgId)
      .eq("enrolment_id", row.enrolment_id)
      .eq("wave_id", row.wave_id)
      .eq("instrument_version_id", row.instrument_version_id)
      .order("revision", { ascending: false }),
  );
  return { ...row, version: { ...row.version, instrument_items: row.version.instrument_items.sort((a, b) => a.position - b.position) }, revisions };
}

export async function loadIndicators(db: Db, orgId: string) {
  const rows = must(
    await db
      .from("outcome_indicators")
      .select("id, code, label_en, label_ms, value_type, unit, value_min, value_max, direction, needs_month, options, is_active, position")
      .eq("organisation_id", orgId)
      .order("position")
      .order("code"),
  );
  return rows.map((r) => ({ ...r, options: (r.options ?? []) as { code: string; en: string; ms: string }[] }));
}
export type IndicatorRecord = Awaited<ReturnType<typeof loadIndicators>>[number];

export async function loadOutcomeRecords(db: Db, orgId: string, enrolmentId: string) {
  return must(
    await db
      .from("outcome_records")
      .select("id, wave_id, indicator_id, state, value, codes, unit, reference_month, source, evidence_note, asked_on, revision, is_current, correction_reason, recorded_at, recorder:profiles(full_name)")
      .eq("organisation_id", orgId)
      .eq("enrolment_id", enrolmentId)
      .order("revision", { ascending: false }),
  );
}
export type OutcomeRecord = Awaited<ReturnType<typeof loadOutcomeRecords>>[number];

export async function listInstruments(db: Db, orgId: string) {
  const [instruments, programmes] = await Promise.all([
    db
      .from("instruments")
      .select(`id, code, name_en, name_ms, instrument_versions(${VERSION}, published_at)`)
      .eq("organisation_id", orgId)
      .order("code")
      .then(must),
    db.from("programmes").select("id, name, instrument_id").eq("organisation_id", orgId).is("archived_at", null).order("name").then(must),
  ]);
  return instruments.map((i) => ({
    ...i,
    instrument_versions: i.instrument_versions.sort((a, b) => b.version - a.version),
    programmes: programmes.filter((p) => p.instrument_id === i.id),
  }));
}

export async function loadVersion(db: Db, orgId: string, id: string) {
  const row = maybe(
    await db
      .from("instrument_versions")
      .select(`${VERSION}, published_at, instrument_id, instrument:instruments!inner(id, code, name_en, name_ms), instrument_items(${ITEMS})`)
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const { count, error } = await db.from("assessments").select("id", { count: "exact", head: true }).eq("organisation_id", orgId).eq("instrument_version_id", id);
  if (error) must({ data: null, error });
  return { ...row, instrument_items: row.instrument_items.sort((a, b) => a.position - b.position), responses: count ?? 0 };
}
