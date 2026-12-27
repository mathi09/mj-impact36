import { describe, expect, it } from "vitest";
import { isBlank, readValue, type MeasureRules, type WrittenValue } from "@/domain/answers";

const TODAY = "2027-03-10";
const sales: MeasureRules = { id: "sales", value_type: "currency", value_min: 0, value_max: null, needs_month: true, options: [] };
const profit: MeasureRules = { ...sales, id: "profit", value_min: null };
const practices: MeasureRules = { id: "practices", value_type: "count", value_min: 0, value_max: 20, needs_month: false, options: [] };
const challenges: MeasureRules = { id: "challenges", value_type: "codes", value_min: null, value_max: null, needs_month: false, options: ["none", "capital", "time"].map((code) => ({ code })) };
const written = (more: Partial<WrittenValue> = {}): WrittenValue => ({ state: "recorded", value: "100", codes: [], month: "2027-02-01", source: "self_reported", note: null, askedOn: "2027-03-05", ...more });
const read = (measure: MeasureRules, more: Partial<WrittenValue> = {}, undated = false) => {
  const result = readValue(measure, written(more), { today: TODAY, undated });
  return result.ok ? result.entry : `${result.part}: ${result.key}`;
};

describe("one business value as it was written", () => {
  it("becomes an entry with only the parts that suit the measure", () => {
    expect(read(sales, { value: "RM 1,250.50" })).toEqual({
      indicator_id: "sales", state: "recorded", value: 1250.5, codes: null, reference_month: "2027-02-01", source: "self_reported", evidence_note: null, asked_on: "2027-03-05",
    });
    expect(read(practices, { value: "4" })).toMatchObject({ value: 4, reference_month: null });
    expect(read(challenges, { codes: ["capital", "time", "capital"], value: "" })).toMatchObject({ value: null, codes: ["capital", "time"] });
    expect(read(profit, { value: "-250" })).toMatchObject({ value: -250 });
    expect(read(sales, { value: "0" })).toMatchObject({ value: 0 });
  });

  it("holds no number, month or source when there is no value", () => {
    expect(read(sales, { state: "declined", value: "900" })).toMatchObject({ state: "declined", value: null, reference_month: null, source: null, asked_on: "2027-03-05" });
    expect(read(sales, { state: "missing", value: "" })).toMatchObject({ state: "missing", value: null });
  });

  it("names the part that has to be corrected", () => {
    expect(read(sales, { value: "" })).toBe("value: errors.required");
    expect(read(sales, { value: "about 100" })).toBe("value: errors.numberExpected");
    expect(read(sales, { value: "-1" })).toBe("value: errors.outOfRange");
    expect(read(practices, { value: "21" })).toBe("value: errors.outOfRange");
    expect(read(practices, { value: "2.5" })).toBe("value: errors.db.outcome_must_be_whole");
    expect(read(challenges, { codes: [] })).toBe("codes: errors.required");
    expect(read(challenges, { codes: ["rent"] })).toBe("codes: errors.db.outcome_unknown_option");
    expect(read(challenges, { codes: ["none", "time"] })).toBe("codes: outcomes.noneWithOthers");
    expect(read(sales, { month: "" })).toBe("month: errors.db.outcome_needs_month");
    expect(read(sales, { month: "2027-04-01" })).toBe("month: errors.db.outcome_month_in_future");
    expect(read(sales, { month: "2027-03-01", askedOn: "2027-02-27" })).toBe("month: errors.db.outcome_month_after_asked");
    expect(read(sales, { source: undefined })).toBe("source: errors.choose");
    expect(read(sales, { askedOn: "2027-03-11" })).toBe("asked_on: errors.db.date_in_future");
  });

  it("needs a date, except where none was ever kept", () => {
    expect(read(practices, { value: "3", askedOn: null })).toBe("asked_on: errors.db.outcome_needs_date");
    expect(read(practices, { value: "3", state: "declined", askedOn: null })).toBe("asked_on: errors.db.outcome_needs_date");
    expect(read(practices, { value: "3", askedOn: null }, true)).toMatchObject({ value: 3, asked_on: null });
  });

  it("is blank only when a value was expected and nothing was written", () => {
    expect(isBlank(sales, written({ value: "  " }))).toBe(true);
    expect(isBlank(sales, written({ value: "0" }))).toBe(false);
    expect(isBlank(sales, written({ state: "declined", value: "" }))).toBe(false);
    expect(isBlank(challenges, written({ value: "", codes: [] }))).toBe(true);
  });
});
