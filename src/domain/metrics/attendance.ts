import { rate } from "./exact";
import type { AttendanceFact, Id, Period, Rate, SessionFact } from "./types";

export interface AttendanceSummary {
  sessions: { training: number; coaching: number; cancelled: number; upcoming: number };
  marks: { present: number; absent: number; excused: number; unmarked: number };
  /** Present out of all places marked present, absent or excused. */
  attendanceRate: Rate;
  /** People marked present at one or more training sessions, out of everyone enrolled. */
  attendedTraining: Rate;
}

const inPeriod = (date: string, period: Period) => (period.from === null || date >= period.from) && (period.to === null || date <= period.to);

const deliveredSessions = (sessions: SessionFact[], period: Period): SessionFact[] =>
  sessions.filter((s) => s.status === "delivered" && inPeriod(s.date, period));

/** Attendance needs no monitoring permission: it is the register of who came. */
export function summariseAttendance(input: { sessions: SessionFact[]; attendance: AttendanceFact[]; enrolmentIds: Id[]; period: Period }): AttendanceSummary {
  const enrolled = new Set(input.enrolmentIds);
  const delivered = deliveredSessions(input.sessions, input.period);
  const kinds = new Map(delivered.map((s) => [s.id, s.kind]));
  const marks = { present: 0, absent: 0, excused: 0, unmarked: 0 };
  const attended = new Set<Id>();
  for (const mark of input.attendance) {
    const kind = kinds.get(mark.sessionId);
    if (!kind || !enrolled.has(mark.enrolmentId)) continue;
    marks[mark.status] += 1;
    if (kind === "training" && mark.status === "present") attended.add(mark.enrolmentId);
  }
  const scoped = input.sessions.filter((s) => inPeriod(s.date, input.period));
  return {
    sessions: {
      training: delivered.filter((s) => s.kind === "training").length,
      coaching: delivered.filter((s) => s.kind === "coaching").length,
      cancelled: scoped.filter((s) => s.status === "cancelled").length,
      upcoming: scoped.filter((s) => s.status === "scheduled").length,
    },
    marks,
    attendanceRate: rate(marks.present, marks.present + marks.absent + marks.excused),
    attendedTraining: rate(attended.size, enrolled.size),
  };
}

export function peopleWhoAttendedTraining(sessions: SessionFact[], attendance: AttendanceFact[], period: Period): Set<Id> {
  const training = new Set(deliveredSessions(sessions, period).filter((s) => s.kind === "training").map((s) => s.id));
  return new Set(attendance.filter((a) => a.status === "present" && training.has(a.sessionId)).map((a) => a.enrolmentId));
}
