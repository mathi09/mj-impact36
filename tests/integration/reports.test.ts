import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type DataError } from "@/data/client";
import { loadResearchPermission, logExport } from "@/data/exports";
import { loadProgramme } from "@/data/facts";
import { listShared, liveReport, loadReport, loadShared, storeApproval } from "@/data/reports";
import { malaysianDate } from "@/domain/dates";
import { exportScope, exportTable, type ExportPurpose } from "@/domain/export";
import { canonical } from "@/domain/report/document";
import { sha256 } from "@/lib/tokens";
import { privileged } from "../../scripts/lib/local";
import { answer, approve, createWorkspace, draftReport, enrol, score, stored, type Workspace } from "../helpers/workspace";

let ws: Workspace;
let big: { participantId: string; enrolmentId: string }[];
let small: { participantId: string; enrolmentId: string }[];
const today = malaysianDate();

beforeAll(async () => {
  ws = await createWorkspace("Laporan");
  const add = async (cohort: string, name: string, pre: number, post: number) => {
    const who = await enrol(ws, cohort, name);
    await score(ws, who.enrolmentId, "baseline", pre, -40);
    await score(ws, who.enrolmentId, "post", post);
    return who;
  };
  big = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => add(ws.cohortA, `Laporan Besar ${i}`, 4, 8)));
  small = await Promise.all([1, 2].map((i) => add(ws.cohortB, `Laporan Kecil ${i}`, 2, 9)));
});

const publication = async (reportId: string) => {
  const [row] = await stored<{ external: unknown; internal: unknown; hash: string }>(
    "select p.content as external, s.content as internal, s.content_hash as hash from public.report_publications p join public.report_snapshots s using (report_id) where p.report_id = $1",
    [reportId],
  );
  return row!;
};
const funderSees = async (reportId: string) => ({
  listed: (await listShared(ws.funder.db, ws.orgId)).some((r) => r.id === reportId),
  opened: (await loadShared(ws.funder.db, ws.orgId, reportId)) !== null,
});
const HIDDEN = { listed: false, opened: false };
const SHOWN = { listed: true, opened: true };
const permission = (participantId: string, purpose: "programme_monitoring" | "research_use", status: "granted" | "withdrawn") =>
  ws.manager.db.rpc("record_consent", { p_participant: participantId, p_purpose: purpose, p_status: status, p_recorded_on: today });
const live = async (reportId: string) => {
  const organisation = { name: ws.orgName, isSynthetic: true, minGroupSize: 5 };
  return liveReport(ws.admin.db, ws.orgId, organisation, (await loadReport(ws.admin.db, ws.orgId, reportId))!);
};

describe("draft, review, approval and sharing", () => {
  it("follow one another, and only an administrator approves", async () => {
    const id = await draftReport(ws, { title: "Aliran kerja" });
    const { manager, admin, funder } = ws;
    expect(await funderSees(id)).toEqual(HIDDEN);
    expect(await answer(admin.db.rpc("share_report", { p_report: id, p_viewer: funder.id }))).toBe("report_not_approved");
    expect(await answer(admin.db.rpc("return_report", { p_report: id, p_note: "Belum dihantar" }))).toBe("report_wrong_step");
    maybe(await manager.db.rpc("submit_report", { p_report: id }));
    expect(await answer(manager.db.rpc("submit_report", { p_report: id }))).toBe("report_wrong_step");
    // A report under review can no longer be edited.
    expect((await manager.db.from("reports").update({ title: "Tajuk lain" }).eq("id", id).select("id")).data ?? []).toEqual([]);
    expect(await answer(manager.db.rpc("return_report", { p_report: id, p_note: "x" }))).toBe("42501");
    expect(await answer(admin.db.rpc("return_report", { p_report: id, p_note: " " }))).toBe("reason_required");
    maybe(await admin.db.rpc("return_report", { p_report: id, p_note: "Tambah langkah seterusnya" }));
    expect(must(await manager.db.from("reports").select("status, returned_note").eq("id", id).single())).toEqual({ status: "draft", returned_note: "Tambah langkah seterusnya" });
    maybe(await manager.db.rpc("submit_report", { p_report: id }));
    await expect(live(id).then((copy) => storeApproval(privileged(), id, manager.id, copy))).rejects.toMatchObject({ code: "42501" });
    await storeApproval(privileged(), id, admin.id, await live(id));
    // Approved is not yet shared.
    expect(await funderSees(id)).toEqual(HIDDEN);
    expect(await answer(manager.db.rpc("share_report", { p_report: id, p_viewer: funder.id }))).toBe("42501");
    expect(await answer(admin.db.rpc("share_report", { p_report: id, p_viewer: ws.coachA.id }))).toBe("viewer_not_found");
    maybe(await admin.db.rpc("share_report", { p_report: id, p_viewer: funder.id }));
    expect(await funderSees(id)).toEqual(SHOWN);
  });

  it("need a second person where the organisation asks for one", async () => {
    const { admin, manager } = ws;
    const rule = async (on: boolean) => must(await admin.db.from("organisations").update({ second_approver: on }).eq("id", ws.orgId).select("id"));
    const decide = async (id: string) => storeApproval(privileged(), id, admin.id, await live(id)).then(() => "allowed", (e: DataError) => e.key);
    const id = await draftReport(ws, { title: "Orang kedua" });
    await rule(true);
    try {
      maybe(await admin.db.rpc("submit_report", { p_report: id }));
      expect(await decide(id)).toBe("report_needs_second_person");
      expect((await loadReport(admin.db, ws.orgId, id))!.status).toBe("in_review");
      // Sent back and submitted by somebody else, the same administrator can approve it.
      maybe(await admin.db.rpc("return_report", { p_report: id, p_note: "Hantar semula" }));
      maybe(await manager.db.rpc("submit_report", { p_report: id }));
      expect(await decide(id)).toBe("allowed");
    } finally {
      await rule(false);
    }
    // Without the rule, one person can do both. The screen points it out.
    const own = await draftReport(ws, { title: "Orang yang sama" });
    maybe(await admin.db.rpc("submit_report", { p_report: own }));
    expect(await decide(own)).toBe("allowed");
  });

  it("stop when an administrator ends sharing or withdraws the report", async () => {
    const id = await draftReport(ws, { title: "Tamat kongsi" });
    await approve(ws, id);
    const share = async () => {
      maybe(await ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }));
      return must(await ws.admin.db.from("report_shares").select("id").eq("report_id", id).is("revoked_at", null).single()).id;
    };
    const first = await share();
    expect(await answer(ws.manager.db.rpc("stop_sharing", { p_share: first }))).toBe("42501");
    maybe(await ws.admin.db.rpc("stop_sharing", { p_share: first }));
    expect(await funderSees(id)).toEqual(HIDDEN);
    await share();
    expect(await funderSees(id)).toEqual(SHOWN);
    expect(await answer(ws.admin.db.rpc("revoke_report", { p_report: id, p_reason: "" }))).toBe("reason_required");
    maybe(await ws.admin.db.rpc("revoke_report", { p_report: id, p_reason: "Angka perlu disemak" }));
    expect(await funderSees(id)).toEqual(HIDDEN);
    expect(await answer(ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }))).toBe("report_not_approved");
  });
});

describe("an approved report", () => {
  it("does not change when a score is corrected, and new figures need a new draft", async () => {
    const id = await draftReport(ws, { title: "Tidak berubah" });
    await approve(ws, id);
    maybe(await ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }));
    const before = await publication(id);
    const asRead = canonical((await loadShared(ws.funder.db, ws.orgId, id))!.document);
    await score(ws, big[0]!.enrolmentId, "post", 10, -20, { reason: "Kertas disemak semula" });
    try {
      expect(canonical(await publication(id))).toBe(canonical(before));
      expect(canonical((await loadShared(ws.funder.db, ws.orgId, id))!.document)).toBe(asRead);
      expect((await live(id)).hash).not.toBe(before.hash);

      const next = must(await ws.manager.db.rpc("new_report_version", { p_report: id }));
      expect(await answer(ws.manager.db.rpc("new_report_version", { p_report: id }))).toBe("report_draft_exists");
      expect(must(await ws.manager.db.from("reports").select("version, status").eq("id", next).single())).toEqual({ version: 2, status: "draft" });
      expect((await live(next)).internal.figures.postMean).not.toBe((before.internal as { figures: { postMean: number } }).figures.postMean);
      expect(await funderSees(next)).toEqual(HIDDEN);
    } finally {
      await score(ws, big[0]!.enrolmentId, "post", 8, -20, { reason: "Dipulihkan untuk ujian" });
    }
  });

  it("cannot be rewritten by anyone", async () => {
    const id = await draftReport(ws, { title: "Kekal" });
    await approve(ws, id);
    for (const table of ["report_snapshots", "report_publications"]) {
      await expect(stored(`update public.${table} set content = '{}' where report_id = $1`, [id])).rejects.toThrow(/record_is_permanent/);
      await expect(stored(`delete from public.${table} where report_id = $1`, [id])).rejects.toThrow(/record_is_permanent/);
    }
    expect((await ws.manager.db.from("reports").update({ title: "Lain" }).eq("id", id).select("id")).data ?? []).toEqual([]);
  });

  it("gives a funder no result that could point to fewer than five people", async () => {
    const id = await draftReport(ws, { title: "Kumpulan kecil" });
    await approve(ws, id);
    const { external, internal } = await publication(id);
    // Two people with much larger gains sit in the second cohort.
    expect(JSON.stringify(internal)).toContain("Kumpulan Dua");
    expect(JSON.stringify(external)).not.toContain("+7.00");
    expect((external as { figures: { cohorts: unknown[] } }).figures.cohorts).toEqual([]);
    // A report about those two people alone, and one about the other six, from which the two could be worked out.
    // Both say how many took part and leave the results out.
    const none = { preMean: null, postMean: null, gainMean: null, gainMedian: null, improved: null, unchanged: null, declined: null, targets: [], outcomes: [] };
    for (const [cohortId, matched] of [
      [ws.cohortB, 2],
      [ws.cohortA, 6],
    ] as const) {
      const part = await draftReport(ws, { title: `Sebahagian ${matched}`, cohortId });
      await approve(ws, part);
      const copies = await publication(part);
      expect(copies.external).toMatchObject({ figures: { matched, ...none } });
      expect((copies.internal as { figures: { gainMean: number } }).figures.gainMean).toBe(matched === 2 ? 7 : 4);
    }
  });

  it("is held back when someone in it withdraws, until an administrator has looked", async () => {
    const id = await draftReport(ws, { title: "Ditarik balik" });
    await approve(ws, id);
    maybe(await ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }));
    const who = small[0]!.participantId;
    maybe(await permission(who, "programme_monitoring", "withdrawn"));
    try {
      expect(await funderSees(id)).toEqual(HIDDEN);
      expect((await ws.funder.db.from("report_publications").select("report_id").eq("report_id", id)).data).toEqual([]);
      expect(must(await ws.admin.db.from("reports").select("status, needs_review, review_reason").eq("id", id).single())).toEqual({
        status: "approved",
        needs_review: true,
        review_reason: "programme_monitoring_withdrawn",
      });
      expect(await answer(ws.admin.db.rpc("share_report", { p_report: id, p_viewer: ws.funder.id }))).toBe("report_needs_review");
      expect(await answer(ws.manager.db.rpc("resolve_report_review", { p_report: id, p_note: "x" }))).toBe("42501");
      expect(await answer(ws.admin.db.rpc("resolve_report_review", { p_report: id, p_note: "" }))).toBe("reason_required");
      maybe(await ws.admin.db.rpc("resolve_report_review", { p_report: id, p_note: "Angka kumpulan sahaja, peserta bersetuju" }));
      expect(await funderSees(id)).toEqual(SHOWN);
    } finally {
      maybe(await permission(who, "programme_monitoring", "granted"));
    }
  });

  it("is not stored when a permission changes while it is being approved", async () => {
    const id = await draftReport(ws, { title: "Berubah semasa lulus" });
    maybe(await ws.manager.db.rpc("submit_report", { p_report: id }));
    const copy = await live(id);
    maybe(await permission(small[1]!.participantId, "programme_monitoring", "withdrawn"));
    try {
      await expect(storeApproval(privileged(), id, ws.admin.id, copy)).rejects.toMatchObject({ key: "report_data_changed" });
      expect(must(await ws.admin.db.from("reports").select("status").eq("id", id).single()).status).toBe("in_review");
    } finally {
      maybe(await permission(small[1]!.participantId, "programme_monitoring", "granted"));
    }
  });
});

describe("exports", () => {
  const make = async (purpose: ExportPurpose) => {
    const data = (await loadProgramme(ws.manager.db, ws.orgId, ws.programmeId))!;
    const scope = exportScope(data.facts, await loadResearchPermission(ws.manager.db, ws.orgId, data), purpose, null);
    const enrolmentIds = scope.facts.enrolments.map((e) => e.enrolmentId);
    const log = () =>
      logExport(ws.manager.db, { programmeId: ws.programmeId, purpose, layout: "wide", language: "en", filters: {}, formulaVersion: "1.0.0", rows: enrolmentIds.length, fileHash: sha256(purpose), enrolmentIds });
    return { scope, enrolmentIds, log, codes: exportTable(data, scope.facts, "wide").slice(1).map((row) => row[0]) };
  };
  const flagged = async (id: string) => must(await ws.admin.db.from("export_log").select("needs_review").eq("id", id).single()).needs_review;

  it("leave out anyone who withdrew from research, and flag the earlier file", async () => {
    const [research, monitoring] = await Promise.all([make("research"), make("monitoring")]);
    const [researchLog, monitoringLog] = await Promise.all([research.log(), monitoring.log()]);
    const { export_code: code } = must(await ws.manager.db.from("enrolments").select("export_code").eq("id", big[1]!.enrolmentId).single());
    expect(research.codes).toContain(code);

    maybe(await permission(big[1]!.participantId, "research_use", "withdrawn"));
    const next = await make("research");
    expect(next.codes).not.toContain(code);
    expect([next.scope.leftResearch, next.enrolmentIds.length]).toEqual([1, research.enrolmentIds.length - 1]);
    expect((await make("monitoring")).codes).toContain(code);
    // The list prepared a moment ago is refused as well.
    await expect(research.log()).rejects.toMatchObject({ key: "export_permission_changed" });

    expect([await flagged(researchLog), await flagged(monitoringLog)]).toEqual([true, false]);
    expect(await answer(ws.manager.db.rpc("resolve_export_review", { p_export: researchLog, p_note: "Fail dipadam" }))).toBe("42501");
    maybe(await ws.admin.db.rpc("resolve_export_review", { p_export: researchLog, p_note: "Fail dipadam daripada pelayan universiti" }));
    expect(await flagged(researchLog)).toBe(false);
  });

  it("are for managers of the programme only", async () => {
    const { enrolmentIds } = await make("monitoring");
    for (const person of [ws.coachA, ws.funder]) {
      const attempt = person.db.rpc("log_export", { p_programme: ws.programmeId, p_purpose: "monitoring", p_layout: "wide", p_language: "en", p_filters: {}, p_formula_version: "1.0.0", p_row_count: 1, p_file_hash: sha256("x"), p_enrolments: enrolmentIds });
      expect(await answer(attempt)).toBe("42501");
      expect((await person.db.from("export_log").select("id")).data ?? []).toEqual([]);
    }
  });
});
