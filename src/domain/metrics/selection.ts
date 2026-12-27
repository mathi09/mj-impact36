import { peopleWhoAttendedTraining } from "./attendance";
import { targetOutcome, type ParticipantComparison } from "./comparison";
import type { Filters, Id, ProgrammeFacts } from "./types";
import { waveStatus } from "./waves";

/** Every count on the dashboard that opens a list. */
export const SELECTIONS = [
  "matched",
  "pre_only",
  "post_only",
  "neither",
  "excluded",
  "improved",
  "unchanged",
  "declined",
  "attended",
  "not_attended",
  "outside_period",
  "version_mismatch",
  "target_met",
  "target_not_met",
  "wave_missing",
  "left",
] as const;
export type Selection = (typeof SELECTIONS)[number];

/**
 * The people behind one count. It uses the same facts and the same tests as
 * the summary, so a list always holds as many rows as the number that opened it.
 */
export function selectPeople(
  facts: ProgrammeFacts,
  people: ParticipantComparison[],
  filters: Filters,
  selection: Selection,
  detail: { targetId?: Id; waveId?: Id } = {},
): Set<Id> {
  const pick = (test: (p: ParticipantComparison) => boolean) => new Set(people.filter(test).map((p) => p.enrolmentId));
  switch (selection) {
    case "matched":
    case "pre_only":
    case "post_only":
    case "neither":
    case "excluded":
      return pick((p) => p.match === selection);
    case "improved":
    case "unchanged":
    case "declined":
      return pick((p) => p.change === selection);
    case "outside_period":
      return pick((p) => p.outsidePeriod);
    case "version_mismatch":
      return pick((p) => p.versionMismatch);
    case "attended":
    case "not_attended": {
      const attended = peopleWhoAttendedTraining(facts.sessions, facts.attendance, filters.period);
      return pick((p) => attended.has(p.enrolmentId) === (selection === "attended"));
    }
    case "target_met":
    case "target_not_met": {
      const target = facts.targets.find((t) => t.id === detail.targetId);
      const scale = filters.instrumentVersionId ? facts.scales[filters.instrumentVersionId] : undefined;
      if (!target || !scale) return new Set();
      return pick((p) => targetOutcome(p, target, scale) === (selection === "target_met" ? "met" : "not_met"));
    }
    case "wave_missing": {
      const wave = facts.waves.find((w) => w.id === detail.waveId);
      if (!wave) return new Set();
      const cohorts = new Map(facts.cohorts.map((c) => [c.id, c]));
      const answers = new Map(
        facts.scores.filter((s) => s.waveId === wave.id && s.instrumentVersionId === filters.instrumentVersionId).map((s) => [s.enrolmentId, s]),
      );
      return pick((p) => p.match !== "excluded" && waveStatus(answers.get(p.enrolmentId), wave, cohorts.get(p.cohortId)!, facts.today) === "missing");
    }
    case "left": {
      const left = new Set(facts.enrolments.filter((e) => e.status === "withdrawn").map((e) => e.enrolmentId));
      return pick((p) => left.has(p.enrolmentId));
    }
  }
}
