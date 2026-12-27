import type { ImportPerson, RowProblem } from "@/domain/import";
import { fetchAll, maybe, must, type Db } from "./client";

export type DuplicateKind = "already_imported" | "already_enrolled" | "same_person" | "same_phone" | "same_name" | "repeated_in_file" | "similar_in_file";
export type Decision = "create" | "link" | "skip";

export async function listImports(db: Db, orgId: string, programmeId: string) {
  return must(
    await db
      .from("import_batches")
      .select("id, file_name, status, created_count, linked_count, skipped_count, error_count, created_at, cohort:cohorts(code), author:profiles(full_name)")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .order("created_at", { ascending: false })
      .limit(20),
  );
}

export async function loadImport(db: Db, orgId: string, id: string) {
  const batch = maybe(
    await db
      .from("import_batches")
      .select("id, file_name, status, created_count, linked_count, skipped_count, error_count, programme_id, cohort_id, committed_at, cohort:cohorts(code, name)")
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!batch) return null;
  const [rows, matches] = await Promise.all([
    fetchAll((from, to) =>
      db
        .from("import_rows")
        .select(
          "id, row_number, data, errors, duplicate_kind, matched_row, decision, outcome, enrolment:enrolments!import_rows_organisation_id_result_enrolment_id_fkey(participant_id, participants(code))",
        )
        .eq("organisation_id", orgId)
        .eq("batch_id", id)
        .order("row_number")
        .range(from, to),
    ),
    batch.status === "preview" ? fetchAll((from, to) => db.rpc("import_matches", { p_batch: id }).range(from, to)) : [],
  ]);
  const byRow = new Map(matches.map((m) => [m.row_id, m]));
  return {
    ...batch,
    rows: rows.map((r) => ({
      id: r.id,
      number: r.row_number,
      person: r.data as unknown as ImportPerson | null,
      errors: r.errors as RowProblem[],
      duplicate: r.duplicate_kind as DuplicateKind | null,
      /** Earlier row of the file that this one repeats or resembles. */
      earlier: r.matched_row,
      decision: r.decision as Decision | null,
      outcome: r.outcome as "created" | "linked" | "skipped" | "error" | null,
      match: byRow.get(r.id) ?? null,
      result: r.enrolment ? { participantId: r.enrolment.participant_id, code: r.enrolment.participants?.code ?? "" } : null,
    })),
  };
}

export type ImportRecord = NonNullable<Awaited<ReturnType<typeof loadImport>>>;

/** Files with scores and business values, newest first. */
export async function listAnswerImports(db: Db, orgId: string, programmeId: string) {
  return must(
    await db
      .from("answer_imports")
      .select("id, file_name, wave_id, score_count, value_count, replaced_count, created_at, author:profiles(full_name)")
      .eq("organisation_id", orgId)
      .eq("programme_id", programmeId)
      .order("created_at", { ascending: false })
      .limit(20),
  );
}
