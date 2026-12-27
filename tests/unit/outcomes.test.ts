import { describe, expect, it } from "vitest";
import { buildFigures } from "@/domain/metrics";
import { FU30, POST, PRE, PROFIT, facts, filters, outcome, person } from "../helpers/facts";

const compare = (outcomes: ReturnType<typeof outcome>[], ids: string[], overrides = {}) =>
  buildFigures(facts({ enrolments: ids.map((id) => person(id)), indicators: [PROFIT], outcomes, ...overrides }), filters({ comparisonWaveId: FU30 })).outcomes[0]!;

describe("paired financial outcomes", () => {
  it("keeps a negative starting profit and leaves its relative change out", () => {
    const result = compare([outcome("p1", PRE, -200), outcome("p1", FU30, 300), outcome("p2", PRE, 1000), outcome("p2", FU30, 1500)], ["p1", "p2"]);
    expect(result.paired).toMatchObject({ numerator: 2, denominator: 2 });
    expect(result.results).toMatchObject({
      medianChange: 500,
      totalBefore: 800,
      totalAfter: 1800,
      increased: 2,
      relative: { n: 1, unavailable: 1, median: 50 },
    });
  });

  it("keeps zero, missing and declined distinct", () => {
    const result = compare(
      [
        outcome("zero", PRE, 0),
        outcome("zero", FU30, 0),
        outcome("missing", PRE, 500),
        outcome("missing", FU30, null),
        outcome("declined", PRE, 500),
        outcome("declined", FU30, null, { state: "declined" }),
      ],
      ["zero", "missing", "declined", "never-asked"],
    );
    expect(result.baseline).toEqual({ recorded: 3, declined: 0, missing: 1 });
    expect(result.comparison).toEqual({ recorded: 1, declined: 1, missing: 2 });
    expect(result.results).toMatchObject({ medianChange: 0, unchanged: 1, totalBefore: 0, relative: { n: 0, unavailable: 1, median: null } });
  });

  it("does not compare different units or an earlier month", () => {
    const result = compare(
      [
        outcome("unit", PRE, 100),
        outcome("unit", FU30, 200, { unit: "USD" }),
        outcome("month", PRE, 100, { referenceMonth: "2027-03-01" }),
        outcome("month", FU30, 200, { referenceMonth: "2027-03-01" }),
        outcome("no-month", PRE, 100, { referenceMonth: null }),
        outcome("no-month", FU30, 200),
      ],
      ["unit", "month", "no-month"],
    );
    expect(result).toMatchObject({ paired: { numerator: 0, denominator: 3 }, notComparable: 3, results: null });
  });

  it("uses only people with current permission", () => {
    const enrolments = [person("p1"), person("p2", { permission: "withdrawn" })];
    const outcomes = ["p1", "p2"].flatMap((id) => [outcome(id, PRE, 100), outcome(id, FU30, 150)]);
    const result = buildFigures(facts({ enrolments, indicators: [PROFIT], outcomes }), filters({ comparisonWaveId: FU30 })).outcomes[0]!;
    expect(result.paired).toMatchObject({ numerator: 1, denominator: 1 });
    expect(result.results!.totalAfter).toBe(150);
  });

  it("moves to the latest follow-up with data when the chosen wave has none, and says which", () => {
    const outcomes = [outcome("p1", PRE, 100), outcome("p1", FU30, 150)];
    const result = buildFigures(facts({ enrolments: [person("p1")], indicators: [PROFIT], outcomes }), filters({ comparisonWaveId: POST })).outcomes[0]!;
    expect(result.comparisonWaveId).toBe(FU30);
    expect(result.results!.medianChange).toBe(50);
  });

  it("counts coded answers without scoring them", () => {
    const challenges = { ...PROFIT, id: "challenges", code: "business_challenges", valueType: "codes" as const, unit: "codes", needsMonth: false };
    const answer = (id: string, wave: string, codes: string[]) => outcome(id, wave, null, { indicatorId: "challenges", state: "recorded", codes, unit: "codes", source: "self_reported" });
    const [codes] = buildFigures(
      facts({ enrolments: [person("p1"), person("p2")], indicators: [challenges], outcomes: [answer("p1", PRE, ["cash_flow", "time"]), answer("p2", PRE, ["time"]), answer("p1", FU30, [])] }),
      filters({ comparisonWaveId: FU30 }),
    ).codes;
    expect(codes!.baseline).toEqual({ answered: 2, counts: { cash_flow: 1, time: 2 } });
    expect(codes!.comparison).toEqual({ answered: 1, counts: {} });
  });
});
