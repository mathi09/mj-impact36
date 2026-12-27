import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must } from "@/data/client";
import { addDays, malaysianDate } from "@/domain/dates";
import { answer, createWorkspace, enrol, type Workspace } from "../helpers/workspace";

let ws: Workspace;
let people: { participantId: string; enrolmentId: string }[];
const today = malaysianDate();

beforeAll(async () => {
  ws = await createWorkspace("Sesi");
  people = [];
  for (const name of ["Peserta Satu", "Peserta Dua", "Peserta Tiga"]) people.push(await enrol(ws, ws.cohortA, name));
});

const training = (on = -3) => ws.manager.db.rpc("create_session", { p_cohort: ws.cohortA, p_kind: "training", p_title: "Kelas ujian", p_session_date: addDays(today, on), p_facilitator_name: "Penceramah Ujian" });
const mark = (session: string, status: "present" | "absent" | "excused", reason?: string, who = people) =>
  ws.coachA.db.rpc("mark_attendance", { p_session: session, p_marks: who.map((p) => ({ enrolment_id: p.enrolmentId, status })), p_reason: reason });
const statuses = async (session: string) => must(await ws.coachA.db.from("attendance").select("enrolment_id, status").eq("session_id", session));

describe("attendance", () => {
  it("starts unmarked for the whole cohort and takes everyone in one step", async () => {
    const session = must(await training());
    expect((await statuses(session)).map((r) => r.status)).toEqual(["unmarked", "unmarked", "unmarked"]);
    expect(must(await mark(session, "present"))).toEqual({ changed: 3, corrected: 0 });
    expect(must(await ws.manager.db.from("sessions").select("status").eq("id", session).single()).status).toBe("delivered");
    // Someone who joins today is added to coming sessions, not to one that is over.
    const coming = must(await training(3));
    const late = await enrol(ws, ws.cohortA, "Peserta Lewat", { on: 0 });
    const listed = async (id: string) => (await statuses(id)).some((r) => r.enrolment_id === late.enrolmentId);
    expect([await listed(session), await listed(coming)]).toEqual([false, true]);
    maybe(await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: late.enrolmentId, p_status: "void", p_reason: "Ujian" }));
  });

  it("asks for a reason to correct a mark and keeps both values in the history", async () => {
    const session = must(await training());
    must(await mark(session, "present"));
    const one = [people[0]!];
    expect(await answer(mark(session, "absent", undefined, one))).toBe("correction_needs_reason");
    expect(must(await mark(session, "absent", "Tersalah tanda", one))).toEqual({ changed: 1, corrected: 1 });
    const { id } = must(await ws.manager.db.from("attendance").select("id").eq("session_id", session).eq("enrolment_id", people[0]!.enrolmentId).single());
    const [event] = must(await ws.admin.db.from("audit_events").select("actor_id, details").eq("entity_id", id).order("id", { ascending: false }).limit(1));
    expect(event).toMatchObject({ actor_id: ws.coachA.id, details: { before: { status: "present" }, after: { status: "absent" }, reason: "Tersalah tanda" } });
  });

  it("cannot be marked ahead of time, for a cancelled session or for someone else's list", async () => {
    const coming = must(await training(3));
    expect(await answer(mark(coming, "present"))).toBe("session_in_future");
    const stranger = await enrol(ws, ws.cohortB, "Peserta Kohort Lain");
    const session = must(await training());
    expect(await answer(mark(session, "present", undefined, [stranger]))).toBe("participant_not_in_session");
    must(await ws.manager.db.from("sessions").update({ status: "cancelled" }).eq("id", session).select("id"));
    expect(await answer(mark(session, "present"))).toBe("session_cancelled");
  });

  it("belongs to the manager for training, and to the coach as well for coaching", async () => {
    const plan = (kind: "training" | "coaching") =>
      answer(ws.coachA.db.rpc("create_session", { p_cohort: ws.cohortA, p_kind: kind, p_title: "Sesi pembimbing", p_session_date: today, p_facilitator: ws.coachA.id }));
    expect(await plan("training")).toBe("42501");
    expect(await plan("coaching")).toBe("allowed");
  });
});

describe("follow-ups", () => {
  const create = (more: { p_assigned_to?: string; p_session?: string } = {}) =>
    ws.coachA.db.rpc("create_follow_up", { p_enrolment: people[0]!.enrolmentId, p_challenge: "Kurang pelanggan", p_action: "Muat naik tiga gambar", p_due_on: today, ...more });
  const read = async (id: string) => must(await ws.manager.db.from("follow_ups").select("status, result, challenge, action_agreed, assigned_to, due_on, previous_id").eq("id", id).single());

  it("need a result to be completed, and carry the challenge to the next action", async () => {
    const id = must(await create());
    expect(await answer(ws.coachA.db.rpc("update_follow_up", { p_follow_up: id, p_status: "completed" }))).toBe("result_required");
    const next = must(
      await ws.coachA.db.rpc("update_follow_up", { p_follow_up: id, p_status: "completed", p_result: "Tiga gambar dimuat naik", p_next_action: "Balas semua mesej", p_next_due_on: addDays(today, 7) }),
    );
    expect(await read(id)).toMatchObject({ status: "completed", result: "Tiga gambar dimuat naik" });
    expect(await read(next)).toMatchObject({ status: "open", challenge: "Kurang pelanggan", action_agreed: "Balas semua mesej", assigned_to: ws.coachA.id, previous_id: id });
    expect(await answer(ws.coachA.db.rpc("update_follow_up", { p_follow_up: id, p_status: "in_progress" }))).toBe("follow_up_closed");
  });

  it("belong to somebody who can open the participant", async () => {
    expect(await answer(create({ p_assigned_to: ws.coachB.id }))).toBe("assignee_has_no_access");
    expect(await answer(create({ p_assigned_to: ws.funder.id }))).toBe("assignee_has_no_access");
    const byManager = must(await create({ p_assigned_to: ws.manager.id }));
    expect(await answer(ws.coachA.db.rpc("update_follow_up", { p_follow_up: byManager, p_status: "in_progress" }))).toBe("42501");
  });

  it("refer only to a session the participant was part of", async () => {
    const elsewhere = must(await ws.manager.db.rpc("create_session", { p_cohort: ws.cohortB, p_kind: "training", p_title: "Kelas lain", p_session_date: today, p_facilitator_name: "Penceramah" }));
    expect(await answer(create({ p_session: elsewhere }))).toBe("participant_not_in_session");
  });

  it("can be handed over when a coach leaves", async () => {
    const id = must(await create());
    must(await ws.manager.db.from("cohort_coaches").delete().eq("cohort_id", ws.cohortA).eq("user_id", ws.coachA.id).select());
    try {
      expect(await answer(ws.coachA.db.rpc("update_follow_up", { p_follow_up: id, p_status: "in_progress" }))).toBe("42501");
      expect(await answer(ws.manager.db.rpc("reassign_follow_up", { p_follow_up: id, p_assigned_to: ws.coachA.id }))).toBe("assignee_has_no_access");
      expect(await answer(ws.manager.db.rpc("reassign_follow_up", { p_follow_up: id, p_assigned_to: ws.manager.id }))).toBe("allowed");
      expect(await read(id)).toMatchObject({ assigned_to: ws.manager.id });
      // Nobody has to remember this step: the next action goes to the person recording it.
      const [left] = must(await ws.manager.db.from("follow_ups").select("id").eq("assigned_to", ws.coachA.id).in("status", ["open", "in_progress"]).limit(1));
      const next = must(await ws.manager.db.rpc("update_follow_up", { p_follow_up: left!.id, p_status: "completed", p_result: "Selesai", p_next_action: "Hubungi semula", p_next_due_on: addDays(today, 7) }));
      expect(await read(next)).toMatchObject({ assigned_to: ws.manager.id });
    } finally {
      must(await ws.manager.db.from("cohort_coaches").insert({ organisation_id: ws.orgId, cohort_id: ws.cohortA, user_id: ws.coachA.id }).select());
    }
  });
});

describe("coaching reports", () => {
  it("need a summary, and keep private notes out of it", async () => {
    const session = must(
      await ws.coachA.db.rpc("create_session", {
        p_cohort: ws.cohortA,
        p_kind: "coaching",
        p_format: "individual",
        p_title: "Lawatan",
        p_session_date: today,
        p_facilitator: ws.coachA.id,
        p_enrolments: [people[0]!.enrolmentId],
      }),
    );
    expect(await answer(ws.coachA.db.rpc("save_coaching_summary", { p_session: session, p_summary: " ", p_submit: true }))).toBe("summary_required");
    expect(await answer(ws.coachA.db.rpc("save_coaching_summary", { p_session: session, p_summary: "Semak harga jualan", p_submit: true }))).toBe("allowed");
    const note = { organisation_id: ws.orgId, programme_id: ws.programmeId, session_id: session, note: "Catatan sulit" };
    // Nobody can be written about in a session they were not part of.
    expect(await answer(ws.coachA.db.from("coaching_notes").insert({ ...note, enrolment_id: people[1]!.enrolmentId }).select("id"))).toBe("42501");
    must(await ws.coachA.db.from("coaching_notes").insert({ ...note, enrolment_id: people[0]!.enrolmentId }).select("id"));
    // Another person may read the summary of the session, never the note.
    expect(must(await ws.admin.db.from("sessions").select("shared_summary").eq("id", session).single()).shared_summary).toBe("Semak harga jualan");
    expect((await ws.admin.db.from("coaching_notes").select("note")).data).toEqual([]);
    expect(JSON.stringify(must(await ws.admin.db.from("audit_events").select("details").eq("entity", "coaching_notes")))).not.toContain("Catatan sulit");
  });
});
