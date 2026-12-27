import { mean } from "./exact";
import type { ParticipantComparison } from "./comparison";
import type { EnrolmentFact, GroupDimension, Id } from "./types";

export interface GroupResult {
  /** Cohort id or category code. null groups people whose category was not recorded. */
  key: string | null;
  enrolled: number;
  eligible: number;
  matched: number;
  preMean: number | null;
  postMean: number | null;
  gainMean: number | null;
}

export interface Breakdown {
  dimension: GroupDimension;
  groups: GroupResult[];
}

/**
 * Results for each group. Groups that have an order of their own, such as age
 * bands, are listed in that order. The others start with the largest group.
 * People whose category was not recorded always come last.
 */
export function breakDownBy(dimension: GroupDimension, enrolments: EnrolmentFact[], participants: ParticipantComparison[], order: readonly string[] = []): Breakdown {
  const comparisons = new Map<Id, ParticipantComparison>(participants.map((p) => [p.enrolmentId, p]));
  const groups = new Map<string | null, EnrolmentFact[]>();
  for (const enrolment of enrolments) {
    const key = dimension === "cohort" ? enrolment.cohortId : enrolment.groups[dimension];
    const list = groups.get(key);
    if (list) list.push(enrolment);
    else groups.set(key, [enrolment]);
  }
  const results = [...groups].map(([key, members]): GroupResult => {
    const rows = members.map((m) => comparisons.get(m.enrolmentId)!);
    const matched = rows.filter((r) => r.match === "matched");
    return {
      key,
      enrolled: members.length,
      eligible: rows.filter((r) => r.match !== "excluded").length,
      matched: matched.length,
      preMean: mean(matched.map((r) => r.pre!)),
      postMean: mean(matched.map((r) => r.post!)),
      gainMean: mean(matched.map((r) => r.gain!)),
    };
  });
  const place = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return {
    dimension,
    groups: results.sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === null ? 1 : -1;
      return (order.length > 0 ? place(a.key) - place(b.key) : b.matched - a.matched) || a.key.localeCompare(b.key);
    }),
  };
}
