import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must } from "@/data/client";
import { loadOpenCohorts } from "@/data/programmes";
import { addDays, malaysianDate } from "@/domain/dates";
import { sha256 } from "@/lib/tokens";
import { ALL_GRANTED, answer, createWorkspace, enrol, stored, type Workspace } from "../helpers/workspace";

let ws: Workspace;
let second: { programmeId: string; cohortId: string };
const today = malaysianDate();

beforeAll(async () => {
  ws = await createWorkspace("Peserta");
  // A programme the manager is not assigned to.
  const { id: programmeId } = must(
    await ws.admin.db.from("programmes").insert({ organisation_id: ws.orgId, code: "LAIN", name: "Program Lain", starts_on: addDays(today, -60), ends_on: addDays(today, 60), owner_id: ws.admin.id }).select("id").single(),
  );
  const { id: cohortId } = must(
    await ws.admin.db.from("cohorts").insert({ organisation_id: ws.orgId, programme_id: programmeId, code: "L-1", name: "Kumpulan Lain", starts_on: addDays(today, -60), ends_on: addDays(today, 60) }).select("id").single(),
  );
  second = { programmeId, cohortId };
});

const permission = async (participantId: string, purpose: "programme_monitoring" | "research_use" | "future_contact" = "programme_monitoring") =>
  must(await ws.manager.db.from("consent_records").select("status, recorded_on, notice:consent_notices(version), recorded_by").eq("participant_id", participantId).eq("purpose", purpose).order("seq"));

describe("enrolment", () => {
  it("gives each person one record, a stable code and one active enrolment for each programme", async () => {
    const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, "Faridah binti Ujian", { reference: "PES-1" });
    const again = { p_cohort: ws.cohortB, p_participant: participantId };
    expect(await answer(ws.manager.db.rpc("enrol_participant", again))).toBe("already_enrolled");
    // The rule holds for the owner of the database as well.
    await expect(
      stored("insert into public.enrolments (organisation_id, programme_id, cohort_id, participant_id, created_by) values ($1, $2, $3, $4, $5)", [ws.orgId, ws.programmeId, ws.cohortB, participantId, ws.admin.id]),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(stored("update public.participants set code = 'UJ-9999' where id = $1", [participantId])).rejects.toThrow();

    // A separate enrolment for another programme uses the same person.
    const [elsewhere] = must(await ws.admin.db.rpc("enrol_participant", { p_cohort: second.cohortId, p_participant: participantId }));
    expect(elsewhere!.participant_id).toBe(participantId);
    expect(elsewhere!.enrolment_id).not.toBe(enrolmentId);

    // After leaving, the person may join again, and both enrolments stay.
    maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_reason: "Berpindah" }));
    must(await ws.manager.db.rpc("enrol_participant", again));
    expect(must(await ws.manager.db.from("enrolments").select("status").eq("participant_id", participantId).eq("programme_id", ws.programmeId)).map((e) => e.status).sort()).toEqual(["active", "withdrawn"]);
  });

  it("keeps the history of a move between cohorts", async () => {
    const { enrolmentId } = await enrol(ws, ws.cohortA, "Salmah binti Ujian");
    expect(await answer(ws.manager.db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: second.cohortId, p_reason: "x" }))).toBe("cohort_not_in_programme");
    maybe(await ws.manager.db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: ws.cohortB, p_reason: "Lebih dekat dengan rumah" }));
    expect(must(await ws.manager.db.from("enrolment_transfers").select("from_cohort_id, to_cohort_id, reason").eq("enrolment_id", enrolmentId))).toEqual([
      { from_cohort_id: ws.cohortA, to_cohort_id: ws.cohortB, reason: "Lebih dekat dengan rumah" },
    ]);
    // The coach of the new cohort now sees the person, the former coach no longer does.
    expect(must(await ws.coachB.db.from("enrolments").select("id").eq("id", enrolmentId))).toHaveLength(1);
    expect((await ws.coachA.db.from("enrolments").select("id").eq("id", enrolmentId)).data).toEqual([]);
  });

  it("refuses national identity numbers wherever a person could type one", async () => {
    const attempt = (fields: { p_full_name: string; p_registration_ref?: string }) => answer(ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, ...fields }));
    expect(await attempt({ p_full_name: "Ujian", p_registration_ref: "900101-02-5678" })).not.toBe("allowed");
    expect(await attempt({ p_full_name: "Ujian", p_registration_ref: "900101025678" })).not.toBe("allowed");
    expect(await attempt({ p_full_name: "Ujian 900101-02-5678" })).not.toBe("allowed");
  });

  it("uses a record from another programme only when a phone number or reference proves the match", async () => {
    const [hidden] = must(
      await ws.admin.db.rpc("enrol_participant", { p_cohort: second.cohortId, p_full_name: "Rosnah binti Ujian", p_phone: "+60198887766", p_registration_ref: "LAIN-7", p_consents: ALL_GRANTED }),
    );
    const matches = must(await ws.manager.db.rpc("find_participant_matches", { p_org: ws.orgId, p_full_name: "ROSNAH  Binti Ujian" }));
    expect(matches).toMatchObject([{ participant_id: hidden!.participant_id, match_kind: "name" }]);
    const link = (fields: { p_phone?: string; p_registration_ref?: string }) =>
      answer(ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_participant: hidden!.participant_id, p_full_name: "Rosnah binti Ujian", ...fields }));
    expect(await link({})).toBe("participant_not_found");
    expect(await link({ p_phone: "+60190000000" })).toBe("participant_not_found");
    expect(await link({ p_phone: "+60198887766" })).toBe("allowed");
  });

  it("does not touch an archived programme until it is restored", async () => {
    const { enrolmentId, participantId } = await enrol(ws, ws.cohortB, "Kalsom binti Ujian");
    const archive = (on: boolean) => ws.manager.db.from("programmes").update({ archived_at: on ? new Date().toISOString() : null }).eq("id", ws.programmeId).select("id");
    const open = async () => (await loadOpenCohorts(ws.manager.db, ws.orgId)).map((c) => c.id).sort();
    expect(await open()).toEqual([ws.cohortA, ws.cohortB].sort());
    must(await archive(true));
    try {
      const db = ws.manager.db;
      expect(await open(), "nobody can be moved into it from the record of a participant").toEqual([]);
      expect(await answer(db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Baharu binti Ujian" }))).toBe("programme_archived");
      expect(await answer(db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: ws.cohortA, p_reason: "x" }))).toBe("programme_archived");
      expect(await answer(db.rpc("create_follow_up", { p_enrolment: enrolmentId, p_challenge: "abc", p_action: "abc", p_due_on: today }))).toBe("programme_archived");
      expect(await answer(db.rpc("save_assessment", { p_enrolment: enrolmentId, p_wave: ws.waves.baseline!, p_version: ws.versionId, p_assessed_on: today, p_score: 5 }))).toBe("programme_archived");
      expect(await answer(db.from("cohorts").update({ name: "Lain" }).eq("id", ws.cohortA).select("id"))).toBe("programme_archived");
      expect(await answer(db.from("programmes").update({ name: "Lain" }).eq("id", ws.programmeId).select("id"))).toBe("programme_archived");
      // Withdrawing a permission must always be possible.
      expect(await answer(db.rpc("record_consent", { p_participant: participantId, p_purpose: "research_use", p_status: "withdrawn", p_recorded_on: today }))).toBe("allowed");
    } finally {
      must(await archive(false));
    }
    expect(await answer(ws.manager.db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: ws.cohortA, p_reason: " " }))).toBe("reason_required");
    expect(await answer(ws.manager.db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: ws.cohortA, p_reason: "Sudah dipulihkan" }))).toBe("allowed");
  });
});

describe("permissions", () => {
  it("keep every answer with its date, notice version and recorder", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Mariam binti Ujian");
    const record = (status: "granted" | "declined" | "withdrawn", on: number) =>
      answer(ws.manager.db.rpc("record_consent", { p_participant: participantId, p_purpose: "research_use", p_status: status, p_recorded_on: addDays(today, on) }));
    expect(await record("granted", 0)).toBe("consent_unchanged");
    expect(await record("withdrawn", -10)).toBe("allowed");
    expect(await record("withdrawn", 0)).toBe("consent_unchanged");
    // A date before the latest answer would rewrite the past.
    expect(await record("granted", -20)).toBe("consent_older_than_latest");
    expect(await record("granted", 1)).toBe("date_in_future");
    expect(await record("granted", -1)).toBe("allowed");
    const history = await permission(participantId, "research_use");
    expect(history.map((r) => r.status)).toEqual(["granted", "withdrawn", "granted"]);
    expect(history.every((r) => r.notice.version === 1 && r.recorded_by === ws.manager.id)).toBe(true);
    await expect(stored("delete from public.consent_records where participant_id = $1", [participantId])).rejects.toThrow(/record_is_permanent/);
    await expect(stored("update public.consent_records set status = 'granted' where participant_id = $1", [participantId])).rejects.toThrow(/record_is_permanent/);
  });

  it("are never overwritten by an older form", async () => {
    const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, "Zaiton binti Ujian", { reference: "PES-9" });
    maybe(await ws.manager.db.rpc("record_consent", { p_participant: participantId, p_purpose: "programme_monitoring", p_status: "withdrawn", p_recorded_on: addDays(today, -5) }));
    maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_reason: "x" }));
    const rejoin = async (on: number) => {
      const [row] = must(await ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_participant: participantId, p_consents: { programme_monitoring: "granted" }, p_consent_date: addDays(today, on) }));
      maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: row!.enrolment_id, p_status: "withdrawn", p_reason: "x" }));
      return (await permission(participantId)).at(-1)!.status;
    };
    expect(await rejoin(-9)).toBe("withdrawn");
    expect(await rejoin(-5)).toBe("withdrawn");
    expect(await rejoin(-1)).toBe("granted");
  });

  it("let someone join without agreeing to stories, photographs or research", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Hasnah binti Ujian", { consents: { programme_monitoring: "granted", research_use: "declined", photographs: "declined" } });
    const current = must(await ws.manager.db.from("current_consents").select("purpose, status").eq("participant_id", participantId).order("purpose"));
    expect(Object.fromEntries(current.map((c) => [c.purpose, c.status]))).toEqual({ programme_monitoring: "granted", research_use: "declined", photographs: "declined" });
  });

  it("let a coach record a withdrawal, never an agreement", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Normah binti Ujian", { consents: { programme_monitoring: "granted" } });
    const record = (status: "granted" | "withdrawn", purpose: "programme_monitoring" | "research_use") =>
      answer(ws.coachA.db.rpc("record_consent", { p_participant: participantId, p_purpose: purpose, p_status: status, p_recorded_on: today }));
    expect(await record("granted", "research_use")).toBe("42501");
    expect(await record("withdrawn", "research_use")).toBe("consent_nothing_to_withdraw");
    expect(await record("withdrawn", "programme_monitoring")).toBe("allowed");
  });

  it("decide whether a coach sees the phone number", async () => {
    const willing = await enrol(ws, ws.cohortA, "Boleh Dihubungi", { phone: "+60111111111" });
    const unwilling = await enrol(ws, ws.cohortA, "Tidak Dihubungi", { phone: "+60122222222", consents: { programme_monitoring: "granted", future_contact: "declined" } });
    const phones = async (db: Workspace["coachA"]["db"]) =>
      must(await db.from("participant_contacts").select("phone").in("participant_id", [willing.participantId, unwilling.participantId]).order("phone")).map((r) => r.phone);
    expect(await phones(ws.coachA.db)).toEqual(["+60111111111"]);
    expect(await phones(ws.manager.db)).toEqual(["+60111111111", "+60122222222"]);
    maybe(await ws.manager.db.rpc("record_consent", { p_participant: willing.participantId, p_purpose: "future_contact", p_status: "withdrawn", p_recorded_on: today }));
    expect(await phones(ws.coachA.db)).toEqual([]);
  });
});

describe("importing a list", () => {
  interface Row {
    row_number: number;
    fingerprint: string;
    data: { full_name?: string; phone?: string | null; registration_ref?: string | null; consents?: Record<string, string> };
    errors: string[];
  }
  const person = (row_number: number, full_name: string, phone: string | null, registration_ref: string | null = null): Row => ({
    row_number,
    fingerprint: sha256(`${full_name} ${row_number}`),
    data: { full_name, phone, registration_ref, consents: {} },
    errors: [],
  });
  const rows: Row[] = [
    { row_number: 2, fingerprint: sha256("satu"), data: { full_name: "Import Satu", phone: "+60133333301", consents: { programme_monitoring: "granted" } }, errors: [] },
    { row_number: 3, fingerprint: sha256("dua"), data: { full_name: "Import Dua", consents: {} }, errors: [] },
    { row_number: 4, fingerprint: sha256("tiga"), data: {}, errors: ["full_name"] },
  ];
  const stage = async (list: Row[], hash = "senarai") =>
    must(await ws.manager.db.rpc("stage_import", { p_cohort: ws.cohortB, p_file_name: "senarai.csv", p_file_hash: sha256(hash), p_mapping: {}, p_rows: JSON.parse(JSON.stringify(list)) }));
  const people = async () => must(await ws.manager.db.from("participant_identities").select("participant_id").like("full_name", "Import%")).length;

  it("adds nobody the second time and keeps no uploaded names", async () => {
    const first = await stage(rows);
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: first }))).toEqual({ created: 2, linked: 0, skipped: 0, errors: 1, changed: 0 });
    expect(await answer(ws.manager.db.rpc("commit_import", { p_batch: first }))).toBe("import_already_confirmed");
    const again = await stage(rows);
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: again }))).toEqual({ created: 0, linked: 0, skipped: 2, errors: 1, changed: 0 });
    expect(await people()).toBe(2);
    expect(await stored("select 1 from public.import_rows where organisation_id = $1 and data is not null", [ws.orgId])).toEqual([]);
  });

  it("adds nobody twice when two people confirm the same list", async () => {
    const list = [{ row_number: 2, fingerprint: sha256("serentak"), data: { full_name: "Import Serentak", consents: {} }, errors: [] }];
    const one = await stage(list, "a");
    const two = await stage(list, "b");
    const results = await Promise.all([one, two].map(async (batch) => must(await ws.manager.db.rpc("commit_import", { p_batch: batch })) as { created: number; changed: number }));
    // The second list is compared again and waits, instead of adding the person twice.
    expect(results.map((r) => [r.created, r.changed]).sort()).toEqual([[0, 1], [1, 0]]);
    expect(await people()).toBe(3);
  });

  it("compares again when people were added after the file was checked", async () => {
    const batch = await stage([person(2, "Lewat Satu", "+60133333311", "L-1"), person(3, "Lewat Dua", "+60133333312", "L-2"), person(4, "Lewat Tiga", "+60133333313", "L-3")], "d");
    const plan = async () => must(await ws.manager.db.from("import_rows").select("duplicate_kind, decision").eq("batch_id", batch).order("row_number")).map((r) => [r.duplicate_kind, r.decision]);
    expect(await plan()).toEqual([[null, "create"], [null, "create"], [null, "create"]]);

    // A colleague registers two of them by hand: one with the reference, one with the phone number only.
    await enrol(ws, ws.cohortB, "Lewat Satu", { reference: "l-1" });
    await enrol(ws, ws.cohortB, "Nama Lain", { phone: "+60133333312" });
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: batch }))).toEqual({ created: 0, linked: 0, skipped: 0, errors: 0, changed: 2 });
    expect(await stored("select status from public.import_batches where id = $1", [batch])).toEqual([{ status: "preview" }]);
    expect(await plan()).toEqual([["already_enrolled", "skip"], ["same_phone", null], [null, "create"]]);

    const second = must(await ws.manager.db.from("import_rows").select("id").eq("batch_id", batch).eq("row_number", 3).single());
    maybe(await ws.manager.db.rpc("decide_import_row", { p_row: second.id, p_decision: "create" }));
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: batch }))).toEqual({ created: 2, linked: 0, skipped: 1, errors: 0, changed: 0 });
  });

  it("asks about rows of one file that look like the same person", async () => {
    const batch = await stage(
      [person(2, "Serupa Satu", "+60133333321"), person(3, "serupa  satu", null), person(4, "Serupa Dua", "+60133333321"), person(5, "SERUPA SATU", "+60133333321"), person(6, "Serupa Tiga", null, "S-6"), person(7, "Serupa Empat", null, "s-6")],
      "e",
    );
    const rows = must(await ws.manager.db.from("import_rows").select("id, row_number, duplicate_kind, matched_row, decision").eq("batch_id", batch).order("row_number"));
    expect(rows.map((r) => [r.row_number, r.duplicate_kind, r.matched_row, r.decision])).toEqual([
      [2, null, null, "create"],
      [3, "similar_in_file", 2, null],
      [4, "similar_in_file", 2, null],
      [5, "repeated_in_file", 2, "skip"],
      [6, null, null, "create"],
      [7, "repeated_in_file", 6, "skip"],
    ]);
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: rows[1]!.id, p_decision: "link" }))).toBe("never_merge_on_name");
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: rows[1]!.id, p_decision: "skip" }))).toBe("allowed");
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: rows[2]!.id, p_decision: "create" }))).toBe("allowed");
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: rows[3]!.id, p_decision: "create" }))).toBe("import_row_fixed");
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: batch }))).toMatchObject({ created: 3, skipped: 3 });
  });

  it("keeps one owner for every registration reference", async () => {
    const { enrolmentId } = await enrol(ws, ws.cohortA, "Rujukan Satu", { reference: "RUJ-1" });
    maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_reason: "x" }));
    expect(await answer(ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Rujukan Dua", p_registration_ref: " ruj-1 " }))).toBe("reference_in_use");
    const batch = await stage([person(2, "Rujukan Tiga", null, "RUJ-1")], "f");
    const row = must(await ws.manager.db.from("import_rows").select("id, duplicate_kind, decision").eq("batch_id", batch).single());
    expect(row).toMatchObject({ duplicate_kind: "same_person", decision: "link" });
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: row.id, p_decision: "create" }))).toBe("reference_in_use");
  });

  it("never links two people because they share a name", async () => {
    const batch = await stage([{ row_number: 2, fingerprint: sha256("nama"), data: { full_name: "import satu", consents: {} }, errors: [] }], "c");
    const row = must(await ws.manager.db.from("import_rows").select("id, duplicate_kind, decision").eq("batch_id", batch).single());
    expect(row).toMatchObject({ duplicate_kind: "same_name", decision: null });
    expect(await answer(ws.manager.db.rpc("commit_import", { p_batch: batch }))).toBe("import_needs_decisions");
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: row.id, p_decision: "link" }))).toBe("never_merge_on_name");
    expect(await answer(ws.manager.db.rpc("decide_import_row", { p_row: row.id, p_decision: "create" }))).toBe("allowed");
    expect(must(await ws.manager.db.rpc("commit_import", { p_batch: batch }))).toMatchObject({ created: 1 });
  });
});
