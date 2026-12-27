import type { Language } from "@/domain/options";
import type { Filters } from "@/domain/metrics";
import { buildReport, type BuiltReport } from "@/domain/report/build";
import { canonical, type ReportDocument } from "@/domain/report/document";
import type { Json } from "@/lib/database.types";
import { sha256 } from "@/lib/tokens";
import { fetchAll, maybe, must, type Db } from "./client";
import { loadProgramme, type ProgrammeData } from "./facts";

export async function listReports(db: Db, orgId: string) {
  const rows = must(
    await db
      .from("reports")
      .select(
        "id, title, version, language, status, needs_review, created_at, submitted_at, approved_at, revoked_at, programme:programmes(code, name), cohort:cohorts(code, name), report_shares(viewer_id, revoked_at)",
      )
      .eq("organisation_id", orgId)
      .order("created_at", { ascending: false }),
  );
  return rows.map(({ report_shares, ...r }) => ({
    ...r,
    lastStep: r.revoked_at ?? r.approved_at ?? r.submitted_at ?? r.created_at,
    shares: r.status === "approved" ? report_shares.filter((s) => s.revoked_at === null).length : 0,
  }));
}

/** One report with its stored copies, versions and sharing. null when this person may not see it. */
export async function loadReport(db: Db, orgId: string, id: string) {
  const report = maybe(
    await db
      .from("reports")
      .select(
        `id, programme_id, cohort_id, family_id, version, title, language, instrument_version_id, baseline_wave_id, comparison_wave_id, period_from, period_to,
         next_steps, limitations, status, submitted_by, submitted_at, returned_note, approved_at, revoked_at, revoke_reason, needs_review, resolved_at, resolution_note,
         programme:programmes(code, name, archived_at),
         approver:profiles!reports_approved_by_fkey(full_name), revoker:profiles!reports_revoked_by_fkey(full_name), resolver:profiles!reports_resolved_by_fkey(full_name),
         snapshot:report_snapshots(content, filters, formula_version, content_hash),
         publication:report_publications(content),
         shares:report_shares(id, viewer_id, shared_at, revoked_at, viewer:memberships!report_shares_organisation_id_viewer_id_fkey(profiles(full_name)))`,
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!report) return null;
  const versions = must(
    await db.from("reports").select("id, version, status, created_at, approved_at").eq("organisation_id", orgId).eq("family_id", report.family_id).order("version", { ascending: false }),
  );
  const [snapshot, publication] = [one(report.snapshot), one(report.publication)];
  return {
    ...report,
    versions,
    stored:
      snapshot && publication
        ? {
            internal: snapshot.content as unknown as ReportDocument,
            external: publication.content as unknown as ReportDocument,
            /** False when either stored copy no longer matches what was approved. */
            intact: contentHash(snapshot.content, publication.content, snapshot.filters) === snapshot.content_hash,
          }
        : null,
    shares: report.shares
      .filter((s) => s.revoked_at === null)
      .map((s) => ({ id: s.id, viewerId: s.viewer_id, name: s.viewer?.profiles?.full_name ?? "", since: s.shared_at }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type ReportRecord = NonNullable<Awaited<ReturnType<typeof loadReport>>>;

const one = <T>(value: T | T[] | null): T | null => (Array.isArray(value) ? (value[0] ?? null) : value);

const contentHash = (internal: unknown, external: unknown, filters: unknown): string => sha256(canonical({ internal, external, filters }));

export interface ReportOrganisation {
  name: string;
  isSynthetic: boolean;
  minGroupSize: number;
}

export interface LiveReport extends BuiltReport {
  filters: Json;
  hash: string;
}

type ReportChoices = Pick<ReportRecord, "title" | "version" | "next_steps" | "limitations" | "cohort_id" | "instrument_version_id" | "baseline_wave_id" | "comparison_wave_id" | "period_from" | "period_to"> & {
  language: Language;
};

const reportFilters = (report: ReportChoices): Filters => ({
  cohortId: report.cohort_id,
  instrumentVersionId: report.instrument_version_id,
  baselineWaveId: report.baseline_wave_id,
  comparisonWaveId: report.comparison_wave_id,
  period: { from: report.period_from, to: report.period_to },
});

/** Both copies from the records as they are now, with a fingerprint of exactly what the reader sees. */
function writeReport(report: ReportChoices, organisation: ReportOrganisation, data: ProgrammeData): LiveReport {
  const built = buildReport(
    { title: report.title, version: report.version, language: report.language, nextSteps: report.next_steps, limitations: report.limitations, filters: reportFilters(report) },
    { organisation, data },
  );
  const wave = (id: string) => data.waves.find((w) => w.id === id)!.code;
  const version = data.versions.find((v) => v.id === report.instrument_version_id);
  const filters: Json = {
    programme: data.programme.code,
    cohort: data.cohorts.find((c) => c.id === report.cohort_id)?.code ?? null,
    assessment: version ? `${version.instrument.code} v${version.version}` : null,
    baseline: wave(report.baseline_wave_id),
    comparison: wave(report.comparison_wave_id),
    period_from: report.period_from,
    period_to: report.period_to,
    smallest_group: organisation.minGroupSize,
  };
  return { ...built, filters, hash: contentHash(built.internal, built.external, filters) };
}

export async function liveReport(db: Db, orgId: string, organisation: ReportOrganisation, report: ReportChoices & { programme_id: string }): Promise<LiveReport> {
  return writeReport(report, organisation, await loadProgramme(db, orgId, report.programme_id));
}

/** Stores both copies as approved. Only the server's own key may do this, after it has checked who is asking. The database checks the approver again. */
export async function storeApproval(privileged: Db, reportId: string, approverId: string, live: LiveReport): Promise<void> {
  maybe(
    await privileged.rpc("approve_report", {
      p_report: reportId,
      p_actor: approverId,
      p_content: live.internal as unknown as Json,
      p_external: live.external as unknown as Json,
      p_filters: live.filters,
      p_formula_version: live.internal.formulaVersion,
      p_content_hash: live.hash,
      p_members: live.members,
    }),
  );
}

/**
 * Other approved reports with almost the same people. Two such reports side by
 * side reveal the few people who are in only one of them.
 */
export async function findCloseReports(db: Db, orgId: string, report: ReportRecord, matched: string[], min: number) {
  const same = db
    .from("reports")
    .select("id, title, version")
    .eq("organisation_id", orgId)
    .eq("programme_id", report.programme_id)
    .eq("status", "approved")
    .eq("baseline_wave_id", report.baseline_wave_id)
    .eq("comparison_wave_id", report.comparison_wave_id)
    .neq("id", report.id);
  const others = must(await (report.instrument_version_id ? same.eq("instrument_version_id", report.instrument_version_id) : same.is("instrument_version_id", null)));
  const mine = new Set(matched);
  const close = await Promise.all(
    others.map(async (other) => {
      const theirs = await matchedMembers(db, orgId, other.id);
      const shared = theirs.filter((id) => mine.has(id)).length;
      return { ...other, n: theirs.length + mine.size - 2 * shared };
    }),
  );
  return close.filter((other) => other.n > 0 && other.n < min);
}

async function matchedMembers(db: Db, orgId: string, reportId: string): Promise<string[]> {
  const rows = await fetchAll((from, to) =>
    db.from("report_members").select("enrolment_id").eq("organisation_id", orgId).eq("report_id", reportId).eq("is_matched", true).order("enrolment_id").range(from, to),
  );
  return rows.map((r) => r.enrolment_id);
}

/** Funder copies this viewer may open. The database leaves out drafts, withdrawn reports and reports waiting for a review. */
export async function listShared(db: Db, orgId: string) {
  const rows = must(
    await db
      .from("report_publications")
      .select("report_id, approved_at, language, title:content->>title, programme:content->>programme, organisation:content->>organisation, version:content->version")
      .eq("organisation_id", orgId)
      .order("approved_at", { ascending: false }),
  );
  return rows.map((r) => ({ id: r.report_id, title: String(r.title), programme: String(r.programme), version: Number(r.version), approvedAt: r.approved_at, language: r.language }));
}

export async function loadShared(db: Db, orgId: string, reportId: string) {
  const row = maybe(await db.from("report_publications").select("content, approved_at").eq("organisation_id", orgId).eq("report_id", reportId).maybeSingle());
  return row && { document: row.content as unknown as ReportDocument, approvedAt: row.approved_at };
}
