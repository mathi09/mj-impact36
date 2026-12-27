import { describe, expect, it } from "vitest";
import { buildFigures, summariseFollowUps, type SessionFact } from "@/domain/metrics";
import { facts, filters, person } from "../helpers/facts";

const session = (id: string, kind: SessionFact["kind"], status: SessionFact["status"], date = "2027-01-06"): SessionFact => ({ id, cohortId: "cohort-a", kind, status, date });

describe("attendance", () => {
  const programme = facts({
    enrolments: [person("p1"), person("p2"), person("p3", { permission: "declined" })],
    sessions: [session("t1", "training", "delivered"), session("t2", "training", "scheduled", "2027-04-01"), session("t3", "training", "cancelled"), session("c1", "coaching", "delivered")],
    attendance: [
      { sessionId: "t1", enrolmentId: "p1", status: "present" },
      { sessionId: "t1", enrolmentId: "p2", status: "excused" },
      { sessionId: "t1", enrolmentId: "p3", status: "present" },
      { sessionId: "t2", enrolmentId: "p1", status: "unmarked" },
      { sessionId: "c1", enrolmentId: "p1", status: "absent" },
      { sessionId: "c1", enrolmentId: "p2", status: "unmarked" },
    ],
  });

  it("leaves unmarked places out of the rate and shows them separately", () => {
    const { attendance } = buildFigures(programme, filters());
    expect(attendance.marks).toEqual({ present: 2, absent: 1, excused: 1, unmarked: 1 });
    expect(attendance.attendanceRate).toEqual({ numerator: 2, denominator: 4, percent: 50 });
    expect(attendance.sessions).toEqual({ training: 1, coaching: 1, cancelled: 1, upcoming: 1 });
  });

  it("counts who came to training, whatever their monitoring permission", () => {
    expect(buildFigures(programme, filters()).attendance.attendedTraining).toMatchObject({ numerator: 2, denominator: 3 });
  });
});

describe("follow-ups", () => {
  it("sorts by due date in Malaysian calendar days", () => {
    const item = (dueOn: string, status = "open") => ({ dueOn, status });
    const list = [item("2027-02-28"), item("2027-03-01"), item("2027-03-02", "in_progress"), item("2027-03-08"), item("2027-03-09"), item("2027-02-01", "completed"), item("2027-02-01", "cancelled")];
    expect(summariseFollowUps(list, "2027-03-01")).toEqual({ open: 5, overdue: 1, dueToday: 1, nextSevenDays: 2, completed: 1 });
  });
});
