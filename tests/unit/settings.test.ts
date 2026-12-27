import { describe, expect, it } from "vitest";
import { measureInput, measureUnit, organisationInput, readChoices } from "@/domain/settings";

const organisation = {
  name: "Yayasan Contoh",
  default_language: "ms",
  participant_code_prefix: "yc",
  location_options: " Sik \n\nYan\r\nSik",
  min_group_size: "5",
  retention_months: "24",
  two_step_for: "managers",
};
const measure = { code: "online_orders", label_en: "Online orders", label_ms: "Pesanan dalam talian", type: "count", unit: "orders", min: "0", max: "", needs_month: "yes" };
const messages = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => result.error?.issues.map((i) => [i.path.join("."), i.message]) ?? [];

describe("organisation settings", () => {
  it("tidies the prefix and the list of districts", () => {
    expect(organisationInput.parse(organisation)).toEqual({ ...organisation, participant_code_prefix: "YC", location_options: ["Sik", "Yan"], min_group_size: 5, retention_months: 24, second_approver: false, record_reading: false });
  });
  it("switches a rule on only when its box is ticked", () => {
    expect(organisationInput.parse({ ...organisation, second_approver: "yes" })).toMatchObject({ second_approver: true, record_reading: false });
    expect(organisationInput.parse({ ...organisation, record_reading: "yes" })).toMatchObject({ second_approver: false, record_reading: true });
  });
  it("never lets the smallest group go under three", () => {
    expect(messages(organisationInput.safeParse({ ...organisation, min_group_size: "2" }))).toEqual([["min_group_size", "settings.minGroupRule"]]);
    expect(messages(organisationInput.safeParse({ ...organisation, min_group_size: "" }))).toEqual([["min_group_size", "settings.minGroupRule"]]);
    expect(messages(organisationInput.safeParse({ ...organisation, min_group_size: "4.5" }))).toEqual([["min_group_size", "settings.minGroupRule"]]);
  });
  it("asks for at least one district", () => {
    expect(messages(organisationInput.safeParse({ ...organisation, location_options: " \n " }))).toEqual([["location_options", "settings.locationsRule"]]);
  });
});

describe("a new business measure", () => {
  it("takes its unit from its type, so unlike amounts are never compared", () => {
    expect(measureUnit(measureInput.parse(measure))).toBe("orders");
    expect(measureUnit(measureInput.parse({ ...measure, type: "currency", unit: "" }))).toBe("MYR_PER_MONTH");
    expect(measureUnit(measureInput.parse({ ...measure, type: "currency", unit: "", needs_month: undefined }))).toBe("MYR");
    expect(measureUnit(measureInput.parse({ ...measure, type: "scale", min: "1", max: "5" }))).toBe("SCORE_1_5");
  });
  it("keeps an empty limit apart from zero", () => {
    expect(measureInput.parse(measure)).toMatchObject({ min: 0, max: null });
    expect(measureInput.parse({ ...measure, type: "currency", min: "" })).toMatchObject({ min: null });
  });
  it("explains what is missing", () => {
    expect(messages(measureInput.safeParse({ ...measure, unit: "" }))).toEqual([["unit", "measures.unitRule"]]);
    expect(messages(measureInput.safeParse({ ...measure, type: "scale", max: "" }))).toEqual([["max", "measures.scaleRule"]]);
    expect(messages(measureInput.safeParse({ ...measure, min: "5", max: "5" }))).toEqual([["max", "measures.rangeOrder"]]);
    expect(messages(measureInput.safeParse({ ...measure, min: "low" }))).toEqual([["min", "measures.rangeRule"]]);
    expect(messages(measureInput.safeParse({ ...measure, code: "Online" }))).toEqual([["code", "measures.codeRule"]]);
  });
  it("reads a list of choices and names the line that is wrong", () => {
    expect(readChoices("capital | Access to capital | Akses kepada modal\n\n time|Time|Masa ")).toEqual({
      choices: [
        { code: "capital", en: "Access to capital", ms: "Akses kepada modal" },
        { code: "time", en: "Time", ms: "Masa" },
      ],
    });
    expect(readChoices("capital | Access to capital | Akses kepada modal\ntime | Time")).toEqual({ badLine: 2 });
    expect(readChoices("time | Time | Masa\ntime | Hours | Jam")).toEqual({ badLine: 2 });
  });
});
