import type { ProgrammeData } from "@/data/facts";
import type {
  EnrolmentFact,
  Filters,
  IndicatorFact,
  OutcomeFact,
  PermissionStatus,
  ProgrammeFacts,
  Scale,
  ScoreFact,
  TargetFact,
} from "@/domain/metrics";

export const V1 = "version-1";
export const V2 = "version-2";
export const PRE = "wave-baseline";
export const POST = "wave-post";
export const FU30 = "wave-fu30";

export const ZERO_TO_TEN: Scale = { min: 0, max: 10, direction: "higher_is_better" };

export const MORE_THAN_50: TargetFact = { id: "more-than-50", measure: "relative_gain", operator: "more_than", threshold: 50, goalShare: 80 };
export const AT_LEAST_50: TargetFact = { id: "at-least-50", measure: "relative_gain", operator: "at_least", threshold: 50, goalShare: null };

export function person(id: string, overrides: Partial<EnrolmentFact> = {}): EnrolmentFact {
  return {
    enrolmentId: id,
    cohortId: "cohort-a",
    status: "active",
    permission: "granted" as PermissionStatus,
    groups: { district: null, ageBand: null, businessSector: null, businessStage: null },
    ...overrides,
  };
}

export function score(enrolmentId: string, waveId: string, value: number | null, overrides: Partial<ScoreFact> = {}): ScoreFact {
  return {
    enrolmentId,
    waveId,
    instrumentVersionId: V1,
    state: value === null ? "missing" : "recorded",
    score: value,
    assessedOn: waveId === PRE ? "2027-01-04" : "2027-01-20",
    ...overrides,
  };
}

export const PROFIT: IndicatorFact = {
  id: "profit",
  code: "monthly_net_profit",
  valueType: "currency",
  unit: "MYR",
  direction: "higher_is_better",
  needsMonth: true,
};

export function outcome(enrolmentId: string, waveId: string, value: number | null, overrides: Partial<OutcomeFact> = {}): OutcomeFact {
  return {
    enrolmentId,
    waveId,
    indicatorId: PROFIT.id,
    state: value === null ? "missing" : "recorded",
    value,
    codes: null,
    unit: "MYR",
    referenceMonth: waveId === PRE ? "2026-12-01" : "2027-03-01",
    source: value === null ? null : "self_reported",
    askedOn: waveId === PRE ? "2027-01-04" : "2027-04-02",
    ...overrides,
  };
}

export function facts(overrides: Partial<ProgrammeFacts> = {}): ProgrammeFacts {
  return {
    today: "2027-03-01",
    cohorts: [
      { id: "cohort-a", code: "A", name: "Cohort A", startsOn: "2027-01-05", endsOn: "2027-01-20" },
      { id: "cohort-b", code: "B", name: "Cohort B", startsOn: "2027-02-01", endsOn: "2027-02-15" },
    ],
    waves: [
      { id: PRE, code: "baseline", kind: "baseline", dayOffset: 0, position: 1, isActive: true },
      { id: POST, code: "post", kind: "post", dayOffset: 0, position: 2, isActive: true },
      { id: FU30, code: "fu30", kind: "follow_up", dayOffset: 30, position: 3, isActive: true },
    ],
    enrolments: [],
    scores: [],
    scales: { [V1]: ZERO_TO_TEN, [V2]: ZERO_TO_TEN },
    targets: [MORE_THAN_50, AT_LEAST_50],
    sessions: [],
    attendance: [],
    indicators: [],
    outcomes: [],
    followUps: [],
    ...overrides,
  };
}

export const filters = (overrides: Partial<Filters> = {}): Filters => ({
  cohortId: null,
  instrumentVersionId: V1,
  baselineWaveId: PRE,
  comparisonWaveId: POST,
  period: { from: null, to: null },
  ...overrides,
});

/** The combinations given in the specification: pre, post, number of people. */
export const SPECIFIED_PAIRS: [pre: number, post: number, people: number][] = [
  [3, 9, 2],
  [4, 8, 4],
  [4, 9, 1],
  [5, 9, 3],
  [5, 10, 8],
  [6, 9, 2],
];

/** 24 people: 20 matched, two pre only, one post only and one with neither. */
export function specifiedProgramme(): ProgrammeFacts {
  const pairs = SPECIFIED_PAIRS.flatMap(([pre, post, people]) => Array.from({ length: people }, () => [pre, post] as const));
  const enrolments = Array.from({ length: 24 }, (_, i) => person(`p${i + 1}`, { cohortId: i % 2 === 0 ? "cohort-a" : "cohort-b" }));
  const scores = pairs.flatMap(([pre, post], i) => [score(`p${i + 1}`, PRE, pre), score(`p${i + 1}`, POST, post)]);
  scores.push(score("p21", PRE, 5), score("p22", PRE, 4), score("p23", POST, 8));
  return facts({ enrolments, scores });
}

/** The same facts with the names and labels a report needs. */
export function programmeData(source: ProgrammeFacts, overrides: Partial<ProgrammeData["programme"]> = {}): ProgrammeData {
  const label = { baseline: ["Before training", "Sebelum latihan"], post: ["After training", "Selepas latihan"], fu30: ["30-day follow-up", "Susulan 30 hari"] } as Record<string, [string, string]>;
  return {
    facts: source,
    programme: {
      id: "programme",
      code: "UJI",
      name: "Program Ujian",
      objectives: "Test the report.",
      location: "Kedah",
      venue: "Dewan Contoh",
      funder_name: "Tabung Contoh",
      starts_on: "2027-01-05",
      ends_on: "2027-02-15",
      target_enrolment: 24,
      instrument_id: "knowledge",
      archived_at: null,
      owner_id: "owner",
      owner_name: "Pemilik Contoh",
      ...overrides,
    },
    cohorts: source.cohorts.map((c) => ({ id: c.id, code: c.code, name: c.name, venue: null, starts_on: c.startsOn, ends_on: c.endsOn, target_enrolment: 12, archived_at: null })),
    waves: source.waves.map((w) => ({ id: w.id, code: w.code, kind: w.kind, day_offset: w.dayOffset, label_en: label[w.code]![0], label_ms: label[w.code]![1], position: w.position, is_active: w.isActive })),
    versions: [V1, V2].map((id, i) => ({
      id,
      version: i + 1,
      status: "published",
      scoring: "direct",
      direction: source.scales[id]?.direction ?? "higher_is_better",
      score_min: source.scales[id]?.min ?? 0,
      score_max: source.scales[id]?.max ?? 10,
      unit_en: "points",
      unit_ms: "mata",
      instrument: { id: "knowledge", code: "KNOWLEDGE", name_en: "Knowledge score", name_ms: "Skor pengetahuan" },
    })),
    targets: source.targets.map((t) => ({
      id: t.id,
      label_en: `${t.operator === "more_than" ? "More than" : "At least"} ${t.threshold}%`,
      label_ms: `${t.operator === "more_than" ? "Lebih daripada" : "Sekurang-kurangnya"} ${t.threshold}%`,
      measure: t.measure,
      operator: t.operator,
      threshold: t.threshold,
      goal_share: t.goalShare,
    })),
    indicators: source.indicators.map((i) => ({
      id: i.id,
      code: i.code,
      label_en: i.code === "business_challenges" ? "Business challenges" : "Monthly net profit",
      label_ms: i.code === "business_challenges" ? "Cabaran perniagaan" : "Untung bersih bulanan",
      value_type: i.valueType,
      unit: i.unit,
      value_min: null,
      value_max: null,
      direction: i.direction,
      needs_month: i.needsMonth,
      options: i.valueType === "codes" ? [{ code: "capital", en: "Capital", ms: "Modal" }, { code: "time", en: "Time", ms: "Masa" }] : [],
    })),
    people: new Map(source.enrolments.map((e, i) => [e.enrolmentId, { participantId: `participant-${i}`, participantCode: `UJ-${i}`, exportCode: `UJI-${i}`, cohortId: e.cohortId }])),
  };
}
