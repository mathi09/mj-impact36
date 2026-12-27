import { describe, expect, it } from "vitest";
import { buildFigures, highestReachableBaseline, individualChange, largestRelativeGain, roundForDisplay } from "@/domain/metrics";
import {
  AT_LEAST_50,
  FU30,
  MORE_THAN_50,
  POST,
  PRE,
  V1,
  V2,
  ZERO_TO_TEN,
  facts,
  filters,
  person,
  score,
  specifiedProgramme,
} from "../helpers/facts";

const one = (pre: number, post: number, overrides = {}) =>
  buildFigures(facts({ enrolments: [person("p1")], scores: [score("p1", PRE, pre), score("p1", POST, post)], ...overrides }), filters());

describe("the specified pilot of 24 people", () => {
  const { comparison } = buildFigures(specifiedProgramme(), filters());

  it("counts everyone once", () => {
    expect(comparison).toMatchObject({ enrolled: 24, eligible: 24, matched: 20, preOnly: 2, postOnly: 1, neither: 1 });
    expect(comparison.matched + comparison.preOnly + comparison.postOnly + comparison.neither).toBe(comparison.eligible);
  });

  it("reports matched coverage of 83.33%", () => {
    expect(comparison.coverage).toMatchObject({ numerator: 20, denominator: 24 });
    expect(roundForDisplay(comparison.coverage.percent!, 2)).toBe(83.33);
  });

  it("uses the same 20 people for both means", () => {
    const r = comparison.results!;
    expect(r.preMean).toBe(4.65);
    expect(r.postMean).toBe(9.2);
    expect(r.gainMean).toBe(4.55);
    expect(r).toMatchObject({ improved: 20, unchanged: 0, declined: 0, gainMin: 3, gainMax: 6, gainMedian: 5 });
  });

  it("keeps more than 50% apart from at least 50%", () => {
    const [moreThan, atLeast] = comparison.targets;
    expect(moreThan!.met).toMatchObject({ numerator: 18, denominator: 20, percent: 90 });
    expect(atLeast!.met).toMatchObject({ numerator: 20, denominator: 20, percent: 100 });
    expect(moreThan!.goalMet).toBe(true);
    expect(atLeast!.goalMet).toBeNull();
  });
});

describe("individual changes", () => {
  it("reads 4 to 7 as 3 points, 30 percentage points of the scale maximum and 75% relative improvement", () => {
    expect(individualChange(4, 7, ZERO_TO_TEN)).toEqual({ gain: 3, scalePoints: 30, relativeGain: 75, change: "improved" });
    expect(one(4, 7).people[0]).toMatchObject({ gain: 3, relativeGain: 75, change: "improved" });
  });

  it("gives no relative change from zero or below, and keeps the sign of a loss", () => {
    expect(individualChange(0, 4, ZERO_TO_TEN)).toEqual({ gain: 4, scalePoints: 40, relativeGain: null, change: "improved" });
    expect(individualChange(-2, 1, { min: -5, max: 5, direction: "higher_is_better" })).toEqual({ gain: 3, scalePoints: 60, relativeGain: null, change: "improved" });
    expect(individualChange(8, 6, ZERO_TO_TEN)).toEqual({ gain: -2, scalePoints: -20, relativeGain: -25, change: "declined" });
    expect(individualChange(-3, -1, { min: -5, max: 0, direction: "lower_is_better" })).toMatchObject({ gain: 2, scalePoints: null, change: "declined" });
  });

  it("keeps the absolute change for a baseline of zero and leaves relative change out", () => {
    const { comparison, people } = one(0, 4);
    expect(people[0]).toMatchObject({ match: "matched", gain: 4, relativeGain: null, change: "improved" });
    expect(comparison.results!.gainMean).toBe(4);
    expect(comparison.results!.relative).toEqual({ n: 0, unavailable: 1, mean: null, median: null });
    expect(comparison.targets[0]).toMatchObject({ met: { numerator: 0, denominator: 0, percent: null }, unavailable: 1, goalMet: null });
  });

  it("reads 4 to 4 as unchanged", () => {
    const { comparison, people } = one(4, 4);
    expect(people[0]).toMatchObject({ gain: 0, relativeGain: 0, change: "unchanged" });
    expect(comparison.results).toMatchObject({ improved: 0, unchanged: 1, declined: 0 });
  });

  it("reads 8 to 6 as a decline and keeps the sign", () => {
    const { comparison, people } = one(8, 6);
    expect(people[0]).toMatchObject({ gain: -2, relativeGain: -25, change: "declined" });
    expect(comparison.results).toMatchObject({ gainMean: -2, declined: 1 });
    expect(comparison.targets.map((t) => t.met.numerator)).toEqual([0, 0]);
  });

  it("treats a fall as better when the scale runs that way", () => {
    const scales = { [V1]: { min: 0, max: 10, direction: "lower_is_better" as const } };
    const { comparison, people } = one(8, 4, { scales });
    expect(people[0]).toMatchObject({ gain: -4, change: "improved" });
    expect(comparison.targets.map((t) => t.met.numerator)).toEqual([0, 1]);
  });

  it("decides a target on exact values, not rounded or floating point ones", () => {
    // 0.1 to 0.15 is exactly 50%, although 0.15 - 0.1 is not 0.05 in floating point.
    expect(one(0.1, 0.15).comparison.targets.map((t) => t.met.numerator)).toEqual([0, 1]);
    // 6.001 to 9.001 is 49.99%, which a rounded display would show as 50.0%.
    expect(one(6.001, 9.001).comparison.targets.map((t) => t.met.numerator)).toEqual([0, 0]);
    expect(one(5.999, 8.999).comparison.targets.map((t) => t.met.numerator)).toEqual([1, 1]);
  });

  it("does not let the group mean decide who met a target", () => {
    const enrolments = [person("p1"), person("p2")];
    const scores = [score("p1", PRE, 1), score("p1", POST, 9), score("p2", PRE, 8), score("p2", POST, 8)];
    const { comparison } = buildFigures(facts({ enrolments, scores }), filters());
    // Means move from 4.5 to 8.5, a rise of 89%, yet only one of two people met the target.
    expect(comparison.targets[1]!.met).toMatchObject({ numerator: 1, denominator: 2 });
  });
});

describe("who can be compared", () => {
  it("shows no results at all when nobody has both assessments", () => {
    const { comparison } = buildFigures(
      facts({ enrolments: [person("p1"), person("p2")], scores: [score("p1", PRE, 4), score("p2", POST, 7)] }),
      filters(),
    );
    expect(comparison.results).toBeNull();
    expect(comparison).toMatchObject({ matched: 0, preOnly: 1, postOnly: 1 });
    expect(comparison.coverage).toEqual({ numerator: 0, denominator: 2, percent: 0 });
    expect(JSON.stringify(comparison)).not.toMatch(/NaN|Infinity/);
  });

  it("gives no percentage for an empty programme", () => {
    const { comparison } = buildFigures(facts(), filters());
    expect(comparison.coverage).toEqual({ numerator: 0, denominator: 0, percent: null });
    expect(comparison.results).toBeNull();
  });

  it("never pairs scores from different instrument versions", () => {
    const { comparison } = buildFigures(
      facts({ enrolments: [person("p1")], scores: [score("p1", PRE, 4), score("p1", POST, 9, { instrumentVersionId: V2 })] }),
      filters(),
    );
    expect(comparison).toMatchObject({ matched: 0, preOnly: 1, versionMismatch: 1, results: null });
  });

  it("does not accept a baseline from another version either", () => {
    const { comparison } = buildFigures(
      facts({ enrolments: [person("p1")], scores: [score("p1", PRE, 4, { instrumentVersionId: V2 }), score("p1", POST, 9)] }),
      filters(),
    );
    expect(comparison).toMatchObject({ matched: 0, postOnly: 1, versionMismatch: 1, results: null });
  });

  it("matches on enrolment, whatever the order of the rows", () => {
    const programme = specifiedProgramme();
    const shuffled = { ...programme, scores: [...programme.scores].reverse(), enrolments: [...programme.enrolments].reverse() };
    expect(buildFigures(shuffled, filters()).comparison).toEqual(buildFigures(programme, filters()).comparison);
  });

  it("keeps missing and declined answers out of the pairs and counts them separately", () => {
    const enrolments = [person("p1"), person("p2"), person("p3")];
    const scores = [
      score("p1", PRE, 0),
      score("p1", POST, 5),
      score("p2", PRE, 5),
      score("p2", POST, null, { state: "declined" }),
      score("p3", PRE, 5),
      score("p3", POST, null),
    ];
    const { comparison } = buildFigures(facts({ enrolments, scores }), filters());
    expect(comparison).toMatchObject({ matched: 1, preOnly: 2, declinedToAnswer: { pre: 0, post: 1 } });
    expect(comparison.results!.preMean).toBe(0);
  });

  it("excludes people without current permission and says why", () => {
    const enrolments = [
      person("p1"),
      person("p2", { permission: "declined" }),
      person("p3", { permission: "withdrawn" }),
      person("p4", { permission: "not_recorded" }),
    ];
    const scores = enrolments.flatMap((e) => [score(e.enrolmentId, PRE, 4), score(e.enrolmentId, POST, 8)]);
    const { comparison, people } = buildFigures(facts({ enrolments, scores }), filters());
    expect(comparison).toMatchObject({ enrolled: 4, eligible: 1, matched: 1, excluded: { total: 3, declined: 1, withdrawn: 1, notRecorded: 1 } });
    expect(comparison.coverage).toMatchObject({ numerator: 1, denominator: 1 });
    // Scores of excluded people do not even reach the detail rows.
    expect(people.filter((p) => p.match === "excluded").every((p) => p.pre === null && p.post === null)).toBe(true);
  });

  it("keeps people who left the programme in the enrolment total", () => {
    const { comparison } = buildFigures(facts({ enrolments: [person("p1"), person("p2", { status: "withdrawn" })] }), filters());
    expect(comparison).toMatchObject({ enrolled: 2, leftProgramme: 1, eligible: 2 });
  });

  it("applies the period to the later assessment and keeps its baseline", () => {
    const enrolments = [person("p1"), person("p2")];
    const scores = [
      score("p1", PRE, 4, { assessedOn: "2026-11-02" }),
      score("p1", POST, 8, { assessedOn: "2027-02-10" }),
      score("p2", PRE, 5, { assessedOn: "2026-11-02" }),
      score("p2", POST, 9, { assessedOn: "2027-01-10" }),
    ];
    const { comparison } = buildFigures(facts({ enrolments, scores }), filters({ period: { from: "2027-02-01", to: "2027-02-28" } }));
    expect(comparison).toMatchObject({ matched: 1, preOnly: 1, outsidePeriod: 1, eligible: 2 });
    expect(comparison.results).toMatchObject({ preMean: 4, postMean: 8 });
  });

  it("narrows to one cohort", () => {
    const programme = specifiedProgramme();
    const a = buildFigures(programme, filters({ cohortId: "cohort-a" })).comparison;
    const b = buildFigures(programme, filters({ cohortId: "cohort-b" })).comparison;
    expect(a.enrolled + b.enrolled).toBe(24);
    expect(a.matched + b.matched).toBe(20);
  });
});

describe("order of the groups", () => {
  const groups = (district: string | null, ageBand: string | null, businessStage: string | null) => ({ district, ageBand, businessSector: null, businessStage });
  const source = facts({
    cohorts: [
      { id: "z", code: "KDEP-A", name: "First", startsOn: "2027-01-05", endsOn: "2027-01-07" },
      { id: "a", code: "KDEP-B", name: "Second", startsOn: "2027-01-05", endsOn: "2027-01-07" },
    ],
    enrolments: [
      person("p1", { cohortId: "a", groups: groups("Kulim", "45-54", "established") }),
      person("p2", { cohortId: "a", groups: groups("Kulim", "45-54", "growing") }),
      person("p3", { cohortId: "z", groups: groups("Baling", "18-24", "idea") }),
      person("p4", { cohortId: "z", groups: groups(null, null, null) }),
      person("p5", { cohortId: "z", groups: groups(null, null, null) }),
      person("p6", { cohortId: "z", groups: groups(null, null, null) }),
    ],
    scores: ["p1", "p2", "p3", "p4", "p5", "p6"].flatMap((id) => [score(id, PRE, 4), score(id, POST, 8)]),
  });
  const keys = (dimension: string) => buildFigures(source, filters()).breakdowns.find((b) => b.dimension === dimension)!.groups.map((g) => g.key);

  it("follows the code of the cohort, not its hidden ID or size", () => {
    expect(keys("cohort")).toEqual(["z", "a"]);
  });
  it("goes from young to old and from idea to established business", () => {
    expect(keys("ageBand")).toEqual(["18-24", "45-54", null]);
    expect(keys("businessStage")).toEqual(["idea", "growing", "established", null]);
  });
  it("puts the largest district first and people without one last", () => {
    expect(keys("district")).toEqual(["Kulim", "Baling", null]);
  });
});

describe("ceiling of the scale", () => {
  it("flags people whose baseline is too high for the target", () => {
    const enrolments = [person("p1"), person("p2")];
    const scores = [score("p1", PRE, 8), score("p1", POST, 10), score("p2", PRE, 4), score("p2", POST, 7)];
    const [moreThan, atLeast] = buildFigures(facts({ enrolments, scores }), filters()).comparison.targets;
    expect(moreThan).toMatchObject({ unreachable: 1, baselines: 2, met: { numerator: 1, denominator: 2 } });
    expect(atLeast).toMatchObject({ unreachable: 1, baselines: 2 });
    expect(largestRelativeGain(8, ZERO_TO_TEN)).toBe(25);
  });

  it("treats the exact ceiling differently for more than and at least", () => {
    const scales = { [V1]: { min: 0, max: 9, direction: "higher_is_better" as const } };
    const [moreThan, atLeast] = one(6, 9, { scales }).comparison.targets;
    expect(moreThan!.unreachable).toBe(1);
    expect(atLeast!.unreachable).toBe(0);
    expect(highestReachableBaseline(AT_LEAST_50, scales[V1])).toBe(6);
    expect(roundForDisplay(highestReachableBaseline(MORE_THAN_50, ZERO_TO_TEN)!, 2)).toBe(6.67);
  });

  it("supports a target in score points", () => {
    const targets = [{ id: "t", measure: "score_gain" as const, operator: "at_least" as const, threshold: 3, goalShare: 50 }];
    expect(one(0, 3, { targets }).comparison.targets[0]).toMatchObject({ met: { numerator: 1, denominator: 1 }, unavailable: 0, goalMet: true });
  });
});

describe("coverage over several waves", () => {
  it("separates changing samples from the fixed cohort and counts what is not due yet", () => {
    const enrolments = [person("p1"), person("p2"), person("p3", { cohortId: "cohort-b" })];
    const scores = [
      score("p1", PRE, 2),
      score("p1", POST, 6),
      score("p1", FU30, 7),
      score("p2", PRE, 4),
      score("p2", POST, 8),
      score("p3", PRE, 6),
      score("p3", POST, 10),
    ];
    const { waves } = buildFigures(facts({ enrolments, scores }), filters());
    const fu30 = waves.coverage.find((w) => w.code === "fu30")!;
    // Cohort A finished on 20 January, so its 30-day wave was due. Cohort B's is due on 17 March.
    expect(fu30).toMatchObject({ recorded: 1, missing: 1, notYetDue: 1, coverage: { numerator: 1, denominator: 3 }, changingSampleMean: 7 });
    expect(waves.coverage[0]!.changingSampleMean).toBe(4);
    expect(waves.fixedCohort).toMatchObject({ n: 1 });
    expect(waves.fixedCohort!.waves.map((w) => w.mean)).toEqual([2, 6, 7]);
  });
});

describe("display rounding", () => {
  it("rounds half away from zero for either sign", () => {
    expect(roundForDisplay(0.125, 2)).toBe(0.13);
    expect(roundForDisplay(-0.125, 2)).toBe(-0.13);
    expect(roundForDisplay(1.005, 2)).toBe(1.01);
    expect(Object.is(roundForDisplay(-0.001, 2), 0)).toBe(true);
  });
});
