import { difference, median, medianOfDerived, rate, sum, toUnits } from "./exact";
import type { Id, IndicatorFact, OutcomeFact, Rate } from "./types";

export interface OutcomeStates {
  recorded: number;
  declined: number;
  /** Marked as missing, or never entered. */
  missing: number;
}

export interface OutcomeComparison {
  indicatorId: Id;
  /** Which later wave was compared with the baseline. */
  comparisonWaveId: Id;
  code: string;
  valueType: IndicatorFact["valueType"];
  unit: string;
  baseline: OutcomeStates;
  comparison: OutcomeStates;
  /** Same business, both waves, same unit, and a later reference month. */
  paired: Rate;
  /** Recorded at both waves but not comparable, for example because the units differ. */
  notComparable: number;
  results: {
    medianChange: number;
    totalBefore: number;
    totalAfter: number;
    increased: number;
    unchanged: number;
    decreased: number;
    /** Relative change needs a positive starting value. */
    relative: { n: number; unavailable: number; median: number | null };
    /** Pairs where both values were checked against a document. */
    documented: number;
  } | null;
}

export interface CodeFrequency {
  indicatorId: Id;
  comparisonWaveId: Id;
  code: string;
  baseline: { answered: number; counts: Record<string, number> };
  comparison: { answered: number; counts: Record<string, number> };
}

const states = (facts: OutcomeFact[], eligible: number): OutcomeStates => {
  const recorded = facts.filter((f) => f.state === "recorded").length;
  const declined = facts.filter((f) => f.state === "declined").length;
  return { recorded, declined, missing: eligible - recorded - declined };
};

const comparable = (before: OutcomeFact, after: OutcomeFact, indicator: IndicatorFact): boolean =>
  before.unit === after.unit &&
  (!indicator.needsMonth ||
    (before.referenceMonth !== null && after.referenceMonth !== null && after.referenceMonth > before.referenceMonth));

export function compareOutcome(input: {
  indicator: IndicatorFact;
  eligibleIds: Id[];
  outcomes: OutcomeFact[];
  baselineWaveId: Id;
  comparisonWaveId: Id;
}): OutcomeComparison {
  const { indicator } = input;
  const eligible = new Set(input.eligibleIds);
  const facts = input.outcomes.filter((o) => o.indicatorId === indicator.id && eligible.has(o.enrolmentId));
  const before = new Map(facts.filter((f) => f.waveId === input.baselineWaveId).map((f) => [f.enrolmentId, f]));
  const after = new Map(facts.filter((f) => f.waveId === input.comparisonWaveId).map((f) => [f.enrolmentId, f]));

  const both = [...before.values()].flatMap((b) => {
    const a = after.get(b.enrolmentId);
    return a && b.state === "recorded" && a.state === "recorded" && b.value !== null && a.value !== null ? [{ b, a }] : [];
  });
  const pairs = both.filter(({ b, a }) => comparable(b, a, indicator));
  const changes = pairs.map(({ b, a }) => difference(a.value!, b.value!));
  const positive = pairs.filter(({ b }) => b.value! > 0);

  return {
    indicatorId: indicator.id,
    comparisonWaveId: input.comparisonWaveId,
    code: indicator.code,
    valueType: indicator.valueType,
    unit: indicator.unit,
    baseline: states([...before.values()], eligible.size),
    comparison: states([...after.values()], eligible.size),
    paired: rate(pairs.length, eligible.size),
    notComparable: both.length - pairs.length,
    results:
      pairs.length === 0
        ? null
        : {
            medianChange: median(changes)!,
            totalBefore: sum(pairs.map(({ b }) => b.value!)),
            totalAfter: sum(pairs.map(({ a }) => a.value!)),
            increased: changes.filter((c) => c > 0).length,
            unchanged: changes.filter((c) => c === 0).length,
            decreased: changes.filter((c) => c < 0).length,
            relative: {
              n: positive.length,
              unavailable: pairs.length - positive.length,
              median: medianOfDerived(positive.map(({ b, a }) => (100 * (toUnits(a.value!) - toUnits(b.value!))) / toUnits(b.value!))),
            },
            documented: pairs.filter(({ b, a }) => b.source === "documented" && a.source === "documented").length,
          },
  };
}

/** Share of people naming each option. Used for coded answers such as business challenges. */
export function countCodes(input: {
  indicator: IndicatorFact;
  eligibleIds: Id[];
  outcomes: OutcomeFact[];
  baselineWaveId: Id;
  comparisonWaveId: Id;
}): CodeFrequency {
  const eligible = new Set(input.eligibleIds);
  const tally = (waveId: Id) => {
    const answered = input.outcomes.filter(
      (o) => o.indicatorId === input.indicator.id && o.waveId === waveId && o.state === "recorded" && o.codes !== null && eligible.has(o.enrolmentId),
    );
    const counts: Record<string, number> = {};
    for (const answer of answered) for (const code of answer.codes!) counts[code] = (counts[code] ?? 0) + 1;
    return { answered: answered.length, counts };
  };
  return {
    indicatorId: input.indicator.id,
    comparisonWaveId: input.comparisonWaveId,
    code: input.indicator.code,
    baseline: tally(input.baselineWaveId),
    comparison: tally(input.comparisonWaveId),
  };
}

export interface OutcomeCoverage {
  indicatorId: Id;
  /** How many eligible people have a value at each measurement point. The people can differ from point to point. */
  waves: { waveId: Id; recorded: number; declined: number; coverage: Rate }[];
}

export function outcomeCoverage(input: { indicators: IndicatorFact[]; waveIds: Id[]; outcomes: OutcomeFact[]; eligibleIds: Id[] }): OutcomeCoverage[] {
  const eligible = new Set(input.eligibleIds);
  return input.indicators.map((indicator) => ({
    indicatorId: indicator.id,
    waves: input.waveIds.map((waveId) => {
      const { recorded, declined } = states(
        input.outcomes.filter((o) => o.indicatorId === indicator.id && o.waveId === waveId && eligible.has(o.enrolmentId)),
        eligible.size,
      );
      return { waveId, recorded, declined, coverage: rate(recorded, eligible.size) };
    }),
  }));
}
