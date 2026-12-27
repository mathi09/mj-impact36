"use server";

import { z } from "zod";
import { changed, maybe, must, type Db } from "@/data/client";
import { liveReport, loadReport, storeApproval } from "@/data/reports";
import { LANGUAGES } from "@/domain/options";
import { oneOf, optionalIsoDate, optionalText, optionalUuid, text, uuid } from "@/domain/validation";
import type { MessageKey } from "@/i18n";
import { ADMINS, MANAGERS, memberAction, UserError } from "../action";
import { reportOrganisation } from "../reports";
import { privilegedClient } from "../supabase";

const details = z.object({
  title: text(200).refine((v) => v.length >= 3, "errors.tooShort" satisfies MessageKey),
  language: oneOf(LANGUAGES),
  cohort_id: optionalUuid,
  comparison_wave_id: uuid,
  instrument_version_id: optionalUuid,
  period_from: optionalIsoDate,
  period_to: optionalIsoDate,
  next_steps: optionalText(3000),
  limitations: optionalText(3000),
});
const periodInOrder: [(v: { period_from: string | null; period_to: string | null }) => boolean, { path: string[]; message: MessageKey }] = [
  (v) => !v.period_from || !v.period_to || v.period_to >= v.period_from,
  { path: ["period_to"], message: "errors.endBeforeStart" },
];

export const createReport = memberAction("reports.create", MANAGERS, details.extend({ programme_id: uuid }).refine(...periodInOrder), async (input, { db, orgId }) => {
  const baseline = must(await db.from("programme_waves").select("id").eq("organisation_id", orgId).eq("programme_id", input.programme_id).eq("kind", "baseline").single());
  const report = must(
    await db
      .from("reports")
      .insert({ ...input, organisation_id: orgId, baseline_wave_id: baseline.id })
      .select("id")
      .single(),
  );
  return { message: "reports.created", redirectTo: `/reports/${report.id}` };
});

export const updateReport = memberAction("reports.update", MANAGERS, details.extend({ id: uuid }).refine(...periodInOrder), async ({ id, ...input }, { db, orgId }) => {
  changed(await db.from("reports").update(input).eq("organisation_id", orgId).eq("id", id).select("id"));
  return { message: "reports.updatedDone", redirectTo: `/reports/${id}` };
});

const only = z.object({ id: uuid });
const withNote = z.object({ id: uuid, note: text(1000) });
/** The functions in the database check the role again, but the report must also belong to the active organisation. */
const inOrganisation = async (db: Db, orgId: string, id: string) => {
  if (!maybe(await db.from("reports").select("id").eq("organisation_id", orgId).eq("id", id).maybeSingle())) throw new UserError("errors.missingRecord");
};

export const submitReport = memberAction("reports.submit", MANAGERS, only, async ({ id }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  maybe(await db.rpc("submit_report", { p_report: id }));
  return { message: "reports.submitted" };
});

export const returnReport = memberAction("reports.return", ADMINS, withNote, async ({ id, note }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  maybe(await db.rpc("return_report", { p_report: id, p_note: note }));
  return { message: "reports.returnedDone" };
});

export const approveReport = memberAction("reports.approve", ADMINS, z.object({ id: uuid, hash: z.string().regex(/^[0-9a-f]{64}$/) }), async ({ id, hash }, { db, orgId, userId, active }) => {
  const report = await loadReport(db, orgId, id);
  if (!report) throw new UserError("errors.missingRecord");
  if (report.status !== "in_review") throw new UserError("errors.db.report_wrong_step");
  const live = await liveReport(db, orgId, reportOrganisation(active), report);
  // Someone may have saved a record while the approver was reading. Show the new figures and ask again.
  if (live.hash !== hash) return { redirectTo: `/reports/${id}?changed=1` };
  await storeApproval(privilegedClient(), id, userId, live);
  return { message: "reports.approvedDone" };
});

export const revokeReport = memberAction("reports.revoke", ADMINS, withNote, async ({ id, note }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  maybe(await db.rpc("revoke_report", { p_report: id, p_reason: note }));
  return { message: "reports.revokedDone" };
});

export const resolveReview = memberAction("reports.resolve", ADMINS, withNote, async ({ id, note }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  maybe(await db.rpc("resolve_report_review", { p_report: id, p_note: note }));
  return { message: "reports.resolvedDone" };
});

export const newReportVersion = memberAction("reports.version", MANAGERS, only, async ({ id }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  const next = must(await db.rpc("new_report_version", { p_report: id }));
  return { message: "reports.versionCreated", redirectTo: `/reports/${next}` };
});

export const shareReport = memberAction("reports.share", ADMINS, z.object({ id: uuid, viewer_id: uuid }), async ({ id, viewer_id }, { db, orgId }) => {
  await inOrganisation(db, orgId, id);
  maybe(await db.rpc("share_report", { p_report: id, p_viewer: viewer_id }));
  return { message: "reports.sharedDone" };
});

export const stopSharing = memberAction("reports.unshare", ADMINS, only, async ({ id }, { db, orgId }) => {
  if (!maybe(await db.from("report_shares").select("id").eq("organisation_id", orgId).eq("id", id).maybeSingle())) throw new UserError("errors.missingRecord");
  maybe(await db.rpc("stop_sharing", { p_share: id }));
  return { message: "reports.stopped" };
});
