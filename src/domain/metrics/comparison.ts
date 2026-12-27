import { difference, mean, meanOfDerived, median, medianOfDerived, rate, toUnits } from "./exact";
import type { EnrolmentFact, Id, Period, PermissionStatus, Rate, Scale, ScoreFact, TargetFact } from "./types";

export type MatchStatus = "matched" | "pre_only" | "post_only" | "neither" | "excluded";
export type ChangeKind = "improved" | "unchanged" | "declined";

export interface ParticipantComparison {
  enrolmentId: Id;
  cohortId: Id;
  match: MatchStatus;
  /** Set only when the person is excluded for lack of permission. */
  exclusion: Exclude<PermissionStatus, "granted"> | null;
  pre: number | null;
  post: number | null;
  /** Post minus pre. */
  gain: number | null;
  /** 100 x (post - pre) / pre. null when the baseline is zero or negative. */
  relativeGain: number | null;
  change: ChangeKind | null;
  /** Has both waves, but on different versions of the instrument. */
  versionMismatch: boolean;
  /** Has a comparison score, but it was recorded outside the chosen period. */
  outsidePeriod: boolean;
}

/** One person's change between two scores on the same scale, in the three ways people talk about it. */
export interface IndividualChange {
  /** Later score minus first score. */
  gain: number;
  /** The gain in percentage points of the highest possible score. null when the scale does not end above zero. */
  scalePoints: number | null;
  /** 100 x gain / first score. null when the first score is zero or negative. */
  relativeGain: number | null;
  change: ChangeKind;
}

export interface TargetResult {
  id: Id;
  measure: TargetFact["measure"];
  operator: TargetFact["operator"];
  threshold: number;
  goalShare: number | null;
  /** People who met the target, out of the matched people it can be calculated for. */
  met: Rate;
  goalMet: boolean | null;
  /** Matched people with a zero or negative baseline. Left out of this denominator only. */
  unavailable: number;
  /** People with a baseline from which the scale maximum still falls short of the target. */
  unreachable: number;
  baselines: number;
}

export interface MatchedResults {
  preMean: number;
  postMean: number;
  gainMean: number;
  gainMedian: number;
  gainMin: number;
  gainMax: number;
  improved: number;
  unchanged: number;
  declined: number;
  relative: { n: number; unavailable: number; mean: number | null; median: number | null };
}

export interface Comparison {
  enrolled: number;
  leftProgramme: number;
  eligible: number;
  excluded: { total: number; declined: number; withdrawn: number; notRecorded: number };
  matched: number;
  preOnly: number;
  postOnly: number;
  neither: number;
  coverage: Rate;
  versionMismatch: number;
  outsidePeriod: number;
  declinedToAnswer: { pre: number; post: number };
  /** null when nobody has both assessments. There is no zero to show. */
  results: MatchedResults | null;
  targets: TargetResult[];
}

export interface ComparisonInput {
  enrolments: EnrolmentFact[];
  scores: ScoreFact[];
  instrumentVersionId: Id | null;
  baselineWaveId: Id;
  comparisonWaveId: Id;
  scale: Scale | null;
  targets: TargetFact[];
  period: Period;
}

const inPeriod = (date: string, period: Period): boolean =>
  (period.from === null || date >= period.from) && (period.to === null || date <= period.to);

/** Positive means better, whichever way the scale runs. */
const improvement = (pre: number, post: number, scale: Scale): number =>
  scale.direction === "higher_is_better" ? toUnits(post) - toUnits(pre) : toUnits(pre) - toUnits(post);

/** 4 to 7 on a scale of 0 to 10 is +3 points, +30 percentage points of the maximum and +75% relative to the first score. */
export function individualChange(pre: number, post: number, scale: Scale): IndividualChange {
  const units = toUnits(post) - toUnits(pre);
  const better = improvement(pre, post, scale);
  return {
    gain: difference(post, pre),
    scalePoints: scale.max > 0 ? (100 * units) / toUnits(scale.max) : null,
    relativeGain: pre > 0 ? (100 * units) / toUnits(pre) : null,
    change: better > 0 ? "improved" : better < 0 ? "declined" : "unchanged",
  };
}

/**
 * Decides a target from whole numbers. For a relative target the test is
 * improvement x 100 compared with threshold x baseline, which avoids dividing.
 */
function meets(improvementUnits: number, pre: number, target: TargetFact): boolean {
  const left = target.measure === "relative_gain" ? improvementUnits * 100 * 1000 : improvementUnits * 1000;
  const right = target.measure === "relative_gain" ? toUnits(target.threshold) * toUnits(pre) : toUnits(target.threshold) * 1000;
  return target.operator === "more_than" ? left > right : left >= right;
}

export function compareParticipants(input: ComparisonInput): ParticipantComparison[] {
  const { baselineWaveId, comparisonWaveId, instrumentVersionId, period, scale } = input;
  const byEnrolment = new Map<Id, ScoreFact[]>();
  for (const score of input.scores) {
    const list = byEnrolment.get(score.enrolmentId);
    if (list) list.push(score);
    else byEnrolment.set(score.enrolmentId, [score]);
  }

  return input.enrolments.map((enrolment) => {
    const base: ParticipantComparison = {
      enrolmentId: enrolment.enrolmentId,
      cohortId: enrolment.cohortId,
      match: "neither",
      exclusion: null,
      pre: null,
      post: null,
      gain: null,
      relativeGain: null,
      change: null,
      versionMismatch: false,
      outsidePeriod: false,
    };
    if (enrolment.permission !== "granted") return { ...base, match: "excluded", exclusion: enrolment.permission };

    const recorded = (byEnrolment.get(enrolment.enrolmentId) ?? []).filter((s) => s.state === "recorded" && s.score !== null);
    const pre = recorded.find((s) => s.waveId === baselineWaveId && s.instrumentVersionId === instrumentVersionId);
    const anyPost = recorded.find((s) => s.waveId === comparisonWaveId && s.instrumentVersionId === instrumentVersionId);
    // The period selects the later assessment. Its baseline stays, whenever it was taken.
    const post = anyPost && inPeriod(anyPost.assessedOn, period) ? anyPost : undefined;

    const result: ParticipantComparison = {
      ...base,
      pre: pre?.score ?? null,
      post: post?.score ?? null,
      outsidePeriod: Boolean(anyPost && !post),
      versionMismatch:
        !(pre && anyPost) &&
        recorded.some((s) => s.waveId === baselineWaveId) &&
        recorded.some((s) => s.waveId === comparisonWaveId),
    };
    if (!pre || !post || !scale) {
      return { ...result, match: pre ? "pre_only" : post ? "post_only" : "neither" };
    }
    const { gain, relativeGain, change } = individualChange(pre.score!, post.score!, scale);
    return { ...result, match: "matched", gain, relativeGain, change };
  });
}

export function summariseComparison(input: ComparisonInput, participants = compareParticipants(input)): Comparison {
  const eligible = participants.filter((p) => p.match !== "excluded");
  const matched = eligible.filter((p) => p.match === "matched");
  const count = (test: (p: ParticipantComparison) => boolean, list = eligible) => list.filter(test).length;
  const eligibleIds = new Set(eligible.map((p) => p.enrolmentId));
  const declinedAt = (waveId: Id) =>
    input.scores.filter(
      (s) => s.waveId === waveId && s.state === "declined" && s.instrumentVersionId === input.instrumentVersionId && eligibleIds.has(s.enrolmentId),
    ).length;

  return {
    enrolled: participants.length,
    leftProgramme: input.enrolments.filter((e) => e.status === "withdrawn").length,
    eligible: eligible.length,
    excluded: {
      total: participants.length - eligible.length,
      declined: count((p) => p.exclusion === "declined", participants),
      withdrawn: count((p) => p.exclusion === "withdrawn", participants),
      notRecorded: count((p) => p.exclusion === "not_recorded", participants),
    },
    matched: matched.length,
    preOnly: count((p) => p.match === "pre_only"),
    postOnly: count((p) => p.match === "post_only"),
    neither: count((p) => p.match === "neither"),
    coverage: rate(matched.length, eligible.length),
    versionMismatch: count((p) => p.versionMismatch),
    outsidePeriod: count((p) => p.outsidePeriod),
    declinedToAnswer: { pre: declinedAt(input.baselineWaveId), post: declinedAt(input.comparisonWaveId) },
    results: summariseMatched(matched),
    targets: input.scale ? input.targets.map((target) => evaluateTarget(target, eligible, matched, input.scale!)) : [],
  };
}

function summariseMatched(matched: ParticipantComparison[]): MatchedResults | null {
  if (matched.length === 0) return null;
  const gains = matched.map((p) => p.gain!);
  const relative = matched.flatMap((p) => (p.relativeGain === null ? [] : [p.relativeGain]));
  return {
    preMean: mean(matched.map((p) => p.pre!))!,
    postMean: mean(matched.map((p) => p.post!))!,
    gainMean: mean(gains)!,
    gainMedian: median(gains)!,
    gainMin: gains.reduce((a, b) => Math.min(a, b)),
    gainMax: gains.reduce((a, b) => Math.max(a, b)),
    improved: matched.filter((p) => p.change === "improved").length,
    unchanged: matched.filter((p) => p.change === "unchanged").length,
    declined: matched.filter((p) => p.change === "declined").length,
    relative: { n: relative.length, unavailable: matched.length - relative.length, mean: meanOfDerived(relative), median: medianOfDerived(relative) },
  };
}

/** Best improvement the scale still allows from this starting point. */
const room = (pre: number, scale: Scale): number =>
  improvement(pre, scale.direction === "higher_is_better" ? scale.max : scale.min, scale);

/** null when the person has no matched pair, "unavailable" when the baseline is zero or negative. */
export function targetOutcome(p: ParticipantComparison, target: TargetFact, scale: Scale): "met" | "not_met" | "unavailable" | null {
  if (p.match !== "matched") return null;
  if (target.measure === "relative_gain" && p.pre! <= 0) return "unavailable";
  return meets(improvement(p.pre!, p.post!, scale), p.pre!, target) ? "met" : "not_met";
}

function evaluateTarget(target: TargetFact, eligible: ParticipantComparison[], matched: ParticipantComparison[], scale: Scale): TargetResult {
  const usable = (p: ParticipantComparison) => target.measure === "score_gain" || p.pre! > 0;
  const outcomes = matched.map((p) => targetOutcome(p, target, scale));
  const met = outcomes.filter((o) => o === "met").length;
  const measurable = outcomes.filter((o) => o !== "unavailable");
  const baselines = eligible.filter((p) => p.pre !== null).filter(usable);
  const share = rate(met, measurable.length);
  return {
    id: target.id,
    measure: target.measure,
    operator: target.operator,
    threshold: target.threshold,
    goalShare: target.goalShare,
    met: share,
    goalMet: target.goalShare === null || measurable.length === 0 ? null : met * 100 >= target.goalShare * measurable.length,
    unavailable: matched.length - measurable.length,
    unreachable: baselines.filter((p) => !meets(room(p.pre!, scale), p.pre!, target)).length,
    baselines: baselines.length,
  };
}

/** Largest relative gain possible from a baseline, for the ceiling message. */
export function largestRelativeGain(pre: number, scale: Scale): number | null {
  return pre > 0 ? (100 * room(pre, scale)) / toUnits(pre) : null;
}

/** Highest baseline that can still reach a relative target on a "higher is better" scale. */
export function highestReachableBaseline(target: Pick<TargetFact, "measure" | "threshold">, scale: Scale): number | null {
  if (target.measure !== "relative_gain" || scale.direction !== "higher_is_better") return null;
  return scale.max / (1 + target.threshold / 100);
}
