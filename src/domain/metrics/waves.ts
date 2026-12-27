import { mean, rate } from "./exact";
import type { CohortFact, EnrolmentFact, Id, IsoDate, Rate, ScoreFact, WaveFact } from "./types";

export interface WaveCoverage {
  waveId: Id;
  code: string;
  recorded: number;
  declined: number;
  /** Due by today with no answer recorded. */
  missing: number;
  notYetDue: number;
  coverage: Rate;
  /** Mean of whoever answered at this wave. The people differ from wave to wave. */
  changingSampleMean: number | null;
}

export interface FixedCohort {
  /** People with a score at every wave listed. */
  n: number;
  waves: { waveId: Id; code: string; mean: number }[];
}

export interface WaveSummary {
  coverage: WaveCoverage[];
  fixedCohort: FixedCohort | null;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Baselines are due when training starts, everything else counts from the last training day. */
export const waveDueOn = (wave: Pick<WaveFact, "kind" | "dayOffset">, cohort: Pick<CohortFact, "startsOn" | "endsOn">): IsoDate =>
  wave.kind === "baseline" ? cohort.startsOn : addDays(cohort.endsOn, wave.dayOffset);

export type WaveStatus = "recorded" | "declined" | "missing" | "not_yet_due";

/** An answer marked as missing counts the same as no answer at all. */
export function waveStatus(answer: ScoreFact | undefined, wave: WaveFact, cohort: CohortFact, today: IsoDate): WaveStatus {
  if (answer?.state === "recorded" && answer.score !== null) return "recorded";
  if (answer?.state === "declined") return "declined";
  return waveDueOn(wave, cohort) > today ? "not_yet_due" : "missing";
}

export function summariseWaves(input: {
  today: IsoDate;
  /** Only people with current permission. */
  eligible: EnrolmentFact[];
  cohorts: CohortFact[];
  waves: WaveFact[];
  scores: ScoreFact[];
  instrumentVersionId: Id | null;
}): WaveSummary {
  const cohorts = new Map(input.cohorts.map((c) => [c.id, c]));
  const waves = [...input.waves].filter((w) => w.isActive).sort((a, b) => a.position - b.position);
  const answers = new Map<string, ScoreFact>();
  for (const score of input.scores) {
    if (score.instrumentVersionId === input.instrumentVersionId) answers.set(`${score.enrolmentId}|${score.waveId}`, score);
  }
  const answer = (enrolmentId: Id, waveId: Id) => answers.get(`${enrolmentId}|${waveId}`);
  const recordedScore = (enrolmentId: Id, waveId: Id) => {
    const found = answer(enrolmentId, waveId);
    return found?.state === "recorded" ? found.score : null;
  };

  const coverage = waves.map((wave): WaveCoverage => {
    const scores: number[] = [];
    let declined = 0;
    let missing = 0;
    let notYetDue = 0;
    for (const person of input.eligible) {
      const found = answer(person.enrolmentId, wave.id);
      const status = waveStatus(found, wave, cohorts.get(person.cohortId)!, input.today);
      if (status === "recorded") scores.push(found!.score!);
      else if (status === "declined") declined += 1;
      else if (status === "not_yet_due") notYetDue += 1;
      else missing += 1;
    }
    return {
      waveId: wave.id,
      code: wave.code,
      recorded: scores.length,
      declined,
      missing,
      notYetDue,
      coverage: rate(scores.length, input.eligible.length),
      changingSampleMean: mean(scores),
    };
  });

  // The fixed cohort uses only waves where someone has answered. It needs three
  // or more, because with two waves it repeats the matched comparison.
  const used = waves.filter((wave) => coverage.find((c) => c.waveId === wave.id)!.recorded > 0);
  const complete = input.eligible.filter((person) => used.every((wave) => recordedScore(person.enrolmentId, wave.id) !== null));
  const fixedCohort =
    used.length >= 3 && complete.length > 0
      ? {
          n: complete.length,
          waves: used.map((wave) => ({
            waveId: wave.id,
            code: wave.code,
            mean: mean(complete.map((person) => recordedScore(person.enrolmentId, wave.id)!))!,
          })),
        }
      : null;

  return { coverage, fixedCohort };
}
