import { describe, expect, it } from "vitest";
import { buildFigures, groupPairs, type Filters, type ProgrammeFacts } from "@/domain/metrics";
import { axisTicks } from "@/domain/metrics/ticks";
import { createI18n } from "@/i18n";
import { pairedChart } from "@/domain/report/charts";
import { facts, filters, outcome, person, POST, PRE, PROFIT, score, specifiedProgramme, SPECIFIED_PAIRS, V1, ZERO_TO_TEN } from "../helpers/facts";

function withPairs(pairs: [number, number][], overrides: Partial<ProgrammeFacts> = {}, chosen: Partial<Filters> = {}) {
  return buildFigures(
    facts({
      enrolments: pairs.map((_, i) => person(`p${i}`)),
      scores: pairs.flatMap(([pre, post], i) => [score(`p${i}`, PRE, pre), score(`p${i}`, POST, post)]),
      ...overrides,
    }),
    filters(chosen),
  );
}

describe("rows of the before and after chart", () => {
  it("shows the six combinations of the demonstration with the right number of people", () => {
    const { kind, groups } = groupPairs(buildFigures(specifiedProgramme(), filters()).people, ZERO_TO_TEN);
    expect(kind).toBe("exact");
    expect(groups.map((g) => [g.pre, g.post, g.n])).toEqual(SPECIFIED_PAIRS);
    expect(groups.reduce((sum, g) => sum + g.n, 0)).toBe(20);
  });

  it("leaves out people without a pair", () => {
    const figures = buildFigures(facts({ enrolments: [person("a"), person("b")], scores: [score("a", PRE, 4), score("b", PRE, 4), score("b", POST, 7)] }), filters());
    expect(groupPairs(figures.people, ZERO_TO_TEN).groups).toEqual([{ n: 1, pre: 4, post: 7, from: 4, to: 4, change: "improved" }]);
  });

  it("groups by starting score when there are too many combinations, without losing anyone", () => {
    const pairs = Array.from({ length: 40 }, (_, i): [number, number] => [(i % 21) / 2, ((i * 7) % 21) / 2]);
    const { kind, groups } = groupPairs(withPairs(pairs).people, ZERO_TO_TEN);
    expect(kind).toBe("band");
    expect(groups.length).toBeLessThanOrEqual(10);
    expect(groups.reduce((sum, g) => sum + g.n, 0)).toBe(40);
    expect(groups.at(-1)).toMatchObject({ from: 9, to: 10 });
    for (const g of groups) {
      expect(g.pre).toBeGreaterThanOrEqual(g.from);
      expect(g.pre).toBeLessThanOrEqual(g.to);
    }
  });

  it("calls a fall an improvement when lower is better", () => {
    const scale = { min: 0, max: 10, direction: "lower_is_better" } as const;
    const { people } = withPairs([[8, 3]], { scales: { [V1]: scale } });
    expect(groupPairs(people, scale).groups[0]!.change).toBe("improved");
  });

  it("writes the numbers in words for people who cannot see the drawing", () => {
    const chart = pairedChart(createI18n("ms"), withPairs([[4, 7.5]]).people, ZERO_TO_TEN);
    expect(chart.rows[0]).toMatchObject({ people: "1", from: "4", to: "7.5", spoken: "daripada 4 kepada 7.5", gain: "+3.5" });
  });
});

describe("axis marks", () => {
  it.each([
    [0, 10, [0, 2, 4, 6, 8, 10]],
    [0, 100, [0, 20, 40, 60, 80, 100]],
    [1, 5, [1, 2, 3, 4, 5]],
    [0, 25, [0, 5, 10, 15, 20, 25]],
    [-5, 5, [-4, -2, 0, 2, 4]],
    [0, 1, [0, 0.2, 0.4, 0.6, 0.8, 1]],
    [3, 3, [3]],
  ])("from %d to %d", (min, max, marks) => {
    expect(axisTicks(min, max)).toEqual(marks);
  });
});

describe("answers to business questions at each point", () => {
  it("counts recorded and declined answers of eligible people only", () => {
    const figures = buildFigures(
      facts({
        enrolments: [person("a"), person("b"), person("c", { permission: "withdrawn" })],
        indicators: [PROFIT],
        outcomes: [outcome("a", PRE, 0), outcome("b", PRE, null, { state: "declined" }), outcome("c", PRE, 500)],
      }),
      filters(),
    );
    const baseline = figures.outcomeCoverage[0]!.waves.find((w) => w.waveId === PRE)!;
    expect(baseline).toMatchObject({ recorded: 1, declined: 1, coverage: { numerator: 1, denominator: 2, percent: 50 } });
  });
});
