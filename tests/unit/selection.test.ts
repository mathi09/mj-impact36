import { describe, expect, it } from "vitest";
import { buildFigures, scopeToCohort, selectPeople, type Filters, type ProgrammeFacts, type Selection } from "@/domain/metrics";
import { AT_LEAST_50, facts, filters, FU30, MORE_THAN_50, person, POST, PRE, score, specifiedProgramme, V2 } from "../helpers/facts";

const size = (data: ProgrammeFacts, f: Filters, selection: Selection, detail = {}) =>
  selectPeople(scopeToCohort(data, f.cohortId), buildFigures(data, f).people, f, selection, detail).size;

describe("lists opened from a count", () => {
  it("hold as many people as the count, for the specified programme and for each cohort", () => {
    const data = specifiedProgramme();
    for (const f of [filters(), filters({ cohortId: "cohort-a" }), filters({ cohortId: "cohort-b" })]) {
      const { comparison, waves } = buildFigures(data, f);
      expect(size(data, f, "matched")).toBe(comparison.matched);
      expect(size(data, f, "pre_only")).toBe(comparison.preOnly);
      expect(size(data, f, "post_only")).toBe(comparison.postOnly);
      expect(size(data, f, "neither")).toBe(comparison.neither);
      expect(size(data, f, "improved")).toBe(comparison.results!.improved);
      expect(size(data, f, "target_met", { targetId: MORE_THAN_50.id })).toBe(comparison.targets[0]!.met.numerator);
      expect(size(data, f, "target_not_met", { targetId: MORE_THAN_50.id })).toBe(comparison.targets[0]!.met.denominator - comparison.targets[0]!.met.numerator);
      expect(size(data, f, "target_not_met", { targetId: AT_LEAST_50.id })).toBe(0);
      for (const wave of waves.coverage) expect(size(data, f, "wave_missing", { waveId: wave.waveId })).toBe(wave.missing);
    }
  });

  it("follow the period, versions, permission and people who left", () => {
    const data = facts({
      enrolments: [person("a"), person("b"), person("c", { permission: "withdrawn" }), person("d", { status: "withdrawn" })],
      scores: [
        score("a", PRE, 4),
        score("a", POST, 8, { assessedOn: "2027-01-25" }),
        score("b", PRE, 4),
        score("b", POST, 9, { instrumentVersionId: V2 }),
        score("c", PRE, 4),
        score("c", POST, 9),
        score("d", FU30, null, { state: "declined" }),
      ],
      sessions: [{ id: "s", cohortId: "cohort-a", kind: "training", status: "delivered", date: "2027-01-06" }],
      attendance: [
        { sessionId: "s", enrolmentId: "a", status: "present" },
        { sessionId: "s", enrolmentId: "b", status: "absent" },
      ],
    });
    const january = filters({ period: { from: "2027-01-01", to: "2027-01-21" } });
    const figures = buildFigures(data, january);
    expect(size(data, january, "outside_period")).toBe(1);
    expect(figures.comparison.outsidePeriod).toBe(1);
    expect(size(data, filters(), "version_mismatch")).toBe(buildFigures(data, filters()).comparison.versionMismatch);
    expect(size(data, filters(), "excluded")).toBe(1);
    expect(size(data, filters(), "left")).toBe(1);
    expect(size(data, january, "attended")).toBe(figures.attendance.attendedTraining.numerator);
    expect(size(data, january, "not_attended")).toBe(3);
    expect(size(data, filters(), "wave_missing", { waveId: FU30 })).toBe(figures.waves.coverage[2]!.missing);
  });
});
