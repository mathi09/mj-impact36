import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type Db } from "@/data/client";
import { addDays, malaysianDate } from "@/domain/dates";
import { newToken, sha256 } from "@/lib/tokens";
import { privileged } from "../../scripts/lib/local";
import { answer, approve, createWorkspace, draftReport, enrol, score, stored, type Workspace } from "../helpers/workspace";

let ws: Workspace;
const today = malaysianDate();

beforeAll(async () => {
  ws = await createWorkspace("Pentadbiran");
});

describe("invitations", () => {
  const invite = async (email: string, role: "coach" | "viewer" = "coach") => {
    const token = newToken();
    const hash = sha256(token);
    const id = must(await ws.admin.db.rpc("create_invitation", { p_org: ws.orgId, p_email: email, p_role: role, p_token_hash: hash }));
    return { id, token, hash };
  };
  const accept = (hash: string, user: string) => answer(privileged().rpc("accept_invitation", { p_token_hash: hash, p_user: user, p_full_name: "Orang Baharu", p_language: "ms" }));
  const account = async (email: string) => {
    const { data, error } = await privileged().auth.admin.createUser({ email, password: "Ujian-Tempatan-360", email_confirm: true });
    if (error) throw error;
    return data.user.id;
  };

  it("work once, for the invited address only", async () => {
    const [invited, somebody] = [`jemput.${ws.tag}@ujian.example`, `lain.${ws.tag}@ujian.example`];
    const [user, stranger] = await Promise.all([account(invited), account(somebody)]);
    const { hash } = await invite(invited.toUpperCase());
    expect(await accept(hash, stranger)).toBe("invitation_other_person");
    expect(await accept(sha256("teka"), user)).toBe("invitation_not_valid");
    expect(await accept(hash, user)).toBe("allowed");
    expect(await accept(hash, user)).toBe("invitation_not_valid");
    expect(must(await ws.admin.db.from("memberships").select("role, status").eq("organisation_id", ws.orgId).eq("user_id", user).single())).toEqual({ role: "coach", status: "active" });
    expect(await answer(ws.admin.db.rpc("create_invitation", { p_org: ws.orgId, p_email: invited, p_role: "viewer", p_token_hash: sha256("sekali lagi") }))).toBe("already_member");
  });

  it("stop working when withdrawn, replaced or older than seven days", async () => {
    const email = `tamat.${ws.tag}@ujian.example`;
    const user = await account(email);
    const first = await invite(email);
    const second = await invite(email);
    expect(await accept(first.hash, user)).toBe("invitation_not_valid");
    maybe(await ws.admin.db.rpc("revoke_invitation", { p_invitation: second.id }));
    expect(await accept(second.hash, user)).toBe("invitation_not_valid");
    const third = await invite(email);
    const [{ days }] = (await stored<{ days: number }>("select round(extract(epoch from expires_at - created_at) / 86400)::int as days from public.invitations where id = $1", [third.id])) as [{ days: number }];
    expect(days).toBe(7);
    await stored("update public.invitations set expires_at = now() - interval '1 minute' where id = $1", [third.id]);
    expect(await accept(third.hash, user)).toBe("invitation_not_valid");
  });

  it("keep only a fingerprint of the link", async () => {
    const { token } = await invite(`rahsia.${ws.tag}@ujian.example`);
    const [row] = await stored<{ found: number }>("select count(*)::int as found from public.invitations where token_hash = $1 or email = $1", [token]);
    expect(row!.found).toBe(0);
    expect(await stored("select 1 from public.audit_events where organisation_id = $1 and details::text like '%' || $2 || '%'", [ws.orgId, token])).toEqual([]);
  });
});

describe("members", () => {
  const set = (userId: string, role: "org_admin" | "programme_manager" | "coach" | "viewer", status: "active" | "suspended" = "active", db = ws.admin.db) =>
    answer(db.rpc("set_member", { p_org: ws.orgId, p_user: userId, p_role: role, p_status: status }));

  it("always include one active administrator", async () => {
    expect(await set(ws.admin.id, "coach")).toBe("last_administrator");
    expect(await set(ws.admin.id, "org_admin", "suspended")).toBe("last_administrator");
    expect(await set(ws.admin.id, "org_admin", "suspended", ws.platform.db)).toBe("last_administrator");
  });

  it("cannot raise their own role", async () => {
    for (const person of [ws.manager, ws.coachA, ws.funder]) expect(await set(person.id, "org_admin", "active", person.db)).toBe("42501");
    expect(await answer(ws.coachA.db.from("memberships").update({ role: "org_admin" }).eq("user_id", ws.coachA.id).select("id"))).toBe("42501");
    expect(await answer(ws.coachA.db.from("memberships").insert({ organisation_id: ws.orgId, user_id: ws.coachA.id, role: "org_admin" }).select("id"))).toBe("42501");
    // A platform administrator appoints administrators and touches nobody else.
    expect(await set(ws.coachA.id, "org_admin", "active", ws.platform.db)).toBe("42501");
  });

  it("lose their assignments when their role changes", async () => {
    const coaches = async () => must(await ws.admin.db.from("cohort_coaches").select("cohort_id").eq("user_id", ws.coachB.id)).length;
    expect(await coaches()).toBe(1);
    expect(await set(ws.coachB.id, "viewer")).toBe("allowed");
    expect(await coaches()).toBe(0);
    expect((await ws.coachB.db.from("cohorts").select("id")).data).toEqual([]);
    expect(await answer(ws.manager.db.from("cohort_coaches").insert({ organisation_id: ws.orgId, cohort_id: ws.cohortB, user_id: ws.coachB.id }).select())).toBe("person_is_not_a_coach");
    expect(await answer(ws.admin.db.from("programme_managers").insert({ organisation_id: ws.orgId, programme_id: ws.programmeId, user_id: ws.coachB.id }).select())).toBe("person_is_not_a_manager");
    expect(await set(ws.coachB.id, "coach")).toBe("allowed");
    // Coming back as a coach does not bring the old cohort back.
    expect(await coaches()).toBe(0);
    must(await ws.manager.db.from("cohort_coaches").insert({ organisation_id: ws.orgId, cohort_id: ws.cohortB, user_id: ws.coachB.id }).select());
  });

  it("lose shared reports when they stop being a viewer", async () => {
    const id = await draftReport(ws, { title: "Dikongsi" });
    await approve(ws, id);
    maybe(await ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }));
    expect(await set(ws.funder.id, "coach")).toBe("allowed");
    expect(await set(ws.funder.id, "viewer")).toBe("allowed");
    expect((await ws.funder.db.from("report_publications").select("report_id")).data).toEqual([]);
  });
});

describe("organisations", () => {
  it("are created by a platform administrator, ready to use", async () => {
    const create = (db: Workspace["admin"]["db"], prefix = "UJ") =>
      db.rpc("create_organisation", { p_name: "Organisasi Ujian Baharu", p_slug: `ujian-${ws.tag}-baharu`, p_language: "ms", p_code_prefix: prefix, p_synthetic: true });
    expect(await answer(create(ws.admin.db))).toBe("42501");
    expect(await answer(create(ws.platform.db, "terlalu panjang"))).toBe("23514");
    const id = must(await create(ws.platform.db));
    const [row] = await stored<{ notices: number; versions: number; indicators: number }>(
      `select (select count(*)::int from public.consent_notices where organisation_id = $1) as notices,
              (select count(*)::int from public.instrument_versions where organisation_id = $1 and status = 'published') as versions,
              (select count(*)::int from public.outcome_indicators where organisation_id = $1) as indicators`,
      [id],
    );
    expect(row).toEqual({ notices: 5, versions: 1, indicators: 5 });
  });

  it("close for everybody when archived, and open again when restored", async () => {
    const cohorts = async () => must(await ws.manager.db.from("cohorts").select("id")).length;
    expect(await cohorts()).toBe(2);
    maybe(await ws.platform.db.rpc("archive_organisation", { p_org: ws.orgId, p_archived: true }));
    try {
      expect(await cohorts()).toBe(0);
      expect(await answer(ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Tidak Boleh" }))).toBe("42501");
    } finally {
      maybe(await ws.platform.db.rpc("archive_organisation", { p_org: ws.orgId, p_archived: false }));
    }
    expect(await cohorts()).toBe(2);
  });
});

describe("notices and measures", () => {
  it("keep the notice each person answered", async () => {
    const before = await enrol(ws, ws.cohortA, "Notis Lama");
    expect(await answer(ws.manager.db.rpc("publish_consent_notice", { p_org: ws.orgId, p_purpose: "research_use", p_body_en: "A new text for research use.", p_body_ms: "Teks baharu untuk penyelidikan." }))).toBe("42501");
    must(await ws.admin.db.rpc("publish_consent_notice", { p_org: ws.orgId, p_purpose: "research_use", p_body_en: "A new text for research use.", p_body_ms: "Teks baharu untuk penyelidikan." }));
    const after = await enrol(ws, ws.cohortA, "Notis Baharu");
    const version = async (id: string) =>
      must(await ws.manager.db.from("consent_records").select("notice:consent_notices(version)").eq("participant_id", id).eq("purpose", "research_use").single()).notice.version;
    expect([await version(before.participantId), await version(after.participantId)]).toEqual([1, 2]);
    await expect(stored("update public.consent_notices set body_en = 'x' where organisation_id = $1", [ws.orgId])).rejects.toThrow(/record_is_permanent/);
  });

  it("let an administrator add and rename a measure, not change what it means", async () => {
    const add = (code: string, type: "count" | "codes" = "count") =>
      ws.admin.db.rpc("create_indicator", { p_org: ws.orgId, p_code: code, p_label_en: "Orders by phone", p_label_ms: "Pesanan telefon", p_type: type, p_unit: "ORDERS" });
    expect(await answer(add("challenges_two", "codes"))).toBe("indicator_needs_options");
    const id = must(await add("phone_orders"));
    expect(await answer(add("phone_orders"))).toBe("23505");
    must(await ws.admin.db.from("outcome_indicators").update({ label_en: "Phone orders" }).eq("id", id).select("id"));
    expect(await answer(ws.admin.db.from("outcome_indicators").update({ unit: "RM" }).eq("id", id).select("id"))).toBe("42501");
    expect((await ws.manager.db.from("outcome_indicators").update({ label_en: "Other" }).eq("id", id).select("id")).data).toEqual([]);
  });
});

describe("the retention review", () => {
  const FULL_NAME = "Sepiah Rahsia binti Kosong";
  const PHONE = "+60177770001";
  const SECRETS = [FULL_NAME, PHONE, "RUJ-RAHSIA", "Alasan rahsia", "Cabaran rahsia", "Tindakan rahsia", "Keputusan rahsia", "Nota rahsia", "Ringkasan rahsia", "Bukti rahsia"];

  /** Every place in this organisation where one of these words can still be read, whatever the table. */
  const findable = async (words: string[]) => {
    const tables = await stored<{ name: string }>("select table_name as name from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where c.table_schema = 'public' and c.column_name = 'organisation_id' and t.table_type = 'BASE TABLE'");
    const rows = await stored<{ name: string; word: string }>(
      tables.map(({ name }) => `select '${name}' as name, w.word from public.${name} t, unnest($2::text[]) as w(word) where t.organisation_id = $1 and t::text ilike '%' || w.word || '%' group by 1, 2`).join(" union all "),
      [ws.orgId, words],
    );
    return rows.map((r) => `${r.name}: ${r.word}`).sort();
  };

  it("lists people from the date the organisation chose, and counts who comes later", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Semakan Simpanan");
    const { ends_on } = must(await ws.admin.db.from("cohorts").select("ends_on").eq("id", ws.cohortA).single());
    const due = async () => must(await ws.admin.db.rpc("retention_due", { p_org: ws.orgId })).map((r) => r.participant_id);
    const later = async () => must(await ws.admin.db.rpc("retention_calendar", { p_org: ws.orgId })).reduce((sum, r) => sum + r.people, 0);
    expect(ends_on > today).toBe(true);
    expect(await due()).not.toContain(participantId);
    const waiting = await later();
    expect(waiting).toBeGreaterThan(0);
    // The cohort ended two months ago and records are kept for one.
    must(await ws.admin.db.from("organisations").update({ retention_months: 1 }).eq("id", ws.orgId).select("id"));
    must(await ws.manager.db.from("cohorts").update({ starts_on: addDays(today, -100), ends_on: addDays(today, -62) }).eq("id", ws.cohortA).select("id"));
    try {
      expect(await due()).toContain(participantId);
      expect(await later()).toBeLessThan(waiting);
      expect(await answer(ws.manager.db.rpc("retention_due", { p_org: ws.orgId }))).toBe("42501");
    } finally {
      must(await ws.manager.db.from("cohorts").update({ starts_on: addDays(today, -60), ends_on }).eq("id", ws.cohortA).select("id"));
      must(await ws.admin.db.from("organisations").update({ retention_months: 24 }).eq("id", ws.orgId).select("id"));
    }
  });

  it("comes back after a decision to keep details longer, and the decision can end earlier", async () => {
    const { admin, manager } = ws;
    const { participantId } = await enrol(ws, ws.cohortB, "Simpan Lebih Lama");
    const { ends_on } = must(await admin.db.from("cohorts").select("ends_on").eq("id", ws.cohortB).single());
    const due = async () => must(await admin.db.rpc("retention_due", { p_org: ws.orgId })).find((r) => r.participant_id === participantId)?.review_on ?? null;
    const later = async () => must(await admin.db.rpc("retention_calendar", { p_org: ws.orgId })).reduce((sum, r) => sum + r.people, 0);
    const keep = (until: string, reason = "Tuntutan masih berjalan", db = admin.db) => answer(db.rpc("set_retention_hold", { p_participant: participantId, p_until: until, p_reason: reason }));
    must(await admin.db.from("organisations").update({ retention_months: 1 }).eq("id", ws.orgId).select("id"));
    must(await manager.db.from("cohorts").update({ starts_on: addDays(today, -100), ends_on: addDays(today, -62) }).eq("id", ws.cohortB).select("id"));
    try {
      expect(await due()).not.toBeNull();
      const planned = await later();
      expect(await keep(addDays(today, 90), undefined, manager.db)).toBe("42501");
      expect(await keep(today)).toBe("keep_until_wrong");
      expect(await keep(addDays(today, 4000))).toBe("keep_until_wrong");
      expect(await keep(addDays(today, 90), "  ")).toBe("reason_required");
      expect(await keep(addDays(today, 90))).toBe("allowed");
      expect([await due(), await later()]).toEqual([null, planned + 1]);
      // A second decision replaces the first one. The history keeps both dates and leaves the reason out.
      expect(await keep(addDays(today, 120), "Sebab kedua")).toBe("allowed");
      expect(must(await admin.db.from("retention_holds").select("keep_until, reason, decided_by").eq("participant_id", participantId))).toEqual([{ keep_until: addDays(today, 120), reason: "Sebab kedua", decided_by: admin.id }]);
      const history = must(await admin.db.from("audit_events").select("action, details").eq("entity", "retention_holds").eq("entity_id", participantId).order("id"));
      expect(history.map((h) => h.action)).toEqual(["retention_holds.insert", "retention_holds.update"]);
      expect(history[1]!.details).toMatchObject({ before: { keep_until: addDays(today, 90) }, after: { keep_until: addDays(today, 120) } });
      expect(JSON.stringify(history)).not.toMatch(/Tuntutan|Sebab kedua/);
      // The day after the last day, the person is on the list again, with that day as the date of the review.
      await stored("update public.retention_holds set keep_until = $2 where participant_id = $1", [participantId, addDays(today, -1)]);
      expect(await due()).toBe(today);
      expect(await keep(addDays(today, 60))).toBe("allowed");
      expect(await answer(manager.db.rpc("end_retention_hold", { p_participant: participantId }))).toBe("42501");
      maybe(await admin.db.rpc("end_retention_hold", { p_participant: participantId }));
      expect(await due()).not.toBeNull();
      expect(must(await admin.db.from("retention_holds").select("participant_id").eq("participant_id", participantId))).toEqual([]);
    } finally {
      must(await manager.db.from("cohorts").update({ starts_on: addDays(today, -60), ends_on }).eq("id", ws.cohortB).select("id"));
      must(await admin.db.from("organisations").update({ retention_months: 24 }).eq("id", ws.orgId).select("id"));
    }
  });

  it("removes every trace of the person's name and words, and keeps the coded results", async () => {
    const { manager, admin, coachA } = ws;
    const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, FULL_NAME, { phone: PHONE, reference: "RUJ-RAHSIA" });
    await score(ws, enrolmentId, "baseline", 3, -40);
    await score(ws, enrolmentId, "baseline", 4, -40, { reason: "Alasan rahsia skor" });
    await score(ws, enrolmentId, "post", 9);
    const session = must(
      await coachA.db.rpc("create_session", {
        p_cohort: ws.cohortA,
        p_kind: "coaching",
        p_format: "individual",
        p_title: `Lawatan ke rumah ${FULL_NAME}`,
        p_session_date: addDays(today, -3),
        p_facilitator: coachA.id,
        p_enrolments: [enrolmentId],
      }),
    );
    maybe(await coachA.db.rpc("mark_attendance", { p_session: session, p_marks: [{ enrolment_id: enrolmentId, status: "absent" }] }));
    maybe(await coachA.db.rpc("mark_attendance", { p_session: session, p_marks: [{ enrolment_id: enrolmentId, status: "present" }], p_reason: "Alasan rahsia kehadiran" }));
    maybe(await coachA.db.rpc("save_coaching_summary", { p_session: session, p_summary: "Ringkasan rahsia", p_submit: true }));
    must(await coachA.db.from("coaching_notes").insert({ organisation_id: ws.orgId, programme_id: ws.programmeId, session_id: session, enrolment_id: enrolmentId, note: "Nota rahsia" }).select("id"));
    const action = must(await coachA.db.rpc("create_follow_up", { p_enrolment: enrolmentId, p_challenge: "Cabaran rahsia", p_action: "Tindakan rahsia", p_due_on: today, p_session: session }));
    maybe(await coachA.db.rpc("update_follow_up", { p_follow_up: action, p_status: "completed", p_result: "Keputusan rahsia", p_evidence_ref: "Bukti rahsia" }));
    maybe(await manager.db.rpc("record_consent", { p_participant: participantId, p_purpose: "photographs", p_status: "withdrawn", p_recorded_on: today, p_note: "Alasan rahsia gambar" }));
    maybe(await manager.db.rpc("transfer_enrolment", { p_enrolment: enrolmentId, p_to_cohort: ws.cohortB, p_reason: "Alasan rahsia pindah" }));
    // A decision to keep the details holds the removal back until its last day is over.
    maybe(await admin.db.rpc("set_retention_hold", { p_participant: participantId, p_until: addDays(today, 5), p_reason: "Alasan rahsia simpan" }));
    expect((await findable(SECRETS)).length).toBeGreaterThan(10);

    const remove = (db = admin.db) => answer(db.rpc("anonymise_participant", { p_participant: participantId, p_reason: "Diminta oleh peserta" }));
    expect(await remove(manager.db)).toBe("42501");
    expect(await remove()).toBe("participant_still_active");
    maybe(await manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_reason: "Alasan rahsia keluar" }));
    // Removal must stay possible when the programme is archived.
    must(await manager.db.from("programmes").update({ archived_at: new Date().toISOString() }).eq("id", ws.programmeId).select("id"));
    try {
      expect(await answer(admin.db.rpc("anonymise_participant", { p_participant: participantId, p_reason: " " }))).toBe("reason_required");
      expect(await remove()).toBe("participant_kept");
      await stored("update public.retention_holds set keep_until = $2 where participant_id = $1", [participantId, addDays(today, -1)]);
      expect(await remove()).toBe("allowed");
      expect(await remove()).toBe("participant_already_removed");
      expect(await answer(admin.db.rpc("set_retention_hold", { p_participant: participantId, p_until: addDays(today, 5), p_reason: "Terlambat" }))).toBe("participant_already_removed");
    } finally {
      must(await manager.db.from("programmes").update({ archived_at: null }).eq("id", ws.programmeId).select("id"));
    }

    expect(await findable(SECRETS)).toEqual([]);
    const kept = must(await manager.db.from("assessments").select("total_score, status").eq("enrolment_id", enrolmentId).order("recorded_at"));
    expect(kept.map((a) => [a.total_score, a.status])).toEqual([
      [3, "superseded"],
      [4, "finalised"],
      [9, "finalised"],
    ]);
    expect(must(await manager.db.from("attendance").select("status").eq("enrolment_id", enrolmentId))).toEqual([{ status: "present" }]);
    const [event] = must(await admin.db.from("audit_events").select("actor_id, details").eq("entity", "participants").eq("entity_id", participantId).order("id", { ascending: false }).limit(1));
    expect(event).toMatchObject({ actor_id: admin.id, details: { reason: "Diminta oleh peserta" } });
  });
});

describe("the record of who opened a participant", () => {
  const switchTo = async (on: boolean) => must(await ws.admin.db.from("organisations").update({ record_reading: on }).eq("id", ws.orgId).select("id"));
  const open = (db: Db, participantId: string) => answer(db.rpc("log_reading", { p_participant: participantId }));

  it("is written only where the organisation asks for it, once a day for each person", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Dibuka Setiap Hari");
    const lines = async (db: Db = ws.admin.db) => must(await db.from("reading_log").select("reader_id, read_on").eq("participant_id", participantId).order("reader_id"));
    expect(await open(ws.coachA.db, participantId)).toBe("allowed");
    expect(await lines()).toEqual([]);
    await switchTo(true);
    try {
      for (const db of [ws.coachA.db, ws.coachA.db, ws.manager.db]) expect(await open(db, participantId)).toBe("allowed");
      expect(await lines()).toEqual([ws.coachA.id, ws.manager.id].sort().map((reader_id) => ({ reader_id, read_on: today })));
      // Nobody leaves a line for a person they may not open, and only administrators read the record.
      expect(await open(ws.coachB.db, participantId)).toBe("42501");
      expect(await Promise.all([ws.manager, ws.coachA, ws.funder].map((p) => lines(p.db)))).toEqual([[], [], []]);
      expect(await answer(ws.admin.db.from("reading_log").delete().eq("participant_id", participantId))).toBe("42501");
    } finally {
      await switchTo(false);
    }
  });

  it("drops lines after twelve months", async () => {
    const { participantId } = await enrol(ws, ws.cohortA, "Dibuka Tahun Lalu");
    await switchTo(true);
    try {
      const old = (days: number) =>
        stored("insert into public.reading_log (organisation_id, participant_id, reader_id, read_on) values ($1, $2, $3, $4)", [ws.orgId, participantId, ws.manager.id, addDays(today, -days)]);
      await Promise.all([old(300), old(400)]);
      expect(await open(ws.coachA.db, participantId)).toBe("allowed");
      const days = must(await ws.admin.db.from("reading_log").select("read_on").eq("participant_id", participantId).order("read_on")).map((r) => r.read_on);
      expect(days).toEqual([addDays(today, -300), today]);
    } finally {
      await switchTo(false);
    }
  });
});
