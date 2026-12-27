/**
 * Several programmes or years side by side. Every row comes from the functions
 * behind the dashboard, so a programme shows the same figures in both places.
 *
 * A measurement point has its own ID in each programme. Here it is known by its
 * code instead (baseline, post, fu30), which means the same in all of them.
 */
import { buildFigures, scopeToPeople, type Comparison } from "./index";
import { compareOutcome, type OutcomeComparison } from "./outcomes";
import type { Id, IndicatorFact, ProgrammeFacts, Rate, WaveFact } from "./types";

/** One row: a programme, or everyone whose cohort started in one year. */
export interface ComparedGroup {
  key: string;
  facts: ProgrammeFacts;
}

const BASELINE = "baseline";
const FILTERS = { cohortId: null, baselineWaveId: BASELINE, period: { from: null, to: null } };

function byWaveCode(facts: ProgrammeFacts): ProgrammeFacts {
  const codes = new Map(facts.waves.map((w) => [w.id, w.code]));
  return {
    ...facts,
    waves: facts.waves.map((w) => ({ ...w, id: w.code })),
    scores: facts.scores.map((s) => ({ ...s, waveId: codes.get(s.waveId)! })),
    outcomes: facts.outcomes.map((o) => ({ ...o, waveId: codes.get(o.waveId)! })),
  };
}

export const groupByProgramme = (programmes: ComparedGroup[]): ComparedGroup[] =>
  programmes.map(({ key, facts }) => ({ key, facts: byWaveCode(facts) }));

const startYear = (cohort: { startsOn: string }) => cohort.startsOn.slice(0, 4);

/** Puts people together by the year in which their cohort started, oldest year first. */
export function groupByYear(programmes: ComparedGroup[]): ComparedGroup[] {
  const parts = groupByProgramme(programmes).map((p) => p.facts);
  const years = [...new Set(parts.flatMap((p) => p.cohorts.map(startYear)))].sort();
  return years.map((year) => ({ key: year, facts: together(parts.map((part) => startedIn(part, year))) }));
}

function startedIn(facts: ProgrammeFacts, year: string): ProgrammeFacts {
  const cohorts = facts.cohorts.filter((c) => startYear(c) === year);
  const ids = new Set(cohorts.map((c) => c.id));
  return { ...scopeToPeople(facts, (e) => ids.has(e.cohortId)), cohorts, sessions: facts.sessions.filter((s) => ids.has(s.cohortId)) };
}

const distinct = <T extends { id: Id }>(items: T[]): T[] => items.filter((item, i) => items.findIndex((other) => other.id === item.id) === i);

function together(parts: ProgrammeFacts[]): ProgrammeFacts {
  return {
    today: parts[0]!.today,
    cohorts: parts.flatMap((p) => p.cohorts),
    waves: distinct(parts.flatMap((p) => p.waves)),
    enrolments: parts.flatMap((p) => p.enrolments),
    scores: parts.flatMap((p) => p.scores),
    scales: Object.assign({}, ...parts.map((p) => p.scales)),
    // A target belongs to one programme, so it says nothing about a year.
    targets: [],
    sessions: parts.flatMap((p) => p.sessions),
    attendance: parts.flatMap((p) => p.attendance),
    indicators: distinct(parts.flatMap((p) => p.indicators)),
    outcomes: parts.flatMap((p) => p.outcomes),
    followUps: parts.flatMap((p) => p.followUps),
  };
}

/** Every later measurement point that one of the groups uses, in the order of time. */
export function laterWaves(groups: ComparedGroup[]): WaveFact[] {
  const waves = distinct(groups.flatMap((g) => g.facts.waves).filter((w) => w.kind !== "baseline" && w.isActive));
  return waves.sort((a, b) => Number(a.kind !== "post") - Number(b.kind !== "post") || a.dayOffset - b.dayOffset);
}

export interface GroupReach {
  key: string;
  enrolled: number;
  eligible: number;
  training: number;
  attendedTraining: Rate;
  attendanceRate: Rate;
}

export function compareReach(groups: ComparedGroup[]): GroupReach[] {
  return groups.map(({ key, facts }) => {
    const { comparison, attendance } = buildFigures(facts, { ...FILTERS, comparisonWaveId: BASELINE, instrumentVersionId: null });
    return {
      key,
      enrolled: comparison.enrolled,
      eligible: comparison.eligible,
      training: attendance.sessions.training,
      attendedTraining: attendance.attendedTraining,
      attendanceRate: attendance.attendanceRate,
    };
  });
}

export interface VersionRows {
  versionId: Id;
  /** Only groups in which somebody answered this version. */
  rows: { key: string; comparison: Comparison }[];
}

/** One list for each assessment version, because scores from different versions are never compared. */
export function compareScores(groups: ComparedGroup[], waveCode: string): VersionRows[] {
  const used = groups.map(({ facts }) => {
    const eligible = new Set(facts.enrolments.filter((e) => e.permission === "granted").map((e) => e.enrolmentId));
    return new Set(
      facts.scores.filter((s) => s.state === "recorded" && (s.waveId === BASELINE || s.waveId === waveCode) && eligible.has(s.enrolmentId)).map((s) => s.instrumentVersionId),
    );
  });
  const versions = [...new Set(used.flatMap((ids) => [...ids]))];
  return versions.map((versionId) => ({
    versionId,
    rows: groups
      .filter((_, i) => used[i]!.has(versionId))
      .map(({ key, facts }) => ({
        key,
        comparison: buildFigures(facts, { ...FILTERS, comparisonWaveId: waveCode, instrumentVersionId: versionId }).comparison,
      })),
  }));
}

export interface IndicatorRows {
  indicator: IndicatorFact;
  rows: { key: string; outcome: OutcomeComparison }[];
}

/** Business values at exactly one later point, so that 30 days are never set beside 180 days. */
export function compareOutcomes(groups: ComparedGroup[], waveCode: string): IndicatorRows[] {
  const indicators = distinct(groups.flatMap((g) => g.facts.indicators)).filter((i) => i.valueType !== "codes");
  return indicators.map((indicator) => ({
    indicator,
    rows: groups.map(({ key, facts }) => ({
      key,
      outcome: compareOutcome({
        indicator,
        eligibleIds: facts.enrolments.filter((e) => e.permission === "granted").map((e) => e.enrolmentId),
        outcomes: facts.outcomes,
        baselineWaveId: BASELINE,
        comparisonWaveId: waveCode,
      }),
    })),
  }));
}

/** The later point with the most business values to compare. The earlier one wins a tie. null when there are none. */
export function fullestOutcomeWave(groups: ComparedGroup[]): string | null {
  let best: { code: string; pairs: number } | null = null;
  for (const { code } of laterWaves(groups)) {
    const pairs = compareOutcomes(groups, code).reduce((total, i) => total + i.rows.reduce((n, r) => n + r.outcome.paired.numerator, 0), 0);
    if (pairs > (best?.pairs ?? 0)) best = { code, pairs };
  }
  return best?.code ?? null;
}
