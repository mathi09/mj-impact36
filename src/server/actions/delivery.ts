"use server";

import { z } from "zod";
import { changed, maybe, must, type Db } from "@/data/client";
import { malaysianDate } from "@/domain/dates";
import { RESPONSIBLE_PARTIES } from "@/domain/options";
import { checked, httpsLink, isoDate, oneOf, optionalIsoDate, optionalOneOf, optionalText, optionalTime, optionalUuid, text, uuid } from "@/domain/validation";
import { MANAGERS, memberAction, STAFF, UserError } from "../action";

const atLeast3 = (max: number) => text(max).refine((v) => v.length >= 3, "errors.tooShort");

const sessionFields = {
  title: atLeast3(200),
  objectives: optionalText(2000),
  /** A member of the team, or "other" with a name. */
  facilitator: z.union([z.uuid(), z.literal("other")], "errors.choose"),
  facilitator_name: optionalText(160),
  session_date: isoDate,
  starts_at: optionalTime,
  ends_at: optionalTime,
  mode: oneOf(["in_person", "online"]),
  venue: optionalText(200),
  online_link: httpsLink,
};

type SessionInput = z.output<z.ZodObject<typeof sessionFields>>;
const outsiderNamed = (v: SessionInput) => v.facilitator !== "other" || v.facilitator_name !== null;
const outsiderNamedError: { path: string[]; message: string } = { path: ["facilitator_name"], message: "errors.required" };
const timesInOrder = (v: SessionInput) => !v.starts_at || !v.ends_at || v.ends_at > v.starts_at;
const timesInOrderError: { path: string[]; message: string } = { path: ["ends_at"], message: "errors.endTimeBeforeStart" };

const facilitatorOf = (v: SessionInput) => ({
  facilitator_id: v.facilitator === "other" ? null : v.facilitator,
  facilitator_name: v.facilitator === "other" ? v.facilitator_name : null,
});

export const createSession = memberAction(
  "session.create",
  STAFF,
  z
    .object({
      cohort_id: uuid,
      kind: oneOf(["training", "coaching"]),
      format: z.enum(["group", "individual"]).catch("group"),
      enrolments: z.array(uuid).optional(),
      ...sessionFields,
    })
    .refine(outsiderNamed, outsiderNamedError)
    .refine(timesInOrder, timesInOrderError)
    .refine((v) => v.kind === "training" || v.format === "group" || (v.enrolments?.length ?? 0) > 0, { path: ["enrolments"], message: "errors.db.choose_participant" }),
  async (input, session) => {
    const { facilitator_id, facilitator_name } = facilitatorOf(input);
    const individual = input.kind === "coaching" && input.format === "individual";
    const id = must(
      await session.db.rpc("create_session", {
        p_cohort: input.cohort_id,
        p_kind: input.kind,
        p_title: input.title,
        p_session_date: input.session_date,
        p_format: individual ? "individual" : "group",
        p_objectives: input.objectives ?? undefined,
        p_facilitator: facilitator_id ?? undefined,
        p_facilitator_name: facilitator_name ?? undefined,
        p_starts_at: input.starts_at ?? undefined,
        p_ends_at: input.ends_at ?? undefined,
        p_mode: input.mode,
        p_venue: input.venue ?? undefined,
        p_online_link: input.online_link ?? undefined,
        p_enrolments: individual ? input.enrolments : [],
      }),
    );
    return { message: "sessions.created", redirectTo: `/sessions/${id}` };
  },
);

async function hasMarks(db: Db, orgId: string, sessionId: string): Promise<boolean> {
  const { count, error } = await db.from("attendance").select("id", { count: "exact", head: true }).eq("organisation_id", orgId).eq("session_id", sessionId).neq("status", "unmarked");
  if (error) must({ data: null, error });
  return (count ?? 0) > 0;
}

export const updateSession = memberAction(
  "session.update",
  STAFF,
  z
    .object({ id: uuid, ...sessionFields })
    .refine(outsiderNamed, outsiderNamedError)
    .refine(timesInOrder, timesInOrderError),
  async (input, session) => {
    if (input.session_date > malaysianDate() && (await hasMarks(session.db, session.orgId, input.id))) {
      throw new UserError("sessions.dateHasMarks", "session_date");
    }
    const { title, objectives, session_date, starts_at, ends_at, mode, venue, online_link } = input;
    changed(
      await session.db
        .from("sessions")
        .update({ title, objectives, session_date, starts_at, ends_at, mode, venue, online_link, ...facilitatorOf(input) })
        .eq("organisation_id", session.orgId)
        .eq("id", input.id)
        .select("id"),
    );
    return { message: "sessions.updated", redirectTo: `/sessions/${input.id}` };
  },
);

export const setSessionCancelled = memberAction("session.cancel", STAFF, z.object({ id: uuid, cancelled: checked }), async ({ id, cancelled }, session) => {
  // A session that already has marks goes back to delivered, not to planned.
  const status = cancelled ? "cancelled" : (await hasMarks(session.db, session.orgId, id)) ? "delivered" : "scheduled";
  changed(await session.db.from("sessions").update({ status }).eq("organisation_id", session.orgId).eq("id", id).select("id"));
  return { message: cancelled ? "sessions.cancelled" : "sessions.updated" };
});

const mark = z.enum(["present", "absent", "excused", "unmarked"]);

export const markAttendance = memberAction(
  "session.attendance",
  STAFF,
  z.object({ session_id: uuid, marks: z.record(z.uuid(), mark), was: z.record(z.uuid(), mark), reason: optionalText(500) }),
  async (input, session) => {
    // Only what this person changed is sent, so a colleague's marks made in the meantime are kept.
    const marks = Object.entries(input.marks)
      .filter(([id, status]) => input.was[id] !== status)
      .map(([enrolment_id, status]) => ({ enrolment_id, status }));
    if (marks.length === 0) return { message: "sessions.attendanceSame" };
    if (!input.reason && marks.some((m) => input.was[m.enrolment_id] !== "unmarked")) throw new UserError("errors.db.correction_needs_reason", "reason");
    must(await session.db.rpc("mark_attendance", { p_session: input.session_id, p_marks: marks, p_reason: input.reason ?? undefined }));
    return { message: "sessions.attendanceSaved" };
  },
);

export const saveSummary = memberAction(
  "coaching.summary",
  STAFF,
  z.object({ session_id: uuid, summary: optionalText(6000), submit: checked }),
  async (input, session) => {
    if (input.submit && !input.summary) throw new UserError("errors.db.summary_required", "summary");
    maybe(await session.db.rpc("save_coaching_summary", { p_session: input.session_id, p_summary: input.summary ?? "", p_submit: input.submit }));
    return { message: input.submit ? "coaching.summarySubmitted" : "coaching.summarySaved" };
  },
);

export const saveNote = memberAction(
  "coaching.note",
  STAFF,
  z.object({ id: optionalUuid, session_id: uuid, enrolment_id: uuid, note: text(4000) }),
  async ({ id, session_id, enrolment_id, note }, session) => {
    if (id) {
      changed(await session.db.from("coaching_notes").update({ note }).eq("organisation_id", session.orgId).eq("id", id).eq("author_id", session.userId).select("id"));
    } else {
      const { programme_id } = must(await session.db.from("sessions").select("programme_id").eq("organisation_id", session.orgId).eq("id", session_id).single());
      maybe(await session.db.from("coaching_notes").insert({ organisation_id: session.orgId, programme_id, session_id, enrolment_id, note }));
    }
    return { message: "coaching.noteSaved" };
  },
);

export const deleteNote = memberAction("coaching.note_delete", STAFF, z.object({ id: uuid }), async ({ id }, session) => {
  changed(await session.db.from("coaching_notes").delete().eq("organisation_id", session.orgId).eq("id", id).eq("author_id", session.userId).select("id"));
  return { message: "coaching.noteDeleted" };
});

export const createFollowUp = memberAction(
  "follow_up.create",
  STAFF,
  z.object({
    enrolment_id: uuid,
    session_id: optionalUuid,
    challenge: atLeast3(1000),
    action_agreed: atLeast3(1000),
    responsible: oneOf(RESPONSIBLE_PARTIES),
    assigned_to: uuid,
    due_on: isoDate,
  }),
  async (input, session) => {
    const id = must(
      await session.db.rpc("create_follow_up", {
        p_enrolment: input.enrolment_id,
        p_challenge: input.challenge,
        p_action: input.action_agreed,
        p_due_on: input.due_on,
        p_responsible: input.responsible,
        p_assigned_to: input.assigned_to,
        p_session: input.session_id ?? undefined,
      }),
    );
    return { message: "followUps.created", redirectTo: input.session_id ? `/sessions/${input.session_id}#actions` : `/follow-ups/${id}` };
  },
);

export const updateFollowUp = memberAction(
  "follow_up.update",
  STAFF,
  z
    .object({
      id: uuid,
      status: oneOf(["in_progress", "completed", "cancelled"]),
      progress: optionalText(2000),
      result: optionalText(2000),
      evidence_ref: optionalText(500),
      due_on: optionalIsoDate,
      plan_next: checked,
      next_action: optionalText(1000),
      next_due_on: optionalIsoDate,
      next_responsible: optionalOneOf(RESPONSIBLE_PARTIES),
      next_challenge: optionalText(1000),
    })
    .refine((v) => v.status !== "completed" || v.result !== null, { path: ["result"], message: "errors.db.result_required" })
    .refine((v) => !v.plan_next || (v.next_action?.length ?? 0) >= 3, { path: ["next_action"], message: "errors.tooShort" })
    .refine((v) => !v.plan_next || v.next_due_on !== null, { path: ["next_due_on"], message: "errors.db.due_date_required" }),
  async (input, session) => {
    maybe(
      await session.db.rpc("update_follow_up", {
        p_follow_up: input.id,
        p_status: input.status,
        p_progress: input.progress ?? undefined,
        p_result: input.result ?? undefined,
        p_evidence_ref: input.evidence_ref ?? undefined,
        p_due_on: input.due_on ?? undefined,
        ...(input.plan_next && {
          p_next_action: input.next_action!,
          p_next_due_on: input.next_due_on!,
          p_next_responsible: input.next_responsible ?? undefined,
          p_next_challenge: input.next_challenge ?? undefined,
        }),
      }),
    );
    return { message: "followUps.updated" };
  },
);

export const reassignFollowUp = memberAction("follow_up.reassign", MANAGERS, z.object({ id: uuid, assigned_to: uuid }), async (input, { db, orgId }) => {
  if (!maybe(await db.from("follow_ups").select("id").eq("organisation_id", orgId).eq("id", input.id).maybeSingle())) throw new UserError("errors.missingRecord");
  maybe(await db.rpc("reassign_follow_up", { p_follow_up: input.id, p_assigned_to: input.assigned_to }));
  return { message: "followUps.reassigned" };
});
