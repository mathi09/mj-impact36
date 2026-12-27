import "server-only";
import type { ProgrammeData, WaveInfo } from "@/data/facts";
import { waveDueOn, waveStatus, type ScoreFact, type WaveStatus } from "@/domain/metrics";
import type { ParticipantComparison } from "@/domain/metrics";

export interface GridCell {
  wave: WaveInfo;
  status: WaveStatus;
  score: number | null;
  dueOn: string;
}

/** The answer of each person at each active point, judged by the same rule as the coverage figures. */
export function answerGrid(data: ProgrammeData, versionId: string | null) {
  const waves = data.waves.filter((w) => w.is_active);
  const facts = new Map(data.facts.waves.map((w) => [w.id, w]));
  const cohorts = new Map(data.facts.cohorts.map((c) => [c.id, c]));
  const answers = new Map<string, ScoreFact>();
  for (const s of data.facts.scores) if (s.instrumentVersionId === versionId) answers.set(`${s.enrolmentId}|${s.waveId}`, s);
  return {
    waves,
    cells: (person: Pick<ParticipantComparison, "enrolmentId" | "cohortId">): GridCell[] =>
      waves.map((wave) => {
        const answer = answers.get(`${person.enrolmentId}|${wave.id}`);
        const cohort = cohorts.get(person.cohortId)!;
        return {
          wave,
          status: waveStatus(answer, facts.get(wave.id)!, cohort, data.facts.today),
          score: answer?.state === "recorded" ? answer.score : null,
          dueOn: waveDueOn({ kind: wave.kind, dayOffset: wave.day_offset }, cohort),
        };
      }),
  };
}

/** Months to choose from, newest first. Today's month is not over yet, so it comes last in the suggestions. */
export function recentMonths(today: string, count = 24): string[] {
  const [year, month] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 10));
}
