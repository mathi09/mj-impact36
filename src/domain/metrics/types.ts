/** Shapes shared by every calculation. Nothing here knows about the database or the screen. */

export type Id = string;
/** Calendar date as YYYY-MM-DD. ISO dates compare correctly as text. */
export type IsoDate = string;

export type ValueState = "recorded" | "missing" | "declined";
export type Direction = "higher_is_better" | "lower_is_better";
export type PermissionStatus = "granted" | "declined" | "withdrawn" | "not_recorded";

export const GROUP_DIMENSIONS = ["cohort", "district", "ageBand", "businessSector", "businessStage"] as const;
export type GroupDimension = (typeof GROUP_DIMENSIONS)[number];

export interface EnrolmentFact {
  enrolmentId: Id;
  cohortId: Id;
  status: "active" | "completed" | "withdrawn";
  /** Current programme monitoring permission. Only "granted" may enter analysis. */
  permission: PermissionStatus;
  groups: Record<Exclude<GroupDimension, "cohort">, string | null>;
}

/** One current finalised response. Drafts and superseded revisions never reach this module. */
export interface ScoreFact {
  enrolmentId: Id;
  waveId: Id;
  instrumentVersionId: Id;
  state: ValueState;
  score: number | null;
  assessedOn: IsoDate;
}

export interface CohortFact {
  id: Id;
  code: string;
  name: string;
  startsOn: IsoDate;
  endsOn: IsoDate;
}

export interface WaveFact {
  id: Id;
  code: string;
  kind: "baseline" | "post" | "follow_up";
  dayOffset: number;
  position: number;
  isActive: boolean;
}

export interface Scale {
  min: number;
  max: number;
  direction: Direction;
}

export interface TargetFact {
  id: Id;
  measure: "relative_gain" | "score_gain";
  operator: "more_than" | "at_least";
  threshold: number;
  goalShare: number | null;
}

export interface SessionFact {
  id: Id;
  cohortId: Id;
  kind: "training" | "coaching";
  status: "scheduled" | "delivered" | "cancelled";
  date: IsoDate;
}

export interface AttendanceFact {
  sessionId: Id;
  enrolmentId: Id;
  status: "present" | "absent" | "excused" | "unmarked";
}

export interface IndicatorFact {
  id: Id;
  code: string;
  valueType: "currency" | "count" | "scale" | "codes";
  unit: string;
  direction: Direction;
  needsMonth: boolean;
}

export interface OutcomeFact {
  enrolmentId: Id;
  waveId: Id;
  indicatorId: Id;
  state: ValueState;
  value: number | null;
  codes: string[] | null;
  unit: string;
  /** First day of the month the value describes. */
  referenceMonth: IsoDate | null;
  source: "self_reported" | "documented" | null;
  /** The day the participant gave the value. Empty for values saved before this was kept. */
  askedOn: IsoDate | null;
}

export interface FollowUpFact {
  id: Id;
  enrolmentId: Id;
  status: "open" | "in_progress" | "completed" | "cancelled";
  dueOn: IsoDate;
}

export interface ProgrammeFacts {
  today: IsoDate;
  cohorts: CohortFact[];
  waves: WaveFact[];
  /** Everyone who enrolled, including people who later left. Voided entries are not passed in. */
  enrolments: EnrolmentFact[];
  scores: ScoreFact[];
  scales: Record<Id, Scale>;
  targets: TargetFact[];
  sessions: SessionFact[];
  attendance: AttendanceFact[];
  indicators: IndicatorFact[];
  outcomes: OutcomeFact[];
  followUps: FollowUpFact[];
}

export interface Period {
  from: IsoDate | null;
  to: IsoDate | null;
}

export interface Filters {
  cohortId: Id | null;
  instrumentVersionId: Id | null;
  baselineWaveId: Id;
  comparisonWaveId: Id;
  period: Period;
}

/** A percentage that always travels with the counts behind it. */
export interface Rate {
  numerator: number;
  denominator: number;
  /** null when the denominator is zero. Never NaN or infinity. */
  percent: number | null;
}
