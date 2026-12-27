import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must } from "@/data/client";
import { loadProgramme } from "@/data/facts";
import { addDays, malaysianDate, monthStart } from "@/domain/dates";
import { buildFigures } from "@/domain/metrics";
import { answer, createWorkspace, enrol, score, stored, type Workspace } from "../helpers/workspace";

let ws: Workspace;
let indicators: Record<string, string>;
const today = malaysianDate();

beforeAll(async () => {
  ws = await createWorkspace("Ukuran");
  indicators = Object.fromEntries(must(await ws.manager.db.from("outcome_indicators").select("id, code").eq("organisation_id", ws.orgId)).map((i) => [i.code, i.id]));
});

const person = async (name: string) => (await enrol(ws, ws.cohortA, name)).enrolmentId;
const assess = (enrolmentId: string, value: number | undefined, more: { state?: "recorded" | "missing" | "declined"; reason?: string; finalise?: boolean; version?: string; wave?: string } = {}) =>
  ws.manager.db.rpc("save_assessment", {
    p_enrolment: enrolmentId,
    p_wave: ws.waves[more.wave ?? "baseline"]!,
    p_version: more.version ?? ws.versionId,
    p_assessed_on: addDays(today, -10),
    p_state: more.state ?? "recorded",
    p_score: value,
    p_finalise: more.finalise ?? true,
    p_reason: more.reason,
  });

const figures = async (versionId = ws.versionId, comparison = "post") => {
  const data = await loadProgramme(ws.manager.db, ws.orgId, ws.programmeId);
  return {
    data,
    result: buildFigures(data!.facts, { cohortId: null, instrumentVersionId: versionId, baselineWaveId: ws.waves.baseline!, comparisonWaveId: ws.waves[comparison]!, period: { from: null, to: null } }),
  };
};

describe("assessments", () => {
  it("keep one final answer for each person, version and point in time, with every earlier one", async () => {
    const id = await person("Skor Dibetulkan");
    expect(await answer(assess(id, 4, { finalise: false }))).toBe("allowed");
    expect(await answer(assess(id, 5))).toBe("allowed");
    expect(await answer(assess(id, 6))).toBe("correction_needs_reason");
    expect(await answer(assess(id, 6, { reason: "Tersalah salin daripada borang" }))).toBe("allowed");
    const rows = must(await ws.manager.db.from("assessments").select("status, total_score, revision, correction_reason, recorded_by").eq("enrolment_id", id).order("revision"));
    expect(rows).toEqual([
      { status: "superseded", total_score: 5, revision: 1, correction_reason: null, recorded_by: ws.manager.id },
      { status: "finalised", total_score: 6, revision: 2, correction_reason: "Tersalah salin daripada borang", recorded_by: ws.manager.id },
    ]);
    // The database allows one, whoever asks.
    await expect(
      stored(
        `insert into public.assessments (organisation_id, programme_id, enrolment_id, wave_id, instrument_version_id, status, state, assessed_on, total_score, recorded_by, finalised_at)
         select organisation_id, programme_id, enrolment_id, wave_id, instrument_version_id, 'finalised', 'recorded', assessed_on, 9, recorded_by, now() from public.assessments where enrolment_id = $1 and status = 'finalised'`,
        [id],
      ),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(stored("update public.assessments set total_score = 9 where enrolment_id = $1 and status = 'finalised'", [id])).rejects.toThrow(/assessment_is_final/);
  });

  it("refuse a score outside the range and a date in the future", async () => {
    const id = await person("Skor Luar Julat");
    expect(await answer(assess(id, 11))).toBe("score_out_of_range");
    expect(await answer(assess(id, -1))).toBe("score_out_of_range");
    expect(await answer(assess(id, undefined))).toBe("score_required");
    expect(await answer(ws.manager.db.rpc("save_assessment", { p_enrolment: id, p_wave: ws.waves.baseline!, p_version: ws.versionId, p_assessed_on: addDays(today, 1), p_score: 5 }))).toBe("date_in_future");
    expect(must(await ws.manager.db.from("assessments").select("id").eq("enrolment_id", id))).toEqual([]);
  });

  it("tell zero, missing and declined apart", async () => {
    const [zero, missing, declined, untouched] = await Promise.all(["Skor Sifar", "Skor Tiada", "Skor Enggan", "Skor Belum"].map(person));
    must(await assess(zero!, 0));
    must(await assess(missing!, undefined, { state: "missing" }));
    must(await assess(declined!, undefined, { state: "declined" }));
    const rows = must(await ws.manager.db.from("assessments").select("enrolment_id, state, total_score").in("enrolment_id", [zero!, missing!, declined!, untouched!]));
    expect(Object.fromEntries(rows.map((r) => [r.enrolment_id, [r.state, r.total_score]]))).toEqual({ [zero!]: ["recorded", 0], [missing!]: ["missing", null], [declined!]: ["declined", null] });
    const { result } = await figures();
    const states = Object.fromEntries(result.people.map((p) => [p.enrolmentId, p.pre]));
    expect(states[zero!]).toBe(0);
    expect(states[missing!]).toBeNull();
    expect(states[declined!]).toBeNull();
  });

  it("lock a questionnaire version once it is published or answered", async () => {
    const id = await person("Versi Dikunci");
    must(await assess(id, 7));
    const save = (version: string) =>
      answer(
        ws.manager.db.rpc("save_instrument_version", { p_version: version, p_scoring: "direct", p_direction: "higher_is_better", p_score_min: 0, p_score_max: 100, p_unit_en: "points", p_unit_ms: "mata" }),
      );
    expect(await save(ws.versionId)).toBe("instrument_version_locked");
    await expect(stored("update public.instrument_versions set score_max = 100 where id = $1", [ws.versionId])).rejects.toThrow(/instrument_version_locked/);
    await expect(stored("delete from public.instrument_versions where id = $1", [ws.versionId])).rejects.toThrow(/instrument_version_locked/);
  });

  it("are never compared across versions", async () => {
    const [mixed, same] = await Promise.all(["Versi Bercampur", "Versi Sama"].map(person));
    const { instrument_id } = must(await ws.manager.db.from("instrument_versions").select("instrument_id").eq("id", ws.versionId).single());
    const v2 = must(await ws.manager.db.rpc("new_instrument_version", { p_instrument: instrument_id }));
    expect(await answer(assess(mixed!, 5, { version: v2 }))).toBe("instrument_not_published");
    maybe(await ws.manager.db.rpc("publish_instrument_version", { p_version: v2 }));
    must(await assess(mixed!, 3));
    must(await assess(mixed!, 9, { version: v2, wave: "post" }));
    must(await assess(same!, 3));
    must(await assess(same!, 9, { wave: "post" }));
    const [one, two] = await Promise.all([figures(), figures(v2)]);
    expect(one.result.people.find((p) => p.enrolmentId === mixed)).toMatchObject({ pre: 3, post: null });
    expect(one.result.comparison.matched).toBe(1);
    expect(two.result.comparison.matched).toBe(0);
    expect(two.result.comparison.results).toBeNull();
  });
});

describe("a questionnaire with questions", () => {
  it("adds up the total itself and asks for the required answers", async () => {
    const id = await person("Kuiz Lengkap");
    const instrument = must(await ws.manager.db.rpc("create_instrument", { p_org: ws.orgId, p_code: "KUIZ", p_name_en: "Short quiz", p_name_ms: "Kuiz pendek" }));
    const { id: version } = must(await ws.manager.db.from("instrument_versions").select("id").eq("instrument_id", instrument).single());
    expect(await answer(ws.manager.db.rpc("save_instrument_version", { p_version: version, p_scoring: "sum_of_items", p_direction: "higher_is_better", p_score_min: 0, p_score_max: 1, p_unit_en: "points", p_unit_ms: "mata", p_items: [] }))).toBe("allowed");
    expect(await answer(ws.manager.db.rpc("publish_instrument_version", { p_version: version }))).toBe("instrument_needs_items");
    const question = (text: string, max: number, required = true) => ({ text_en: text, text_ms: `${text} (BM)`, value_min: 0, value_max: max, is_required: required });
    maybe(
      await ws.manager.db.rpc("save_instrument_version", {
        p_version: version,
        p_scoring: "sum_of_items",
        p_direction: "higher_is_better",
        p_score_min: 0,
        p_score_max: 1,
        p_unit_en: "points",
        p_unit_ms: "mata",
        p_items: [question("First", 4), question("Second", 6), question("Extra", 5, false)],
      }),
    );
    maybe(await ws.manager.db.rpc("publish_instrument_version", { p_version: version }));
    // The range follows from the required questions.
    expect(must(await ws.manager.db.from("instrument_versions").select("score_min, score_max").eq("id", version).single())).toEqual({ score_min: 0, score_max: 10 });
    const items = must(await ws.manager.db.from("instrument_items").select("id").eq("instrument_version_id", version).order("position")).map((i) => i.id);
    const save = (values: (number | null)[], claimed?: number) =>
      ws.manager.db.rpc("save_assessment", {
        p_enrolment: id,
        p_wave: ws.waves.baseline!,
        p_version: version,
        p_assessed_on: today,
        p_score: claimed,
        p_items: items.map((item_id, i) => ({ item_id, state: values[i] === null ? "declined" : "recorded", value: values[i] ?? null })),
      });
    expect(await answer(save([3, null, 5]))).toBe("required_items_missing");
    expect(await answer(save([3, 7, 5]))).toBe("item_out_of_range");
    // A total sent along is ignored: 3 + 5, without the optional question.
    const saved = must(await save([3, 5, null], 10));
    expect(must(await ws.manager.db.from("assessments").select("total_score").eq("id", saved).single()).total_score).toBe(8);
    expect(must(await ws.manager.db.from("assessment_items").select("state, value").eq("assessment_id", saved).order("value"))).toEqual([
      { state: "recorded", value: 3 },
      { state: "recorded", value: 5 },
      { state: "declined", value: null },
    ]);
  });
});

describe("business outcomes", () => {
  const month = monthStart(addDays(today, -40));
  const save = (enrolmentId: string, values: Record<string, unknown>[], more: { wave?: string; reason?: string } = {}) =>
    ws.manager.db.rpc("save_outcomes", {
      p_enrolment: enrolmentId,
      p_wave: ws.waves[more.wave ?? "baseline"]!,
      p_values: values.map(({ code, ...rest }) => ({ indicator_id: indicators[code as string], state: "recorded", source: "self_reported", asked_on: today, ...rest })) as never,
      p_reason: more.reason,
    });
  const read = async (enrolmentId: string) =>
    must(
      await ws.manager.db.from("outcome_records").select("state, value, codes, source, reference_month, asked_on, is_current, revision, indicator:outcome_indicators(code)").eq("enrolment_id", enrolmentId).order("recorded_at"),
    );

  it("accept a loss, and never work out profit from sales", async () => {
    const id = await person("Hasil Untung");
    must(await save(id, [{ code: "monthly_sales", value: 900, reference_month: month }]));
    expect((await read(id)).map((r) => r.indicator.code)).toEqual(["monthly_sales"]);
    must(await save(id, [{ code: "monthly_net_profit", value: -150.5, reference_month: month, source: "documented" }]));
    expect((await read(id)).find((r) => r.indicator.code === "monthly_net_profit")).toMatchObject({ value: -150.5, source: "documented", reference_month: month });
    expect(await answer(save(id, [{ code: "monthly_sales", value: -1, reference_month: month }], { reason: "Ujian" }))).toBe("outcome_out_of_range");
  });

  it("tell zero, missing and declined apart", async () => {
    const id = await person("Hasil Sifar");
    must(
      await save(id, [
        { code: "monthly_sales", value: 0, reference_month: month },
        { code: "monthly_net_profit", state: "declined" },
        { code: "digital_practices", state: "missing" },
      ]),
    );
    expect(Object.fromEntries((await read(id)).map((r) => [r.indicator.code, [r.state, r.value]]))).toEqual({
      monthly_sales: ["recorded", 0],
      monthly_net_profit: ["declined", null],
      digital_practices: ["missing", null],
    });
  });

  it("need a month, a source and a value of the right kind", async () => {
    const id = await person("Hasil Salah");
    expect(await answer(save(id, [{ code: "monthly_sales", value: 100 }]))).toBe("outcome_needs_month");
    expect(await answer(save(id, [{ code: "monthly_sales", value: 100, reference_month: monthStart(addDays(today, 40)) }]))).toBe("outcome_month_in_future");
    expect(await answer(save(id, [{ code: "monthly_sales", value: 100, reference_month: month, source: "" }]))).not.toBe("allowed");
    expect(await answer(save(id, [{ code: "digital_practices", value: 2.5 }]))).toBe("outcome_must_be_whole");
    expect(await answer(save(id, [{ code: "business_challenges", codes: ["unknown"] }]))).toBe("outcome_unknown_option");
    expect(await answer(save(id, [{ code: "confidence", codes: ["capital"] }]))).toBe("outcome_wrong_type");
    expect(await read(id)).toEqual([]);
  });

  it("keep the day they were asked, which a correction does not move by itself", async () => {
    const id = await person("Hasil Bertarikh");
    const asked = addDays(today, -30);
    const sales = (more: Record<string, unknown> = {}) => [{ code: "monthly_sales", value: 700, reference_month: month, asked_on: asked, ...more }];
    expect(await answer(save(id, sales({ asked_on: null })))).toBe("outcome_needs_date");
    expect(await answer(save(id, sales({ asked_on: addDays(today, 1) })))).toBe("date_in_future");
    expect(await answer(save(id, sales({ asked_on: addDays(month, -3) })))).toBe("outcome_month_after_asked");
    expect(must(await save(id, sales()))).toBe(1);
    expect(must(await save(id, sales()))).toBe(0);
    // Another day is a correction like any other.
    expect(await answer(save(id, sales({ asked_on: addDays(today, -29) })))).toBe("correction_needs_reason");
    expect(must(await save(id, sales({ asked_on: addDays(today, -29) }), { reason: "Tarikh salah" }))).toBe(1);
    expect((await read(id)).map((r) => [r.asked_on, r.is_current])).toEqual([
      [asked, false],
      [addDays(today, -29), true],
    ]);
  });

  it("leave the date empty where it was never kept, instead of inventing one", async () => {
    const id = await person("Hasil Lama");
    must(await save(id, [{ code: "digital_practices", value: 2 }]));
    await stored("alter table public.outcome_records disable trigger outcome_records_check");
    try {
      await stored("update public.outcome_records set asked_on = null where enrolment_id = $1", [id]);
    } finally {
      await stored("alter table public.outcome_records enable trigger outcome_records_check");
    }
    expect(must(await save(id, [{ code: "digital_practices", value: 2, asked_on: null }]))).toBe(0);
    expect(must(await save(id, [{ code: "digital_practices", value: 3, asked_on: null }], { reason: "Salah kira" }))).toBe(1);
    expect((await read(id)).map((r) => [r.value, r.asked_on])).toEqual([
      [2, null],
      [3, null],
    ]);
    // Once a date is there, it cannot be dropped again.
    expect(must(await save(id, [{ code: "digital_practices", value: 3 }], { reason: "Tarikh dijumpai" }))).toBe(1);
    expect(await answer(save(id, [{ code: "digital_practices", value: 3, asked_on: null }], { reason: "x" }))).toBe("outcome_needs_date");
  });

  it("keep the earlier answer when one is corrected", async () => {
    const id = await person("Hasil Dibetulkan");
    const sales = (value: number) => [{ code: "monthly_sales", value, reference_month: month }];
    expect(must(await save(id, sales(500)))).toBe(1);
    // Saving the same answer again changes nothing and needs no reason.
    expect(must(await save(id, sales(500)))).toBe(0);
    expect(await answer(save(id, sales(550)))).toBe("correction_needs_reason");
    expect(must(await save(id, sales(550), { reason: "Resit ditemui" }))).toBe(1);
    expect((await read(id)).map((r) => [r.value, r.is_current, r.revision])).toEqual([
      [500, false, 1],
      [550, true, 2],
    ]);
  });
});

describe("permission", () => {
  it("is checked again whenever figures are worked out", async () => {
    const { participantId, enrolmentId } = await enrol(ws, ws.cohortB, "Kebenaran Ditarik");
    await score(ws, enrolmentId, "baseline", 2, -40);
    await score(ws, enrolmentId, "post", 8);
    const before = (await figures()).result.comparison;
    maybe(await ws.manager.db.rpc("record_consent", { p_participant: participantId, p_purpose: "programme_monitoring", p_status: "withdrawn", p_recorded_on: today }));
    const after = (await figures()).result.comparison;
    expect([after.enrolled, after.eligible, after.matched, after.excluded.withdrawn]).toEqual([before.enrolled, before.eligible - 1, before.matched - 1, before.excluded.withdrawn + 1]);
    // The records themselves stay.
    expect(must(await ws.manager.db.from("assessments").select("id").eq("enrolment_id", enrolmentId))).toHaveLength(2);
  });
});
