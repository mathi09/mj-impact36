import { describe, expect, it } from "vitest";
import { buildFigures, rate, type ProgrammeFacts } from "@/domain/metrics";
import { compareOutcomes, compareReach, compareScores, fullestOutcomeWave, groupByProgramme, groupByYear, laterWaves } from "@/domain/metrics/across";
import { facts, filters, outcome, person, POST, PRE, PROFIT, score, specifiedProgramme, V1, V2 } from "../helpers/facts";

/** A second programme. Its measurement points, cohorts and people have other IDs. */
function another(overrides: Partial<ProgrammeFacts> = {}): ProgrammeFacts {
  const cohorts = [{ id: "cohort-x", code: "X", name: "Cohort X", startsOn: "2025-11-03", endsOn: "2025-11-05" }];
  return facts({
    cohorts,
    waves: [
      { id: "x-pre", code: "baseline", kind: "baseline", dayOffset: 0, position: 1, isActive: true },
      { id: "x-post", code: "post", kind: "post", dayOffset: 0, position: 2, isActive: true },
      { id: "x-30", code: "fu30", kind: "follow_up", dayOffset: 30, position: 3, isActive: true },
      { id: "x-180", code: "fu180", kind: "follow_up", dayOffset: 180, position: 4, isActive: true },
    ],
    targets: [],
    enrolments: ["x1", "x2", "x3"].map((id) => person(id, { cohortId: "cohort-x" })),
    scores: [
      score("x1", "x-pre", 4),
      score("x1", "x-post", 6),
      score("x2", "x-pre", 5),
      score("x2", "x-post", 5),
      score("x3", "x-pre", 2),
    ],
    ...overrides,
  });
}

const pilot = { key: "pilot", facts: specifiedProgramme() };
const earlier = { key: "earlier", facts: another() };

describe("programmes side by side", () => {
  it("shows for each programme what its own dashboard shows", () => {
    const [table, ...others] = compareScores(groupByProgramme([pilot, earlier]), "post");
    expect(others).toEqual([]);
    expect(table!.versionId).toBe(V1);
    expect(table!.rows.map((r) => r.key)).toEqual(["pilot", "earlier"]);
    expect(table!.rows[0]!.comparison).toEqual(buildFigures(pilot.facts, filters()).comparison);
    expect(table!.rows[1]!.comparison).toEqual(buildFigures(earlier.facts, filters({ baselineWaveId: "x-pre", comparisonWaveId: "x-post" })).comparison);
    expect(table!.rows[1]!.comparison.results).toMatchObject({ preMean: 4.5, postMean: 5.5, gainMean: 1, improved: 1, unchanged: 1 });
  });

  it("never puts two assessment versions in one table", () => {
    const newer = another({ scores: [score("x1", "x-pre", 4, { instrumentVersionId: V2 }), score("x1", "x-post", 9, { instrumentVersionId: V2 })] });
    const tables = compareScores(groupByProgramme([pilot, { key: "newer", facts: newer }]), "post");
    expect(tables.map((t) => [t.versionId, t.rows.map((r) => r.key)])).toEqual([
      [V1, ["pilot"]],
      [V2, ["newer"]],
    ]);
  });

  it("keeps a programme that changed its version half way in both tables, and says so", () => {
    const mixed = another({
      scores: [
        score("x1", "x-pre", 4),
        score("x1", "x-post", 6),
        score("x2", "x-pre", 4, { instrumentVersionId: V2 }),
        score("x2", "x-post", 9, { instrumentVersionId: V2 }),
      ],
    });
    const tables = compareScores(groupByProgramme([{ key: "mixed", facts: mixed }]), "post");
    expect(tables.map((t) => [t.versionId, t.rows[0]!.comparison.matched, t.rows[0]!.comparison.versionMismatch])).toEqual([
      [V1, 1, 1],
      [V2, 1, 1],
    ]);
  });

  it("leaves out scores of people without permission, also when choosing the tables", () => {
    const closed = another({ enrolments: ["x1", "x2", "x3"].map((id) => person(id, { cohortId: "cohort-x", permission: "withdrawn" })) });
    expect(compareScores(groupByProgramme([{ key: "closed", facts: closed }]), "post")).toEqual([]);
    expect(compareReach(groupByProgramme([{ key: "closed", facts: closed }]))[0]).toMatchObject({ enrolled: 3, eligible: 0 });
  });

  it("has no result, and no zero, where nobody has both scores", () => {
    const row = compareScores(groupByProgramme([pilot, earlier]), "fu30")[0]!.rows[1]!;
    expect(row.comparison).toMatchObject({ matched: 0, preOnly: 3, results: null });
  });

  it("offers every later point that is in use, in the order of time", () => {
    expect(laterWaves(groupByProgramme([pilot, earlier])).map((w) => w.code)).toEqual(["post", "fu30", "fu180"]);
  });

  it("compares attendance as the dashboard does", () => {
    const held = another({
      sessions: [{ id: "s1", cohortId: "cohort-x", kind: "training", status: "delivered", date: "2025-11-03" }],
      attendance: [
        { sessionId: "s1", enrolmentId: "x1", status: "present" },
        { sessionId: "s1", enrolmentId: "x2", status: "absent" },
        { sessionId: "s1", enrolmentId: "x3", status: "unmarked" },
      ],
    });
    expect(compareReach(groupByProgramme([{ key: "held", facts: held }]))).toEqual([
      {
        key: "held",
        enrolled: 3,
        eligible: 3,
        training: 1,
        attendedTraining: rate(1, 3),
        attendanceRate: rate(1, 2),
      },
    ]);
  });
});

describe("years side by side", () => {
  it("counts people in the year their cohort started, across programmes", () => {
    const both = another({
      cohorts: [
        { id: "cohort-x", code: "X", name: "Cohort X", startsOn: "2026-12-28", endsOn: "2027-01-04" },
        { id: "cohort-y", code: "Y", name: "Cohort Y", startsOn: "2027-01-03", endsOn: "2027-01-05" },
      ],
      enrolments: [person("x1", { cohortId: "cohort-x" }), person("x2", { cohortId: "cohort-y" }), person("x3", { cohortId: "cohort-y" })],
    });
    const years = groupByYear([pilot, { key: "both", facts: both }]);
    expect(years.map((y) => [y.key, y.facts.enrolments.length])).toEqual([
      ["2026", 1],
      ["2027", 26],
    ]);
    const [table] = compareScores(years, "post");
    expect(table!.rows[0]!.comparison).toMatchObject({ matched: 1, results: { gainMean: 2 } });
    // 20 pairs with a total gain of 91 points, and one pair without a change.
    const { matched, results } = table!.rows[1]!.comparison;
    expect(matched).toBe(21);
    expect(results!.gainMean).toBeCloseTo(91 / 21, 10);
    expect(results!.unchanged).toBe(1);
  });

  it("gives one programme in one year the figures of its dashboard", () => {
    const [year] = groupByYear([pilot]);
    const own = buildFigures(pilot.facts, filters());
    expect(compareScores([year!], "post")[0]!.rows[0]!.comparison).toEqual({ ...own.comparison, targets: [] });
  });
});

describe("business values side by side", () => {
  const withProfit = (scale: number, wave: string): ProgrammeFacts =>
    another({
      indicators: [PROFIT],
      outcomes: ["x1", "x2"].flatMap((id, i) => [
        outcome(id, "x-pre", 100 * i, { referenceMonth: "2025-10-01" }),
        outcome(id, wave, 100 * i + scale * (i + 1), { referenceMonth: "2026-03-01" }),
      ]),
    });
  const groups = groupByProgramme([
    { key: "one", facts: withProfit(10, "x-30") },
    { key: "two", facts: withProfit(50, "x-180") },
  ]);
  const at = (code: string) => compareOutcomes(groups, code)[0]!.rows.map((r) => [r.key, r.outcome.paired.numerator, r.outcome.results?.medianChange ?? null]);

  it("compares every row at the same point, even if another point has values", () => {
    expect(at("fu30")).toEqual([
      ["one", 2, 15],
      ["two", 0, null],
    ]);
    expect(at("fu180")).toEqual([
      ["one", 0, null],
      ["two", 2, 75],
    ]);
  });

  it("opens on the point with the most values, or on none", () => {
    expect(fullestOutcomeWave(groups)).toBe("fu30");
    const more = groupByProgramme([{ key: "three", facts: withProfit(20, "x-180") }]);
    expect(fullestOutcomeWave([...groups, ...more])).toBe("fu180");
    expect(fullestOutcomeWave(groupByProgramme([pilot]))).toBeNull();
  });
});

it("changes nothing in the facts it was given", () => {
  const before = structuredClone(pilot.facts);
  groupByYear([pilot, earlier]);
  expect(pilot.facts).toEqual(before);
  expect(before.scores.some((s) => s.waveId === PRE)).toBe(true);
  expect(before.scores.some((s) => s.waveId === POST)).toBe(true);
});
