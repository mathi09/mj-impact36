import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type Db } from "@/data/client";
import { addDays, malaysianDate } from "@/domain/dates";
import { sha256 } from "@/lib/tokens";
import { anonymous } from "../../scripts/lib/local";
import { answer, approve, createWorkspace, draftReport, enrol, score, stored, type Workspace } from "../helpers/workspace";

/** Who may read and change what, checked against the database itself and not through the screens. */
let ws: Workspace;
let other: Workspace;
let a: { participantId: string; enrolmentId: string };
let b: { participantId: string; enrolmentId: string };
let ids: { training: string; coaching: string; followUp: string; assessment: string; draft: string; approved: string; share: string; exported: string; batch: string; row: string; invitation: string; instrument: string; quiz: string };
const today = malaysianDate();

beforeAll(async () => {
  [ws, other] = await Promise.all([createWorkspace("Akses"), createWorkspace("Jiran")]);
  a = await enrol(ws, ws.cohortA, "Aminah binti Ujian", { phone: "+60123456701", reference: "AKS-1" });
  b = await enrol(ws, ws.cohortB, "Balqis binti Ujian", { phone: "+60123456702", reference: "AKS-2" });
  const manager = ws.manager.db;
  const training = must(await manager.rpc("create_session", { p_cohort: ws.cohortA, p_kind: "training", p_title: "Kelas ujian", p_session_date: addDays(today, -10), p_facilitator_name: "Penceramah Ujian" }));
  const coaching = must(
    await ws.coachA.db.rpc("create_session", {
      p_cohort: ws.cohortA,
      p_kind: "coaching",
      p_format: "individual",
      p_title: "Lawatan ujian",
      p_session_date: addDays(today, -5),
      p_facilitator: ws.coachA.id,
      p_enrolments: [a.enrolmentId],
    }),
  );
  maybe(await ws.coachA.db.rpc("mark_attendance", { p_session: training, p_marks: [{ enrolment_id: a.enrolmentId, status: "present" }] }));
  must(
    await ws.coachA.db
      .from("coaching_notes")
      .insert({ organisation_id: ws.orgId, programme_id: ws.programmeId, session_id: coaching, enrolment_id: a.enrolmentId, note: "Catatan peribadi ujian" })
      .select("id"),
  );
  const followUp = must(await ws.coachA.db.rpc("create_follow_up", { p_enrolment: a.enrolmentId, p_challenge: "Cabaran ujian", p_action: "Tindakan ujian", p_due_on: today }));
  await score(ws, a.enrolmentId, "baseline", 4, -40);
  const assessment = await score(ws, a.enrolmentId, "post", 8);
  await Promise.all([score(ws, b.enrolmentId, "baseline", 5, -40), score(ws, b.enrolmentId, "post", 9)]);
  const indicators = must(await manager.from("outcome_indicators").select("id, code").eq("organisation_id", ws.orgId));
  maybe(
    await manager.rpc("save_outcomes", {
      p_enrolment: a.enrolmentId,
      p_wave: ws.waves.baseline!,
      p_values: [{ indicator_id: indicators.find((i) => i.code === "digital_practices")!.id, state: "recorded", value: 3, source: "self_reported", asked_on: addDays(today, -40) }],
    }),
  );
  maybe(await manager.rpc("transfer_enrolment", { p_enrolment: b.enrolmentId, p_to_cohort: ws.cohortA, p_reason: "Ujian pindah" }));
  maybe(await manager.rpc("transfer_enrolment", { p_enrolment: b.enrolmentId, p_to_cohort: ws.cohortB, p_reason: "Ujian pindah balik" }));
  must(
    await manager
      .from("programme_targets")
      .insert({ organisation_id: ws.orgId, programme_id: ws.programmeId, label_en: "Test", label_ms: "Ujian", measure: "score_gain", operator: "at_least", threshold: 1 })
      .select("id"),
  );
  const approved = await draftReport(ws, { title: "Laporan diluluskan" });
  await approve(ws, approved);
  maybe(await ws.admin.db.rpc("share_report", { p_report: approved, p_viewer: ws.funder.id }));
  const draft = await draftReport(ws, { title: "Laporan draf" });
  const exported = must(
    await manager.rpc("log_export", {
      p_programme: ws.programmeId,
      p_purpose: "monitoring",
      p_layout: "long",
      p_language: "en",
      p_filters: {},
      p_formula_version: "1.0.0",
      p_row_count: 1,
      p_file_hash: sha256("ujian"),
      p_enrolments: [a.enrolmentId],
    }),
  );
  const batch = must(
    await manager.rpc("stage_import", {
      p_cohort: ws.cohortA,
      p_file_name: "ujian.csv",
      p_file_hash: sha256("fail"),
      p_mapping: {},
      p_rows: [
        { row_number: 2, fingerprint: sha256("baris"), data: { full_name: "Calon Import Ujian" }, errors: [] },
        { row_number: 3, fingerprint: sha256("baris kedua"), data: { full_name: "Aminah binti Ujian", phone: "+60123456701" }, errors: [] },
      ],
    }),
  );
  const invitation = must(await ws.admin.db.rpc("create_invitation", { p_org: ws.orgId, p_email: `tunggu.${ws.tag}@ujian.example`, p_role: "coach", p_token_hash: sha256(`token-${ws.tag}`) }));
  // A questionnaire with items, so that no table stays empty.
  const instrument = must(await ws.admin.db.rpc("create_instrument", { p_org: ws.orgId, p_code: "KUIZ", p_name_en: "Quiz", p_name_ms: "Kuiz" }));
  const { id: quiz } = must(await ws.admin.db.from("instrument_versions").select("id").eq("instrument_id", instrument).single());
  maybe(
    await ws.admin.db.rpc("save_instrument_version", {
      p_version: quiz,
      p_scoring: "sum_of_items",
      p_direction: "higher_is_better",
      p_score_min: 0,
      p_score_max: 1,
      p_unit_en: "points",
      p_unit_ms: "mata",
      p_items: [{ text_en: "Do you use a business account?", text_ms: "Adakah anda menggunakan akaun perniagaan?", value_min: 0, value_max: 1, is_required: true }],
    }),
  );
  maybe(await ws.admin.db.rpc("publish_instrument_version", { p_version: quiz }));
  const { id: item } = must(await manager.from("instrument_items").select("id").eq("instrument_version_id", quiz).single());
  must(
    await manager.rpc("save_assessment", {
      p_enrolment: a.enrolmentId,
      p_wave: ws.waves.baseline!,
      p_version: quiz,
      p_assessed_on: addDays(today, -40),
      p_items: [{ item_id: item, state: "recorded", value: 1 }],
    }),
  );
  // A file with one answer, so that the history of such files is not empty.
  const file = { p_programme: ws.programmeId, p_wave: ws.waves.fu30!, p_rows: [{ row: 2, code: "UJ-0001", assessment: { state: "recorded", assessed_on: today, score: 6 } }], p_file_name: "jawapan.csv", p_file_hash: sha256("jawapan"), p_version: ws.versionId };
  const { check } = must(await manager.rpc("import_answers", file)) as { check: string };
  expect(must(await manager.rpc("import_answers", { ...file, p_check: check }))).toMatchObject({ saved: true, scores: 1 });
  // Who opened a participant, and a decision to keep somebody's details.
  must(await ws.admin.db.from("organisations").update({ record_reading: true }).eq("id", ws.orgId).select("id"));
  maybe(await ws.coachA.db.rpc("log_reading", { p_participant: a.participantId }));
  maybe(await ws.admin.db.rpc("set_retention_hold", { p_participant: b.participantId, p_until: addDays(today, 30), p_reason: "Tuntutan ujian" }));
  const [share, row] = await Promise.all([
    ws.admin.db.from("report_shares").select("id").eq("report_id", approved).single().then(must),
    manager.from("import_rows").select("id").eq("batch_id", batch).eq("row_number", 2).single().then(must),
  ]);
  ids = { training, coaching, followUp, assessment, draft, approved, share: share.id, exported, batch, row: row.id, invitation, instrument, quiz };
});

const tables = async () =>
  (await stored<{ table_name: string }>("select table_name from information_schema.columns where table_schema = 'public' and column_name = 'organisation_id' order by 1")).map((r) => r.table_name);

/** Rows of the first organisation that this person can read, by table. A refusal counts as none. */
async function visible(db: Db, names: string[]): Promise<Record<string, number>> {
  const counts = await Promise.all(
    names.map(async (name) => {
      const { count, error } = await db.from(name as "participants").select("organisation_id", { count: "exact", head: true }).eq("organisation_id", ws.orgId);
      return [name, error ? 0 : (count ?? 0)] as const;
    }),
  );
  return Object.fromEntries(counts.filter(([, n]) => n > 0));
}

/** Every workflow function, called with records of the first organisation. */
const calls = (db: Db): Record<string, PromiseLike<{ error: { message: string; code?: string } | null }>> => ({
  enrol_participant: db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Penceroboh Ujian" }),
  find_participant_matches: db.rpc("find_participant_matches", { p_org: ws.orgId, p_full_name: "Aminah binti Ujian" }),
  record_consent: db.rpc("record_consent", { p_participant: a.participantId, p_purpose: "research_use", p_status: "withdrawn", p_recorded_on: today }),
  transfer_enrolment: db.rpc("transfer_enrolment", { p_enrolment: a.enrolmentId, p_to_cohort: ws.cohortB, p_reason: "x" }),
  set_enrolment_status: db.rpc("set_enrolment_status", { p_enrolment: a.enrolmentId, p_status: "withdrawn", p_reason: "x" }),
  stage_import: db.rpc("stage_import", { p_cohort: ws.cohortA, p_file_name: "x.csv", p_file_hash: sha256("x"), p_mapping: {}, p_rows: [{ row_number: 2, fingerprint: "x", data: {}, errors: [] }] }),
  decide_import_row: db.rpc("decide_import_row", { p_row: ids.row, p_decision: "skip" }),
  commit_import: db.rpc("commit_import", { p_batch: ids.batch }),
  discard_import: db.rpc("discard_import", { p_batch: ids.batch }),
  import_answers: db.rpc("import_answers", { p_programme: ws.programmeId, p_wave: ws.waves.post!, p_rows: [{ row: 2, code: "UJ-0001", assessment: { state: "recorded", assessed_on: today, score: 1 } }], p_file_name: "x.csv", p_file_hash: sha256("x"), p_version: ws.versionId }),
  create_session: db.rpc("create_session", { p_cohort: ws.cohortA, p_kind: "coaching", p_title: "Cubaan", p_session_date: today, p_facilitator_name: "Penceroboh" }),
  mark_attendance: db.rpc("mark_attendance", { p_session: ids.training, p_marks: [{ enrolment_id: a.enrolmentId, status: "absent" }], p_reason: "x" }),
  save_coaching_summary: db.rpc("save_coaching_summary", { p_session: ids.coaching, p_summary: "x", p_submit: true }),
  create_follow_up: db.rpc("create_follow_up", { p_enrolment: a.enrolmentId, p_challenge: "abc", p_action: "abc", p_due_on: today }),
  update_follow_up: db.rpc("update_follow_up", { p_follow_up: ids.followUp, p_status: "completed", p_result: "x" }),
  reassign_follow_up: db.rpc("reassign_follow_up", { p_follow_up: ids.followUp, p_assigned_to: ws.manager.id }),
  save_assessment: db.rpc("save_assessment", { p_enrolment: a.enrolmentId, p_wave: ws.waves.post!, p_version: ws.versionId, p_assessed_on: today, p_score: 1, p_reason: "x" }),
  save_outcomes: db.rpc("save_outcomes", { p_enrolment: a.enrolmentId, p_wave: ws.waves.post!, p_values: [] }),
  submit_report: db.rpc("submit_report", { p_report: ids.draft }),
  return_report: db.rpc("return_report", { p_report: ids.draft, p_note: "x" }),
  revoke_report: db.rpc("revoke_report", { p_report: ids.approved, p_reason: "x" }),
  resolve_report_review: db.rpc("resolve_report_review", { p_report: ids.approved, p_note: "x" }),
  new_report_version: db.rpc("new_report_version", { p_report: ids.approved }),
  share_report: db.rpc("share_report", { p_report: ids.approved, p_viewer: ws.funder.id }),
  stop_sharing: db.rpc("stop_sharing", { p_share: ids.share }),
  log_export: db.rpc("log_export", {
    p_programme: ws.programmeId,
    p_purpose: "monitoring",
    p_layout: "long",
    p_language: "en",
    p_filters: {},
    p_formula_version: "1.0.0",
    p_row_count: 1,
    p_file_hash: sha256("x"),
    p_enrolments: [a.enrolmentId],
  }),
  resolve_export_review: db.rpc("resolve_export_review", { p_export: ids.exported, p_note: "x" }),
  create_invitation: db.rpc("create_invitation", { p_org: ws.orgId, p_email: `cubaan.${ws.tag}@ujian.example`, p_role: "org_admin", p_token_hash: sha256("cubaan") }),
  revoke_invitation: db.rpc("revoke_invitation", { p_invitation: ids.invitation }),
  set_member: db.rpc("set_member", { p_org: ws.orgId, p_user: ws.coachA.id, p_role: "org_admin", p_status: "active" }),
  publish_consent_notice: db.rpc("publish_consent_notice", { p_org: ws.orgId, p_purpose: "photographs", p_body_en: "Long enough text", p_body_ms: "Teks yang cukup panjang" }),
  create_instrument: db.rpc("create_instrument", { p_org: ws.orgId, p_code: "CUBAAN", p_name_en: "Attempt", p_name_ms: "Cubaan" }),
  new_instrument_version: db.rpc("new_instrument_version", { p_instrument: ids.instrument }),
  save_instrument_version: db.rpc("save_instrument_version", { p_version: ids.quiz, p_scoring: "direct", p_direction: "higher_is_better", p_score_min: 0, p_score_max: 1, p_unit_en: "x", p_unit_ms: "x" }),
  publish_instrument_version: db.rpc("publish_instrument_version", { p_version: ids.quiz }),
  retire_instrument_version: db.rpc("retire_instrument_version", { p_version: ws.versionId, p_retired: true }),
  create_indicator: db.rpc("create_indicator", { p_org: ws.orgId, p_code: "cubaan", p_label_en: "Attempt", p_label_ms: "Cubaan", p_type: "count", p_unit: "x" }),
  retention_due: db.rpc("retention_due", { p_org: ws.orgId }),
  retention_calendar: db.rpc("retention_calendar", { p_org: ws.orgId }),
  anonymise_participant: db.rpc("anonymise_participant", { p_participant: a.participantId, p_reason: "x" }),
  set_retention_hold: db.rpc("set_retention_hold", { p_participant: a.participantId, p_until: addDays(today, 400), p_reason: "Cubaan" }),
  end_retention_hold: db.rpc("end_retention_hold", { p_participant: b.participantId }),
  log_reading: db.rpc("log_reading", { p_participant: a.participantId }),
  archive_organisation: db.rpc("archive_organisation", { p_org: ws.orgId, p_archived: true }),
  member_two_step: db.rpc("member_two_step", { p_org: ws.orgId }),
  set_platform_two_step: db.rpc("set_platform_two_step", { p_must: true }),
  last_backup: db.rpc("last_backup"),
});

const allowedOf = async (db: Db): Promise<string[]> => {
  const results = await Promise.all(Object.entries(calls(db)).map(async ([name, call]) => [name, await answer(call)] as const));
  return results.filter(([, result]) => result !== "42501").map(([name, result]) => `${name}: ${result}`);
};

/** A fingerprint of everything the first organisation holds. */
const fingerprint = async (): Promise<string> => {
  const names = (await tables()).filter((name) => name !== "current_consents");
  const [row] = await stored<{ print: string }>(
    `select md5(string_agg(part, '|' order by part)) as print from (${names.map((n) => `select '${n}' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as part from public.${n} t where organisation_id = $1`).join(" union all ")}) x`,
    [ws.orgId],
  );
  return row!.print;
};

describe("people of another organisation", () => {
  it("start from a workspace that holds records in every table", async () => {
    const names = await tables();
    const counts = await stored<{ name: string; n: number }>(names.map((n) => `select '${n}' as name, count(*)::int as n from public.${n} where organisation_id = $1`).join(" union all "), [ws.orgId]);
    expect(counts.filter((c) => c.n === 0).map((c) => c.name)).toEqual([]);
    expect(names.length).toBeGreaterThan(35);
  });

  it("read nothing, whatever their role", async () => {
    const names = await tables();
    for (const person of [other.admin, other.manager, other.coachA, other.funder]) {
      expect(await visible(person.db, names), person.email).toEqual({});
    }
    const organisation = await other.admin.db.from("organisations").select("id").eq("id", ws.orgId);
    expect(organisation.data).toEqual([]);
    expect((await other.admin.db.from("profiles").select("user_id").eq("user_id", ws.coachA.id)).data).toEqual([]);
  });

  it("change nothing by knowing an ID", async () => {
    const before = await fingerprint();
    for (const person of [other.admin, other.manager, other.coachA, other.funder]) {
      expect(await allowedOf(person.db), person.email).toEqual([]);
    }
    const direct = await Promise.all([
      other.manager.db.from("participants").update({ district: "Yan" }).eq("id", a.participantId).select("id"),
      other.manager.db.from("participant_identities").update({ full_name: "Nama Lain" }).eq("participant_id", a.participantId).select("participant_id"),
      other.manager.db.from("participant_contacts").delete().eq("participant_id", a.participantId).select("participant_id"),
      other.manager.db.from("programmes").update({ name: "Nama Lain" }).eq("id", ws.programmeId).select("id"),
      other.manager.db.from("cohorts").update({ name: "Nama Lain" }).eq("id", ws.cohortA).select("id"),
      other.manager.db.from("sessions").update({ title: "Nama Lain" }).eq("id", ids.training).select("id"),
      other.manager.db.from("reports").update({ title: "Nama Lain" }).eq("id", ids.draft).select("id"),
      other.admin.db.from("organisations").update({ name: "Nama Lain" }).eq("id", ws.orgId).select("id"),
      other.admin.db.from("outcome_indicators").update({ is_active: false }).eq("organisation_id", ws.orgId).select("id"),
      other.manager.db.from("programme_targets").delete().eq("programme_id", ws.programmeId).select("id"),
    ]);
    for (const result of direct) expect(result.data ?? []).toEqual([]);
    expect(await fingerprint()).toBe(before);
  });
});

describe("visitors without an account", () => {
  it("can neither read a table nor call a function", async () => {
    const db = anonymous();
    expect(await visible(db, await tables())).toEqual({});
    expect(await allowedOf(db)).toEqual([]);
    expect(await answer(db.from("organisations").select("id"))).toBe("42501");
  });
});

describe("a coach", () => {
  it("sees assigned cohorts only", async () => {
    const read = async (db: Db) => ({
      cohorts: must(await db.from("cohorts").select("id")).map((r) => r.id),
      participants: must(await db.from("participants").select("id")).map((r) => r.id),
      names: must(await db.from("participant_identities").select("participant_id")).map((r) => r.participant_id),
      enrolments: must(await db.from("enrolments").select("id")).map((r) => r.id),
      scores: must(await db.from("assessments").select("enrolment_id")).map((r) => r.enrolment_id),
      sessions: must(await db.from("sessions").select("id")).map((r) => r.id),
    });
    const [one, two] = await Promise.all([read(ws.coachA.db), read(ws.coachB.db)]);
    expect(one).toMatchObject({ cohorts: [ws.cohortA], participants: [a.participantId], names: [a.participantId], enrolments: [a.enrolmentId] });
    expect(new Set(one.scores)).toEqual(new Set([a.enrolmentId]));
    expect(two).toMatchObject({ cohorts: [ws.cohortB], participants: [b.participantId], names: [b.participantId], enrolments: [b.enrolmentId], sessions: [] });
  });

  it("cannot change a cohort that is not assigned, even with the right IDs", async () => {
    const before = await fingerprint();
    expect(await allowedOf(ws.coachB.db)).toEqual([]);
    expect((await ws.coachB.db.from("sessions").update({ title: "Cubaan" }).eq("id", ids.coaching).select("id")).data).toEqual([]);
    expect(await fingerprint()).toBe(before);
  });

  it("never reaches reports, exports, imports or the change history", async () => {
    const seen = await visible(ws.coachA.db, await tables());
    for (const name of ["reports", "report_snapshots", "report_publications", "report_shares", "report_members", "export_log", "export_members", "import_batches", "import_rows", "answer_imports", "audit_events", "reading_log", "retention_holds", "invitations"]) {
      expect(seen, name).not.toHaveProperty(name);
    }
    const refused = calls(ws.coachA.db);
    for (const name of ["log_export", "stage_import", "import_answers", "submit_report", "enrol_participant", "transfer_enrolment", "set_enrolment_status", "reassign_follow_up", "set_member"]) {
      expect(await answer(refused[name]!), name).toBe("42501");
    }
  });
});

describe("a funder", () => {
  it("sees the shared copy and nothing that leads to a person", async () => {
    const seen = await visible(ws.funder.db, await tables());
    expect(Object.keys(seen).sort()).toEqual(["memberships", "report_publications", "report_shares"]);
    expect(seen.report_publications).toBe(1);
    const [copy] = must(await ws.funder.db.from("report_publications").select("report_id, content"));
    expect(copy!.report_id).toBe(ids.approved);
    const text = JSON.stringify(copy!.content);
    for (const secret of ["Aminah", "Balqis", "UJ-0001", "UJ-0002", "Catatan peribadi", a.enrolmentId, a.participantId]) expect(text).not.toContain(secret);
    expect(await allowedOf(ws.funder.db)).toEqual([]);
  });
});

describe("a platform administrator", () => {
  it("manages organisations and their administrators, and reads no records of participants", async () => {
    const seen = await visible(ws.platform.db, await tables());
    expect(Object.keys(seen)).toEqual(["invitations", "memberships"]);
    expect(must(await ws.platform.db.from("memberships").select("role").eq("organisation_id", ws.orgId))).toEqual([{ role: "org_admin" }]);
    expect(must(await ws.platform.db.from("invitations").select("role").eq("organisation_id", ws.orgId))).toEqual([{ role: "org_admin" }]);
    expect((await allowedOf(other.platform.db)).map((line) => line.split(":")[0]).sort()).toEqual([
      "archive_organisation",
      "create_invitation",
      "last_backup",
      "set_platform_two_step",
    ]);
    // Two of them changed something just now, so undo that. The rule was refused, because this account has no second step.
    maybe(await ws.platform.db.rpc("archive_organisation", { p_org: ws.orgId, p_archived: false }));
    expect(await answer(ws.platform.db.rpc("create_invitation", { p_org: ws.orgId, p_email: `lain.${ws.tag}@ujian.example`, p_role: "coach", p_token_hash: sha256("lain") }))).toBe("42501");
  });
});

describe("possible matches in an import", () => {
  it("are shown to those who manage the programme only", async () => {
    const matches = async (db: Db) => ((await db.rpc("import_matches", { p_batch: ids.batch })).data ?? []).map((m) => m.full_name);
    expect(await Promise.all([ws.manager, ws.admin].map((p) => matches(p.db)))).toEqual([["Aminah binti Ujian"], ["Aminah binti Ujian"]]);
    const others = [anonymous(), ...[ws.coachA, ws.funder, ws.platform, other.admin, other.manager].map((p) => p.db)];
    expect(await Promise.all(others.map(matches))).toEqual(others.map(() => []));
  });
});

describe("private coaching notes", () => {
  it("are read by the author and the programme manager only", async () => {
    const notes = async (db: Db) => must(await db.from("coaching_notes").select("note").eq("organisation_id", ws.orgId)).length;
    expect(await Promise.all([ws.coachA, ws.manager, ws.admin, ws.coachB, ws.funder].map((p) => notes(p.db)))).toEqual([1, 1, 0, 0, 0]);
  });
});

describe("the database itself", () => {
  it("lets signed-in people write directly to a short list of tables", async () => {
    const granted = await stored<{ entry: string }>(
      `select distinct table_name || ' ' || lower(privilege_type) as entry from information_schema.role_column_grants
        where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE')
       union select table_name || ' ' || lower(privilege_type) from information_schema.role_table_grants
        where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE') order by 1`,
    );
    expect(granted.map((g) => g.entry)).toEqual([
      "coaching_notes delete",
      "coaching_notes insert",
      "coaching_notes update",
      "cohort_coaches delete",
      "cohort_coaches insert",
      "cohorts insert",
      "cohorts update",
      "organisations update",
      "outcome_indicators update",
      "participant_contacts delete",
      "participant_contacts insert",
      "participant_contacts update",
      "participant_identities update",
      "participants update",
      "profiles update",
      "programme_managers delete",
      "programme_managers insert",
      "programme_targets delete",
      "programme_targets insert",
      "programme_targets update",
      "programme_waves insert",
      "programme_waves update",
      "programmes insert",
      "programmes update",
      "reports insert",
      "reports update",
      "sessions update",
    ]);
  });

  it("grants visitors nothing at all and protects every table with row-level security", async () => {
    expect(await stored("select table_name from information_schema.role_table_grants where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'app')")).toEqual([]);
    expect(await stored("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")).toEqual([]);
    expect(
      await stored("select p.proname from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) and (has_function_privilege('anon', p.oid, 'execute'))"),
    ).toEqual([]);
  });

  it("offers signed-in people the functions tested here and no others", async () => {
    const offered = (role: string) =>
      stored<{ name: string }>("select proname as name from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege($1, oid, 'execute') order by 1", [role]);
    const people = (await offered("authenticated")).map((f) => f.name);
    // Tested by themselves: what people see about their own sign-in, making an organisation, and the list that is empty for outsiders.
    const elsewhere = ["my_sign_in", "create_organisation", "import_matches"];
    expect(people.filter((name) => !elsewhere.includes(name))).toEqual(Object.keys(calls(anonymous())).sort());
    expect((await offered("service_role")).map((f) => f.name).filter((name) => !people.includes(name))).toEqual([
      "accept_invitation",
      "approve_report",
      "claim_password_link",
      "forget_attempts",
      "log_new_password",
      "password_link_is_open",
      "settle_attempt",
      "settle_password_link",
      "start_attempt",
      "start_password_link",
    ]);
  });

  it("keeps approval and joining for the server", async () => {
    const hash = sha256("x");
    const asked = { p_report: ids.draft, p_actor: ws.admin.id, p_content: {}, p_external: {}, p_filters: {}, p_formula_version: "1.0.0", p_content_hash: hash, p_members: [] };
    expect(await answer(ws.admin.db.rpc("approve_report", asked))).toBe("42501");
    expect(await answer(ws.admin.db.rpc("accept_invitation", { p_token_hash: hash, p_user: ws.admin.id, p_full_name: "x", p_language: "en" }))).toBe("42501");
    expect(await answer(ws.admin.db.from("invitations").select("token_hash"))).toBe("42501");
  });

  it("refuses links between two organisations, even for its owner", async () => {
    const refused = async (statement: string, values: unknown[]) => {
      const error = await stored(statement, values).then(
        () => null,
        (e: { code?: string }) => e,
      );
      return error?.code ?? "allowed";
    };
    const FOREIGN_KEY = "23503";
    const ENROL = "insert into public.enrolments (organisation_id, programme_id, cohort_id, participant_id, created_by, status, end_reason) values ($1, $2, $3, $4, $5, 'withdrawn', 'Ujian')";
    expect(await refused(ENROL, [ws.orgId, ws.programmeId, other.cohortA, a.participantId, ws.admin.id])).toBe(FOREIGN_KEY);
    expect(await refused(ENROL, [other.orgId, other.programmeId, other.cohortA, a.participantId, other.admin.id])).toBe(FOREIGN_KEY);
    expect(await refused("insert into public.cohort_coaches (organisation_id, cohort_id, user_id) values ($1, $2, $3)", [ws.orgId, ws.cohortA, other.coachA.id])).toMatch(/23503|P0001/);
    expect(await refused("update public.programmes set owner_id = $2 where id = $1", [ws.programmeId, other.manager.id])).toBe(FOREIGN_KEY);
    expect(await refused("update public.programmes set instrument_id = (select instrument_id from public.instrument_versions where id = $2) where id = $1", [ws.programmeId, other.versionId])).toBe(FOREIGN_KEY);
    expect(await refused("insert into public.report_shares (organisation_id, report_id, viewer_id, shared_by) values ($1, $2, $3, $4)", [ws.orgId, ids.approved, other.funder.id, ws.admin.id])).toBe(FOREIGN_KEY);
    expect(
      await refused("insert into public.outcome_records (organisation_id, programme_id, enrolment_id, wave_id, indicator_id, state, unit, recorded_by) select $1, $2, $3, $4, id, 'missing', unit, $5 from public.outcome_indicators where organisation_id = $1 limit 1", [
        ws.orgId,
        ws.programmeId,
        a.enrolmentId,
        other.waves.post,
        ws.admin.id,
      ]),
    ).toMatch(/23503|P0001/);
  });

  it("plans the lists behind the access rules for a few rows, so that other organisations do not slow a page down", async () => {
    // Replacing such a function without "rows" puts the estimate back to 1,000. The database then reads the enrolments of everybody.
    const lists = await stored<{ name: string; rows: number; language: string }>(
      "select p.proname as name, p.prorows as rows, l.lanname as language from pg_proc p join pg_language l on l.oid = p.prolang where p.pronamespace = 'app'::regnamespace and p.proretset and p.prorettype = 'uuid'::regtype",
    );
    expect(lists.length).toBeGreaterThanOrEqual(9);
    expect(lists.filter((list) => list.rows >= 1000 || list.language !== "plpgsql")).toEqual([]);
  });

  it("does not let anyone rewrite the change history", async () => {
    for (const statement of ["update public.audit_events set action = 'x' where organisation_id = $1", "delete from public.audit_events where organisation_id = $1"]) {
      await expect(stored(statement, [ws.orgId])).rejects.toThrow(/record_is_permanent/);
    }
    expect(must(await ws.admin.db.from("audit_events").select("id").limit(1))).toHaveLength(1);
    expect((await ws.manager.db.from("audit_events").select("id")).data).toEqual([]);
  });
});

describe("losing access", () => {
  it("takes effect at once, with a session that is still open", async () => {
    expect(Object.keys(await visible(ws.coachB.db, ["participants"]))).toEqual(["participants"]);
    maybe(await ws.admin.db.rpc("set_member", { p_org: ws.orgId, p_user: ws.coachB.id, p_role: "coach", p_status: "suspended" }));
    const seen = await visible(ws.coachB.db, await tables());
    expect(Object.keys(seen).filter((name) => name !== "memberships")).toEqual([]);
    expect(await allowedOf(ws.coachB.db)).toEqual([]);
  });
});
