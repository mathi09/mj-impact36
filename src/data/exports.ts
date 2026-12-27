import type { ExportLayout, ExportPurpose } from "@/domain/export";
import type { Language } from "@/domain/options";
import type { Json } from "@/lib/database.types";
import { fetchAll, must, type Db } from "./client";
import type { ProgrammeData } from "./facts";

/** Enrolments of people who currently allow research use. Read again for every export. */
export async function loadResearchPermission(db: Db, orgId: string, data: Pick<ProgrammeData, "people">): Promise<Set<string>> {
  const granted = await fetchAll((from, to) =>
    db
      .from("current_consents")
      .select("participant_id")
      .eq("organisation_id", orgId)
      .eq("purpose", "research_use")
      .eq("status", "granted")
      .order("participant_id")
      .range(from, to),
  );
  const people = new Set(granted.map((c) => c.participant_id));
  return new Set([...data.people].filter(([, p]) => people.has(p.participantId)).map(([enrolmentId]) => enrolmentId));
}

export interface ExportEntry {
  programmeId: string;
  purpose: ExportPurpose;
  layout: ExportLayout;
  language: Language;
  filters: Json;
  formulaVersion: string;
  rows: number;
  fileHash: string;
  enrolmentIds: string[];
}

/** Writes the export into the log. The database checks every person's permission once more and refuses if one has changed. */
export async function logExport(db: Db, entry: ExportEntry): Promise<string> {
  return must(
    await db.rpc("log_export", {
      p_programme: entry.programmeId,
      p_purpose: entry.purpose,
      p_layout: entry.layout,
      p_language: entry.language,
      p_filters: entry.filters,
      p_formula_version: entry.formulaVersion,
      p_row_count: entry.rows,
      p_file_hash: entry.fileHash,
      p_enrolments: entry.enrolmentIds,
    }),
  );
}

export async function listExports(db: Db, orgId: string, programmeId?: string) {
  let query = db
    .from("export_log")
    .select(
      "id, purpose, layout, participant_count, row_count, exported_at, needs_review, resolved_at, resolution_note, exporter:profiles!export_log_exported_by_fkey(full_name), resolver:profiles!export_log_resolved_by_fkey(full_name), programme:programmes(id, code, name)",
    )
    .eq("organisation_id", orgId)
    .order("needs_review", { ascending: false })
    .order("exported_at", { ascending: false })
    .limit(100);
  if (programmeId) query = query.eq("programme_id", programmeId);
  return must(await query);
}
export type ExportRecord = Awaited<ReturnType<typeof listExports>>[number];
