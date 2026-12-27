/**
 * The only place where programme figures are calculated.
 *
 * Dashboard, participant lists, reports and exports all call buildFigures with
 * the same facts and filters, so a number cannot mean two things.
 *
 * Raise FORMULA_VERSION whenever a definition changes. Approved reports keep
 * the version they were calculated with.
 */

import { AGE_BANDS, BUSINESS_STAGES } from "../options";
import { summariseAttendance, type AttendanceSummary } from "./attendance";
import { breakDownBy, type Breakdown } from "./breakdown";
import { compareParticipants, summariseComparison, type Comparison, type ParticipantComparison } from "./comparison";
import { compareOutcome, countCodes, outcomeCoverage, type CodeFrequency, type OutcomeComparison, type OutcomeCoverage } from "./outcomes";
import { GROUP_DIMENSIONS, type EnrolmentFact, type Filters, type GroupDimension, type Id, type IsoDate, type ProgrammeFacts } from "./types";
import { addDays, summariseWaves, type WaveSummary } from "./waves";

export const FORMULA_VERSION = "1.0.0";

export interface FollowUpSummary {
  open: number;
  overdue: number;
  dueToday: number;
  /** Tomorrow up to seven days from today. */
  nextSevenDays: number;
  completed: number;
}

export interface Figures {
  formulaVersion: string;
  comparison: Comparison;
  breakdowns: Breakdown[];
  waves: WaveSummary;
  outcomes: OutcomeComparison[];
  codes: CodeFrequency[];
  outcomeCoverage: OutcomeCoverage[];
  attendance: AttendanceSummary;
  followUps: FollowUpSummary;
}

export interface FiguresWithPeople extends Figures {
  /** One row for each enrolment. For authorised staff lists only, never stored in a report. */
  people: ParticipantComparison[];
}

export function summariseFollowUps(items: { status: string; dueOn: IsoDate }[], today: IsoDate): FollowUpSummary {
  const open = items.filter((f) => f.status === "open" || f.status === "in_progress");
  const lastDay = addDays(today, 7);
  return {
    open: open.length,
    overdue: open.filter((f) => f.dueOn < today).length,
    dueToday: open.filter((f) => f.dueOn === today).length,
    nextSevenDays: open.filter((f) => f.dueOn > today && f.dueOn <= lastDay).length,
    completed: items.filter((f) => f.status === "completed").length,
  };
}

/** Keeps some people and every record that belongs to them. */
export function scopeToPeople(facts: ProgrammeFacts, keep: (person: EnrolmentFact) => boolean): ProgrammeFacts {
  const enrolments = facts.enrolments.filter(keep);
  const ids = new Set(enrolments.map((e) => e.enrolmentId));
  return {
    ...facts,
    enrolments,
    scores: facts.scores.filter((s) => ids.has(s.enrolmentId)),
    attendance: facts.attendance.filter((a) => ids.has(a.enrolmentId)),
    outcomes: facts.outcomes.filter((o) => ids.has(o.enrolmentId)),
    followUps: facts.followUps.filter((f) => ids.has(f.enrolmentId)),
  };
}

/** Narrows the facts to one cohort. Nothing else is filtered here. */
export function scopeToCohort(facts: ProgrammeFacts, cohortId: Id | null): ProgrammeFacts {
  if (cohortId === null) return facts;
  return {
    ...scopeToPeople(facts, (e) => e.cohortId === cohortId),
    cohorts: facts.cohorts.filter((c) => c.id === cohortId),
    sessions: facts.sessions.filter((s) => s.cohortId === cohortId),
  };
}

export function buildFigures(allFacts: ProgrammeFacts, filters: Filters): FiguresWithPeople {
  const facts = scopeToCohort(allFacts, filters.cohortId);
  const input = {
    enrolments: facts.enrolments,
    scores: facts.scores,
    instrumentVersionId: filters.instrumentVersionId,
    baselineWaveId: filters.baselineWaveId,
    comparisonWaveId: filters.comparisonWaveId,
    scale: filters.instrumentVersionId ? (facts.scales[filters.instrumentVersionId] ?? null) : null,
    targets: facts.targets,
    period: filters.period,
  };
  const people = compareParticipants(input);
  const eligible = facts.enrolments.filter((e) => e.permission === "granted");
  const eligibleIds = eligible.map((e) => e.enrolmentId);
  const outcomeInput = { eligibleIds, outcomes: facts.outcomes, baselineWaveId: filters.baselineWaveId };
  // Business outcomes are taken at follow-ups. Compare with the chosen wave when
  // it has any, otherwise with the latest follow-up that has data.
  const outcomeWave = (indicatorId: Id): Id => {
    const has = (waveId: Id) => facts.outcomes.some((o) => o.indicatorId === indicatorId && o.waveId === waveId && o.state === "recorded");
    if (has(filters.comparisonWaveId)) return filters.comparisonWaveId;
    const later = facts.waves.filter((w) => w.kind !== "baseline" && w.id !== filters.baselineWaveId && has(w.id)).sort((a, b) => b.position - a.position);
    return later[0]?.id ?? filters.comparisonWaveId;
  };

  const order: Partial<Record<GroupDimension, readonly string[]>> = {
    cohort: [...facts.cohorts].sort((a, b) => a.code.localeCompare(b.code)).map((c) => c.id),
    ageBand: AGE_BANDS,
    businessStage: BUSINESS_STAGES,
  };

  return {
    formulaVersion: FORMULA_VERSION,
    comparison: summariseComparison(input, people),
    breakdowns: GROUP_DIMENSIONS.map((dimension) => breakDownBy(dimension, facts.enrolments, people, order[dimension])),
    waves: summariseWaves({
      today: facts.today,
      eligible,
      cohorts: facts.cohorts,
      waves: facts.waves,
      scores: facts.scores,
      instrumentVersionId: filters.instrumentVersionId,
    }),
    outcomes: facts.indicators
      .filter((i) => i.valueType !== "codes")
      .map((indicator) => compareOutcome({ ...outcomeInput, indicator, comparisonWaveId: outcomeWave(indicator.id) })),
    codes: facts.indicators
      .filter((i) => i.valueType === "codes")
      .map((indicator) => countCodes({ ...outcomeInput, indicator, comparisonWaveId: outcomeWave(indicator.id) })),
    outcomeCoverage: outcomeCoverage({
      indicators: facts.indicators,
      waveIds: [...facts.waves].filter((w) => w.isActive).sort((a, b) => a.position - b.position).map((w) => w.id),
      outcomes: facts.outcomes,
      eligibleIds,
    }),
    attendance: summariseAttendance({
      sessions: facts.sessions,
      attendance: facts.attendance,
      enrolmentIds: facts.enrolments.map((e) => e.enrolmentId),
      period: filters.period,
    }),
    followUps: summariseFollowUps(facts.followUps, facts.today),
    people,
  };
}

export * from "./types";
export * from "./comparison";
export * from "./breakdown";
export * from "./suppression";
export * from "./waves";
export * from "./outcomes";
export * from "./attendance";
export * from "./selection";
export * from "./pairs";
export { roundForDisplay, rate, mean } from "./exact";
