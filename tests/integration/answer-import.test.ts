import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type Db } from "@/data/client";
import { addDays, malaysianDate, monthStart } from "@/domain/dates";
import { sha256 } from "@/lib/tokens";
import { answer, createWorkspace, enrol, score, stored, type Workspace } from "../helpers/workspace";

/** Files with answers, checked and saved by the function the import page uses. */
let ws: Workspace;
let indicators: Record<string, string>;
const today = malaysianDate();
const asked = addDays(today, -12);
const month = monthStart(addDays(today, -40));

interface Row {
  row: number;
  code: string;
  assessment?: Record<string, unknown> | null;
  values?: Record<string, unknown>[];
}
interface Options {
  wave?: string;
  version?: string | null;
  check?: string;
  reason?: string;
  db?: Db;
}
interface Result {
  saved: boolean;
  check: string;
  changed: boolean;
  new_scores: number;
  new_values: number;
  same: number;
  differences: { row: number; enrolment_id: string; indicator_id: string | null; is_draft: boolean; before: Record<string, unknown> }[];
  rows: { row: number; enrolment_id: string | null; problem: string | null; first_row: number | null; permitted: boolean; other_version: boolean }[];
}

beforeAll(async () => {
  ws = await createWorkspace("Fail Jawapan");
  indicators = Object.fromEntries(must(await ws.manager.db.from("outcome_indicators").select("id, code").eq("organisation_id", ws.orgId)).map((i) => [i.code, i.id]));
});

const person = async (name: string, cohort = ws.cohortA) => {
  const { participantId, enrolmentId } = await enrol(ws, cohort, name);
  const { code } = must(await ws.manager.db.from("participants").select("code").eq("id", participantId).single());
  return { participantId, enrolmentId, code };
};
const points = (value: number | null, more: Record<string, unknown> = {}) => ({ state: value === null ? "declined" : "recorded", assessed_on: asked, score: value, items: [], ...more });
const amount = (code: string, value: number | null, more: Record<string, unknown> = {}) => ({
  indicator_id: indicators[code],
  state: value === null ? "declined" : "recorded",
  value,
  codes: null,
  reference_month: value === null || !code.startsWith("monthly") ? null : month,
  source: value === null ? null : "self_reported",
  evidence_note: null,
  asked_on: asked,
  ...more,
});

const call = (rows: Row[], more: Options = {}) =>
  (more.db ?? ws.manager.db).rpc("import_answers", {
    p_programme: ws.programmeId,
    p_wave: ws.waves[more.wave ?? "post"]!,
    p_rows: rows.map((r) => ({ assessment: null, values: [], ...r })) as never,
    p_file_name: "jawapan.csv",
    p_file_hash: sha256(JSON.stringify(rows)),
    p_version: more.version === null ? undefined : (more.version ?? ws.versionId),
    p_check: more.check,
    p_reason: more.reason,
  });
const look = async (rows: Row[], more: Options = {}) => must(await call(rows, more)) as unknown as Result;
const save = async (rows: Row[], more: Options = {}) => must(await call(rows, { ...more, check: (await look(rows, more)).check }));

const scores = async (enrolmentId: string) =>
  must(await ws.manager.db.from("assessments").select("status, state, total_score, revision, correction_reason").eq("enrolment_id", enrolmentId).order("revision"));
const values = async (enrolmentId: string) =>
  must(await ws.manager.db.from("outcome_records").select("state, value, is_current, indicator:outcome_indicators(code)").eq("enrolment_id", enrolmentId).order("recorded_at"));
const history = async () => must(await ws.manager.db.from("answer_imports").select("score_count, value_count, replaced_count").eq("programme_id", ws.programmeId).order("created_at"));

describe("answers from a file", () => {
  it("are only counted at first, then saved once", async () => {
    const [one, two] = [await person("Fail Satu"), await person("Fail Dua")];
    const rows = [
      { row: 2, code: one.code.toLowerCase(), assessment: points(0), values: [amount("monthly_sales", 0), amount("monthly_net_profit", -75.5)] },
      { row: 3, code: two.code, assessment: points(null), values: [amount("digital_practices", null)] },
    ];
    const first = await look(rows);
    expect(first).toMatchObject({ saved: false, changed: false, new_scores: 2, new_values: 3, same: 0, differences: [] });
    expect(first.rows).toEqual([
      { row: 2, enrolment_id: one.enrolmentId, problem: null, first_row: null, permitted: true, other_version: false },
      { row: 3, enrolment_id: two.enrolmentId, problem: null, first_row: null, permitted: true, other_version: false },
    ]);
    expect([await scores(one.enrolmentId), await values(one.enrolmentId), await history()]).toEqual([[], [], []]);

    expect(must(await call(rows, { check: first.check }))).toEqual({ saved: true, scores: 2, values: 3, replaced: 0 });
    expect(await scores(one.enrolmentId)).toEqual([{ status: "finalised", state: "recorded", total_score: 0, revision: 1, correction_reason: null }]);
    expect(await scores(two.enrolmentId)).toMatchObject([{ state: "declined", total_score: null }]);
    expect(Object.fromEntries((await values(one.enrolmentId)).map((v) => [v.indicator.code, v.value]))).toEqual({ monthly_sales: 0, monthly_net_profit: -75.5 });
    expect(await history()).toEqual([{ score_count: 2, value_count: 3, replaced_count: 0 }]);

    // The same file again: nothing is new, nothing is saved and no line is added to the history.
    const again = await look(rows);
    expect(again).toMatchObject({ new_scores: 0, new_values: 0, same: 5, differences: [] });
    expect(must(await call(rows, { check: again.check }))).toEqual({ saved: true, scores: 0, values: 0, replaced: 0 });
    expect(await scores(one.enrolmentId)).toHaveLength(1);
    expect(await history()).toHaveLength(1);
  });

  it("never replace an answer without a reason, and keep the earlier one", async () => {
    const [one, two] = [await person("Fail Berbeza"), await person("Fail Baharu")];
    await score(ws, one.enrolmentId, "post", 6, -12);
    const rows = [
      { row: 2, code: one.code, assessment: points(8) },
      { row: 3, code: two.code, assessment: points(7) },
    ];
    const first = await look(rows);
    expect(first).toMatchObject({ new_scores: 1, same: 0, differences: [{ row: 2, enrolment_id: one.enrolmentId, indicator_id: null, is_draft: false, before: { state: "recorded", score: 6, assessed_on: asked } }] });
    expect(must(await call(rows, { check: first.check }))).toEqual({ saved: true, scores: 1, values: 0, replaced: 0 });
    expect(await scores(one.enrolmentId)).toMatchObject([{ total_score: 6 }]);
    expect(await save(rows, { reason: "Borang asal disemak" })).toEqual({ saved: true, scores: 1, values: 0, replaced: 1 });
    expect(await scores(one.enrolmentId)).toMatchObject([
      { status: "superseded", total_score: 6 },
      { status: "finalised", total_score: 8, correction_reason: "Borang asal disemak" },
    ]);
    // Another day, source, month or note is a difference too.
    expect((await look([{ row: 2, code: one.code, assessment: points(8, { assessed_on: addDays(asked, 1) }) }])).differences).toHaveLength(1);
    await save([{ row: 2, code: one.code, values: [amount("monthly_sales", 100)] }]);
    for (const other of [{ source: "documented" }, { reference_month: monthStart(month, -1) }, { evidence_note: "Buku jualan" }, { asked_on: addDays(asked, -1) }]) {
      expect((await look([{ row: 2, code: one.code, values: [amount("monthly_sales", 100, other)] }])).differences, JSON.stringify(other)).toHaveLength(1);
    }
    expect(await look([{ row: 2, code: one.code, values: [amount("monthly_sales", 100, { evidence_note: "  " })] }])).toMatchObject({ same: 1 });
  });

  it("treat a draft as an answer that is not finished", async () => {
    const { enrolmentId, code } = await person("Fail Draf");
    must(await ws.manager.db.rpc("save_assessment", { p_enrolment: enrolmentId, p_wave: ws.waves.post!, p_version: ws.versionId, p_assessed_on: asked, p_score: 5, p_finalise: false }));
    const rows = [{ row: 2, code, assessment: points(5) }];
    const first = await look(rows);
    expect(first).toMatchObject({ new_scores: 0, same: 0, differences: [{ is_draft: true, before: { score: 5 } }] });
    expect(must(await call(rows, { check: first.check }))).toMatchObject({ scores: 0 });
    expect(await scores(enrolmentId)).toMatchObject([{ status: "draft" }]);
    await save(rows, { reason: "Dilengkapkan daripada fail" });
    expect(await scores(enrolmentId)).toMatchObject([{ status: "finalised", total_score: 5 }]);
  });

  it("are left out for a row whose person is unknown, closed or repeated", async () => {
    const closed = must(
      await ws.manager.db
        .from("cohorts")
        .insert({ organisation_id: ws.orgId, programme_id: ws.programmeId, code: "UJ-C", name: "Kumpulan Tutup", starts_on: addDays(today, -60), ends_on: addDays(today, -1), target_enrolment: 5 })
        .select("id")
        .single(),
    ).id;
    const [one, gone] = [await person("Fail Berulang"), await person("Fail Tutup", closed)];
    maybe(await ws.manager.db.from("cohorts").update({ archived_at: new Date().toISOString() }).eq("id", closed));
    const rows = [
      { row: 2, code: one.code, assessment: points(4) },
      { row: 3, code: "UJ-9999", assessment: points(5) },
      { row: 4, code: gone.code, assessment: points(5) },
      // The score of row 2 again. The value would be new, but the row is unclear as a whole.
      { row: 5, code: one.code, assessment: points(9), values: [amount("digital_practices", 3)] },
      // Another answer of the same person in a row of its own is fine.
      { row: 6, code: one.code, values: [amount("confidence", 7)] },
    ];
    const first = await look(rows);
    expect(first).toMatchObject({ new_scores: 1, new_values: 1, same: 0, differences: [] });
    expect(first.rows.map((r) => [r.row, r.problem, r.first_row])).toEqual([[2, null, null], [3, "unknown", null], [4, "closed", null], [5, "repeated", 2], [6, null, null]]);
    expect(must(await call(rows, { check: first.check }))).toMatchObject({ scores: 1, values: 1 });
    expect(await scores(one.enrolmentId)).toMatchObject([{ total_score: 4 }]);
    expect((await values(one.enrolmentId)).map((v) => [v.indicator.code, v.value])).toEqual([["confidence", 7]]);
    expect(await scores(gone.enrolmentId)).toEqual([]);
  });

  it("are saved all together or not at all", async () => {
    const [one, two] = [await person("Fail Semua"), await person("Fail Gagal")];
    const before = await history();
    const rows = [
      { row: 2, code: one.code, assessment: points(5) },
      // The screen refuses this row. The database does so by itself as well.
      { row: 3, code: two.code, assessment: points(11) },
    ];
    expect(await answer(call(rows, { check: (await look(rows)).check }))).toBe("score_out_of_range");
    expect(await scores(one.enrolmentId)).toEqual([]);
    expect(await history()).toEqual(before);
  });

  it("are shown again when the record changed after the check", async () => {
    const { enrolmentId, code } = await person("Fail Berubah");
    const rows = [{ row: 2, code, assessment: points(5) }];
    const first = await look(rows);
    await score(ws, enrolmentId, "post", 9, -12);
    const second = must(await call(rows, { check: first.check })) as unknown as Result;
    expect(second).toMatchObject({ saved: false, changed: true, new_scores: 0, differences: [{ before: { score: 9 } }] });
    expect(second.check).not.toBe(first.check);
    expect(await scores(enrolmentId)).toMatchObject([{ total_score: 9 }]);
    // A check value belongs to one point and one set of answers.
    const other = await person("Fail Lain");
    const { check } = await look([{ row: 2, code: other.code, assessment: points(5) }]);
    expect(must(await call([{ row: 2, code: other.code, assessment: points(6) }], { check }))).toMatchObject({ saved: false });
    expect(must(await call([{ row: 2, code: other.code, assessment: points(5) }], { check, wave: "baseline" }))).toMatchObject({ saved: false });
    expect(await scores(other.enrolmentId)).toEqual([]);
  });

  it("are saved once when two people confirm the same file at the same moment", async () => {
    const { enrolmentId, code } = await person("Fail Serentak");
    const rows = [{ row: 2, code, assessment: points(6), values: [amount("confidence", 4)] }];
    const { check } = await look(rows);
    const results = (await Promise.all([call(rows, { check }), call(rows, { check, db: ws.admin.db })])).map((r) => must(r) as unknown as Result);
    expect(results.map((r) => r.saved).sort()).toEqual([false, true]);
    expect(results.find((r) => !r.saved)).toMatchObject({ changed: true, same: 2, new_scores: 0, new_values: 0 });
    expect(await scores(enrolmentId)).toHaveLength(1);
    expect(await values(enrolmentId)).toHaveLength(1);
  });

  it("go to the active enrolment of somebody who left and came back", async () => {
    const first = await person("Fail Kembali", ws.cohortB);
    maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: first.enrolmentId, p_status: "withdrawn", p_reason: "Berpindah" }));
    const [second] = must(await ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Fail Kembali", p_participant: first.participantId, p_enrolled_on: addDays(today, -30) } as never)) as { enrolment_id: string }[];
    expect(second!.enrolment_id).not.toBe(first.enrolmentId);
    const { rows } = await look([{ row: 2, code: first.code, assessment: points(5) }]);
    expect(rows[0]).toMatchObject({ enrolment_id: second!.enrolment_id, problem: null });
  });

  it("come with a warning about permission and about a score that cannot be compared", async () => {
    const [refused, other] = [await person("Fail Tanpa Izin"), await person("Fail Versi Lain")];
    maybe(await ws.manager.db.rpc("record_consent", { p_participant: refused.participantId, p_purpose: "programme_monitoring", p_status: "withdrawn", p_recorded_on: today }));
    await score(ws, other.enrolmentId, "baseline", 3, -40);
    const { instrument_id } = must(await ws.manager.db.from("instrument_versions").select("instrument_id").eq("id", ws.versionId).single());
    const v2 = must(await ws.manager.db.rpc("new_instrument_version", { p_instrument: instrument_id }));
    const rows = [
      { row: 2, code: refused.code, assessment: points(5) },
      { row: 3, code: other.code, assessment: points(5) },
    ];
    expect(await answer(call(rows, { version: v2 }))).toBe("instrument_not_found");
    maybe(await ws.manager.db.rpc("publish_instrument_version", { p_version: v2 }));
    expect((await look(rows, { version: v2 })).rows.map((r) => [r.permitted, r.other_version])).toEqual([[false, false], [true, true]]);
    expect((await look(rows)).rows.map((r) => [r.permitted, r.other_version])).toEqual([[false, false], [true, false]]);
  });
});

describe("a quiz in a file", () => {
  it("is the same only when every answer is the same", async () => {
    const instrument = must(await ws.manager.db.rpc("create_instrument", { p_org: ws.orgId, p_code: "KUIZ", p_name_en: "Short quiz", p_name_ms: "Kuiz pendek" }));
    const { id: version } = must(await ws.manager.db.from("instrument_versions").select("id").eq("instrument_id", instrument).single());
    const question = (text: string, required: boolean) => ({ text_en: text, text_ms: `${text} (BM)`, value_min: 0, value_max: 5, is_required: required });
    maybe(
      await ws.manager.db.rpc("save_instrument_version", {
        p_version: version, p_scoring: "sum_of_items", p_direction: "higher_is_better", p_score_min: 0, p_score_max: 1, p_unit_en: "points", p_unit_ms: "mata",
        p_items: [question("First", true), question("Second", true), question("Extra", false)],
      }),
    );
    maybe(await ws.manager.db.rpc("publish_instrument_version", { p_version: version }));
    const items = must(await ws.manager.db.from("instrument_items").select("id").eq("instrument_version_id", version).order("position")).map((i) => i.id);
    const { enrolmentId, code } = await person("Fail Kuiz");
    const quiz = (...given: (number | null)[]): Row[] => [
      { row: 2, code, assessment: points(given[0]! + given[1]!, { items: items.map((item_id, i) => ({ item_id, state: given[i] === null ? "missing" : "recorded", value: given[i] ?? null })) }) },
    ];
    expect(await save(quiz(3, 2, null), { version })).toMatchObject({ scores: 1 });
    expect(await scores(enrolmentId)).toMatchObject([{ total_score: 5 }]);
    expect(await look(quiz(3, 2, null), { version })).toMatchObject({ same: 1, differences: [] });
    // The same total with other answers, and an optional answer that was added.
    expect(await look(quiz(2, 3, null), { version })).toMatchObject({ same: 0, differences: [{ before: { score: 5 } }] });
    expect(await look(quiz(3, 2, 4), { version })).toMatchObject({ same: 0, differences: [{ before: { score: 5 } }] });
  });
});

describe("the function that takes in a file", () => {
  it("refuses an empty or endless list, a point of another programme and a closed programme", async () => {
    const { code } = await person("Fail Had");
    const rows = [{ row: 2, code, assessment: points(5) }];
    expect(await answer(call([]))).toBe("import_empty");
    expect(await answer(call([{ row: 2, code }]))).toBe("import_empty");
    expect(await answer(call(Array.from({ length: 2001 }, (_, i) => ({ row: i + 2, code, assessment: points(5) }))))).toBe("import_too_large");
    const other = must(
      await ws.admin.db
        .from("programmes")
        .insert({ organisation_id: ws.orgId, code: "LAIN", name: "Program Lain", starts_on: today, ends_on: today, owner_id: ws.manager.id, target_enrolment: 1 })
        .select("id")
        .single(),
    ).id;
    const lain = must(await ws.admin.db.from("programme_waves").select("id").eq("programme_id", other).limit(1).single()).id;
    const direct = (programme: string, wave: string, db = ws.admin.db) => answer(db.rpc("import_answers", { p_programme: programme, p_wave: wave, p_rows: rows, p_file_name: "x.csv", p_file_hash: sha256("x"), p_version: ws.versionId }));
    expect(await direct(ws.programmeId, lain)).toBe("wave_not_in_programme");
    // Somebody of this programme is a stranger in another one.
    const { data } = await ws.admin.db.rpc("import_answers", { p_programme: other, p_wave: lain, p_rows: rows, p_file_name: "x.csv", p_file_hash: sha256("x"), p_version: ws.versionId });
    expect((data as unknown as Result).rows[0]).toMatchObject({ enrolment_id: null, problem: "unknown" });
    // The programme manager looks after one programme only.
    expect(await direct(other, lain, ws.manager.db)).toBe("42501");
    maybe(await ws.admin.db.from("programmes").update({ archived_at: new Date().toISOString() }).eq("id", other));
    expect(await direct(other, lain)).toBe("programme_archived");
  });

  it("leaves a line in the history that nobody can change", async () => {
    const [line] = await stored<{ id: string; file_name: string }>("select id, file_name from public.answer_imports where organisation_id = $1 order by created_at limit 1", [ws.orgId]);
    await expect(stored("update public.answer_imports set score_count = 0 where id = $1", [line!.id])).rejects.toThrow();
    await expect(stored("delete from public.answer_imports where id = $1", [line!.id])).rejects.toThrow();
    const [event] = must(await ws.admin.db.from("audit_events").select("actor_id, action, details").eq("entity", "answer_imports").eq("entity_id", line!.id));
    expect(event).toMatchObject({ actor_id: ws.manager.id, action: "answer_imports.insert", details: { after: { score_count: 2, value_count: 3, replaced_count: 0 } } });
    expect(must(await ws.coachA.db.from("answer_imports").select("id"))).toEqual([]);
  });
});
