import { describe, expect, it } from "vitest";
import { answerFields, guessColumns, readAnswers, readChoices, type AnswerColumns, type AnswerField, type AnswerRules, type SharedDetails } from "@/domain/answer-import";
import { parseMonth } from "@/domain/dates";
import { createI18n } from "@/i18n";
import { compareAnswers } from "@/i18n/answers";

const TODAY = "2027-03-15";
const challenges = [
  { code: "customers", en: "Finding customers", ms: "Mencari pelanggan" },
  { code: "pricing", en: "Pricing, costs and debt", ms: "Harga, kos dan hutang" },
  { code: "none", en: "No major challenge", ms: "Tiada cabaran besar" },
];
const measure = { value_min: null, value_max: null, needs_month: false, options: [] };
const rules: AnswerRules = {
  version: { scoring: "direct", score_min: 0, score_max: 10, instrument_items: [] },
  measures: [
    { ...measure, id: "sales", value_type: "currency", value_min: 0, needs_month: true },
    { ...measure, id: "profit", value_type: "currency", needs_month: true },
    { ...measure, id: "practices", value_type: "count", value_min: 0, value_max: 50 },
    { ...measure, id: "challenges", value_type: "codes", options: challenges },
  ],
};
const question = (id: string, position: number, is_required: boolean) => ({ id, position, value_min: 0, value_max: 1, is_required });
const quiz: AnswerRules = { version: { scoring: "sum_of_items", score_min: 0, score_max: 2, instrument_items: [question("a", 1, true), question("b", 2, true), question("c", 3, false)] }, measures: [] };

/** Reads one row that is written as fields and cells. */
const read = (cells: Partial<Record<AnswerField, string>>, shared: SharedDetails = {}, using = rules) => {
  const names = Object.keys(cells) as AnswerField[];
  const columns = Object.fromEntries(names.map((name, i) => [name, i])) as AnswerColumns;
  return readAnswers(names.map((name) => cells[name]!), columns, shared, using, TODAY);
};
const wrong = (...given: Parameters<typeof read>) => read(...given).problems.map((p) => [p.field, p.key]);

describe("a month in a file", () => {
  it("is read in the ways people and spreadsheets write it", () => {
    for (const text of ["2027-01", "2027/1", "01/2027", "1-2027", "Jan 2027", "January 2027", "Januari 2027", "Jan-27", "jan27", "15/1/2027", "2027-01-15"]) expect(parseMonth(text), text).toBe("2027-01-01");
    expect(parseMonth("Ogos 2026")).toBe("2026-08-01");
    expect(parseMonth("Dis-26")).toBe("2026-12-01");
    expect(parseMonth("Mac 2027")).toBe("2027-03-01");
  });
  it("is never a guess", () => {
    for (const text of ["", "13/2027", "2027", "January", "27-Jan", "1/27", "soon", "2027-00", "01/0027"]) expect(parseMonth(text), text).toBeNull();
  });
});

describe("a score in a file", () => {
  it("keeps zero, a refusal, no answer and an empty cell apart", () => {
    const at = { code: "uj-0001", date: "12/3/2027" };
    expect(read({ ...at, score: "0" })).toMatchObject({ code: "UJ-0001", assessment: { state: "recorded", score: 0, assessed_on: "2027-03-12" }, problems: [] });
    expect(read({ ...at, score: "7.5" }).assessment).toMatchObject({ score: 7.5 });
    expect(read({ ...at, score: "Declined" }).assessment).toMatchObject({ state: "declined", score: null });
    expect(read({ ...at, score: "tiada jawapan" }).assessment).toMatchObject({ state: "missing", score: null });
    expect(read({ ...at, score: "" })).toEqual({ code: "UJ-0001", assessment: null, values: [], problems: [] });
  });
  it("is refused when it could mean two things", () => {
    for (const text of ["tiada", "none", "-", "n/a", "7/10", "7,5", "tujuh"]) expect(wrong({ code: "UJ-0001", date: "12/3/2027", score: text }), text).toEqual([["score", "answerImport.notNumber"]]);
  });
  it("needs a code, a date that has passed and a value in range", () => {
    expect(wrong({ code: "", date: "", score: "11" })).toEqual([["score", "errors.outOfRange"], ["code", "errors.required"], ["date", "answerImport.needsDate"]]);
    expect(wrong({ code: "UJ-0001", date: "31/2/2027", score: "7" })).toEqual([["date", "errors.invalidDate"]]);
    expect(wrong({ code: "UJ-0001", date: "16/3/2027", score: "7" })).toEqual([["date", "errors.db.date_in_future"]]);
    expect(read({ code: "UJ-0001", score: "7" }, { date: "2027-03-01" }).assessment?.assessed_on).toBe("2027-03-01");
  });
  it("shows what the cell holds, so that the mistake can be found", () => {
    expect(read({ code: "UJ-0001", date: "12/3/2027", score: "tujuh" }).problems[0]!.given).toBe("tujuh");
  });
});

describe("a quiz in a file", () => {
  const at = { code: "UJ-0001", date: "12/3/2027" };
  it("adds up the required questions and allows a gap in an optional one", () => {
    expect(read({ ...at, question_a: "1", question_b: "0", question_c: "" }, {}, quiz).assessment).toEqual({
      state: "recorded",
      assessed_on: "2027-03-12",
      score: 1,
      items: [
        { item_id: "a", state: "recorded", value: 1 },
        { item_id: "b", state: "recorded", value: 0 },
        { item_id: "c", state: "missing", value: null },
      ],
    });
    expect(read({ ...at, question_a: "1", question_b: "1", question_c: "1" }, {}, quiz).assessment?.score).toBe(2);
    expect(read({ ...at, question_a: "1", question_b: "1", question_c: "enggan" }, {}, quiz).assessment?.items[2]).toEqual({ item_id: "c", state: "declined", value: null });
  });
  it("names the required questions without a number", () => {
    expect(wrong({ ...at, question_a: "1", question_b: "", question_c: "2" }, {}, quiz)).toEqual([["question_b", "answerImport.questionRequired"], ["question_c", "errors.outOfRange"]]);
    expect(wrong({ ...at, question_a: "declined", question_b: "1" }, {}, quiz)).toEqual([["question_a", "answerImport.questionRequired"]]);
  });
  it("is declined as a whole when every answer says so", () => {
    expect(read({ ...at, question_a: "Enggan", question_b: "enggan", question_c: "" }, {}, quiz).assessment).toEqual({ state: "declined", assessed_on: "2027-03-12", score: null, items: [] });
  });
});

describe("business values in a file", () => {
  const at = { code: "UJ-0001", date: "12/3/2027" };
  const more = { ...at, month: "2027-02", source: "Dilihat dalam dokumen", note: " Buku  jualan " };
  it("are read with their month, source and note", () => {
    expect(read({ ...more, measure_sales: "RM 1,250.50", measure_profit: "-200", measure_practices: "0" }).values).toEqual([
      { indicator_id: "sales", state: "recorded", value: 1250.5, codes: null, reference_month: "2027-02-01", source: "documented", evidence_note: "Buku jualan", asked_on: "2027-03-12" },
      { indicator_id: "profit", state: "recorded", value: -200, codes: null, reference_month: "2027-02-01", source: "documented", evidence_note: "Buku jualan", asked_on: "2027-03-12" },
      { indicator_id: "practices", state: "recorded", value: 0, codes: null, reference_month: null, source: "documented", evidence_note: "Buku jualan", asked_on: "2027-03-12" },
    ]);
  });
  it("need no month or source when there is no value", () => {
    expect(read({ ...at, measure_sales: "refused" })).toMatchObject({ values: [{ state: "declined", value: null, source: null, reference_month: null }], problems: [] });
  });
  it("can share one month and source for the whole file", () => {
    expect(read({ ...at, measure_sales: "10" }, { month: "2027-01-01", source: "self_reported" }).values[0]).toMatchObject({ reference_month: "2027-01-01", source: "self_reported" });
  });
  it("say what is missing or wrong, once for each column", () => {
    expect(wrong({ ...at, measure_sales: "10", measure_profit: "5" })).toEqual([["source", "answerImport.needsSource"], ["month", "answerImport.needsMonth"]]);
    expect(wrong({ ...at, month: "soon", source: "hearsay", measure_sales: "-1" })).toEqual([["source", "answerImport.notSource"], ["month", "answerImport.notMonth"], ["measure_sales", "errors.outOfRange"]]);
    expect(wrong({ ...more, month: "2027-04", measure_sales: "1" })).toEqual([["month", "errors.db.outcome_month_in_future"]]);
    expect(wrong({ ...more, date: "12/1/2027", measure_sales: "1" })).toEqual([["month", "errors.db.outcome_month_after_asked"]]);
    expect(wrong({ ...more, measure_practices: "2.5" })).toEqual([["measure_practices", "errors.db.outcome_must_be_whole"]]);
  });
  it("leave the whole row out when one answer is wrong", () => {
    const row = read({ ...more, score: "7", measure_sales: "many" });
    expect([row.assessment, row.values, row.problems.length]).toEqual([null, [], 1]);
  });
});

describe("a list of choices in a file", () => {
  it("takes codes and the words of both languages, also when a choice has a comma in it", () => {
    expect(readChoices("customers|Harga, kos dan hutang", challenges)).toEqual({ codes: ["customers", "pricing"], unknown: null });
    expect(readChoices("Finding customers, Pricing, costs and debt", challenges)).toEqual({ codes: ["customers", "pricing"], unknown: null });
    expect(readChoices("finding CUSTOMERS; customers", challenges)).toEqual({ codes: ["customers"], unknown: null });
  });
  it("refuses other words and no challenge together with one", () => {
    expect(readChoices("customers|weather", challenges).unknown).toBe("weather");
    const row = { code: "UJ-0001", date: "12/3/2027", source: "self-reported" };
    expect(wrong({ ...row, measure_challenges: "customers|weather" })).toEqual([["measure_challenges", "answerImport.unknownChoice"]]);
    expect(wrong({ ...row, measure_challenges: "customers|none" })).toEqual([["measure_challenges", "outcomes.noneWithOthers"]]);
    // "Tiada" alone could mean no answer or no challenge.
    expect(wrong({ ...row, measure_challenges: "tiada" })).toEqual([["measure_challenges", "answerImport.unknownChoice"]]);
    expect(read({ ...row, measure_challenges: "Tiada cabaran besar" }).values[0]).toMatchObject({ codes: ["none"] });
  });
});

describe("the columns of a file with answers", () => {
  it("depend on the assessment and the measures of the organisation", () => {
    expect(answerFields(quiz)).toEqual(["code", "date", "question_a", "question_b", "question_c"]);
    expect(answerFields(rules)).toEqual(["code", "date", "score", "measure_sales", "measure_profit", "measure_practices", "measure_challenges", "month", "source", "note"]);
    expect(answerFields({ version: null, measures: [] })).toEqual(["code", "date"]);
  });
  it("are found by their headings, each one once", () => {
    const fields = [
      { name: "code", headings: ["Participant code", "Kod peserta"] },
      { name: "date", headings: ["Date", "Tarikh"] },
      { name: "score", headings: ["Score", "Skor"] },
    ] as const;
    expect(guessColumns(["No.", "KOD PESERTA", "Skor", "Skor", "tarikh "], fields.map((f) => ({ name: f.name, headings: [...f.headings] })))).toEqual({ code: 1, score: 2, date: 4 });
  });
});

describe("an answer that differs from the record", () => {
  const i18n = createI18n("en");
  const sales = { valueType: "currency", unit: "MYR", options: [] } as const;
  it("shows the answer and only the details that are not the same", () => {
    expect(compareAnswers(i18n, null, { state: "recorded", score: 7, assessed_on: "2027-03-12" }, { state: "recorded", score: 8, assessed_on: "2027-03-12" })).toEqual(["7", "8"]);
    expect(compareAnswers(i18n, null, { state: "recorded", score: 7, assessed_on: "2027-03-12" }, { state: "declined", score: null, assessed_on: "2027-03-14" })).toEqual(["7, 12 Mar 2027", "Declined to answer, 14 Mar 2027"]);
    const before = { state: "recorded", value: 100, unit: "MYR", reference_month: "2027-01-01", source: "self_reported", evidence_note: null, asked_on: null } as const;
    expect(compareAnswers(i18n, { ...sales, options: [] }, before, { ...before, source: "documented", asked_on: "2027-03-12" })).toEqual(["RM\u00a0100.00, Self-reported, Not recorded", "RM\u00a0100.00, Seen in documents, 12 Mar 2027"]);
  });
  it("says so when a quiz has the same total with other answers", () => {
    const same = { state: "recorded", score: 7, assessed_on: "2027-03-12" } as const;
    expect(compareAnswers(i18n, null, same, same)).toEqual(["7", "7 (same total, other answers)"]);
  });
  it("names the choices in the language of the screen", () => {
    const codes = { valueType: "codes", unit: "CODE", options: challenges } as const;
    expect(compareAnswers(createI18n("ms"), { ...codes, options: challenges }, { state: "recorded", codes: ["customers"] }, { state: "missing" })).toEqual(["Mencari pelanggan", "Tiada"]);
  });
});
