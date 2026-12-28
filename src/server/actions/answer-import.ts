"use server";

import { z } from "zod";
import { maybe, must } from "@/data/client";
import { loadIndicators, loadUsableVersions } from "@/data/measurement";
import { loadNames } from "@/data/participants";
import {
  answerFields,
  readAnswers,
  type AnswerCheck,
  type AnswerDifference,
  type AnswerField,
  type AnswerOnRecord,
  type AnswersSaved,
  type RowAnswers,
  type RowProblem,
} from "@/domain/answer-import";
import { malaysianDate } from "@/domain/dates";
import { checked, optionalIsoDate, optionalOneOf, optionalText, optionalUuid, uuid } from "@/domain/validation";
import { MANAGERS, memberAction, UserError } from "../action";
import { csvUpload, readColumns, readUpload } from "../csv-upload";

/** What the database function import_answers returns before anything is saved. */
interface Judgement {
  saved: false;
  check: string;
  changed: boolean;
  new_scores: number;
  new_values: number;
  same: number;
  differences: { row: number; indicator_id: string | null; is_draft: boolean; before: AnswerOnRecord }[];
  rows: { row: number; enrolment_id: string | null; problem: "unknown" | "closed" | "repeated" | null; first_row: number | null; permitted: boolean; other_version: boolean }[];
}
type Answer = Judgement | { saved: true; scores: number; values: number; replaced: number };

const PROBLEMS = { unknown: "answerImport.unknownCode", closed: "answerImport.closedRow", repeated: "answerImport.repeatedRow" } as const;

/** Checks a file with answers, or saves it when the check value of an earlier look comes along. */
export const importAnswers = memberAction(
  "answers.import",
  MANAGERS,
  z.object({
    programme_id: uuid,
    wave_id: uuid,
    version_id: optionalUuid,
    ...csvUpload,
    /** A column number, or "same" when one entry below holds for every row. */
    columns: z.record(z.string().max(60), z.string().regex(/^(same|\d{0,3})$/)).default({}),
    shared: z.object({ date: optionalIsoDate, month: optionalIsoDate, source: optionalOneOf(["self_reported", "documented"]) }).prefault({ date: null, month: null, source: null }),
    check: z.string().regex(/^[0-9a-f]{32}$/).optional(),
    replace: checked,
    reason: optionalText(500),
  }),
  async (input, { db, orgId }, i18n): Promise<{ message?: "answerImport.saved" | "answerImport.savedNone"; values?: { what: string }; data: AnswerCheck | AnswersSaved }> => {
    const { table, name, hash } = await readUpload(input.file, input.matched);
    const programme = maybe(await db.from("programmes").select("instrument_id").eq("organisation_id", orgId).eq("id", input.programme_id).maybeSingle());
    if (!programme) throw new UserError("errors.db.not_allowed");
    const [versions, indicators] = await Promise.all([loadUsableVersions(db, orgId, programme.instrument_id), loadIndicators(db, orgId)]);
    const rules = { version: versions.find((v) => v.id === input.version_id) ?? null, measures: indicators.filter((i) => i.is_active) };
    const today = malaysianDate();

    const columns = readColumns<AnswerField>(table, answerFields(rules), input.columns, "columns");
    const measures = rules.measures.filter((m) => columns[`measure_${m.id}`] !== undefined);
    const hasScores = Object.keys(columns).some((field) => field === "score" || field.startsWith("question_"));
    if (columns.code === undefined) throw new UserError("answerImport.needCode", "columns.code");
    if (!hasScores && measures.length === 0) throw new UserError("answerImport.needAnswers");
    const same = (field: "date" | "month" | "source") => input.columns[field] === "same";
    const shared = {
      date: same("date") ? (input.shared.date ?? undefined) : undefined,
      month: same("month") ? (input.shared.month ?? undefined) : undefined,
      source: same("source") ? (input.shared.source ?? undefined) : undefined,
    };
    if (same("date") && !shared.date) throw new UserError("errors.required", "shared.date");
    if (shared.date && shared.date > today) throw new UserError("errors.db.date_in_future", "shared.date");
    if (same("month") && !shared.month && measures.some((m) => m.needs_month)) throw new UserError("errors.db.outcome_needs_month", "shared.month");
    if (input.check && input.replace && !input.reason) throw new UserError("errors.db.reason_required", "reason");

    const rows: (RowAnswers & { row: number })[] = table.rows.map(({ number, cells }) => ({ row: number, ...readAnswers(cells, columns, shared, rules, today) }));
    const filled = rows.filter((r) => r.assessment || r.values.length > 0);
    const answer =
      filled.length === 0
        ? null
        : (must(
            await db.rpc("import_answers", {
              p_programme: input.programme_id,
              p_wave: input.wave_id,
              p_rows: JSON.parse(JSON.stringify(filled.map(({ row, code, assessment, values }) => ({ row, code, assessment, values })))),
              p_file_name: name,
              p_file_hash: hash,
              p_version: filled.some((r) => r.assessment) ? rules.version?.id : undefined,
              p_check: input.check,
              p_reason: input.replace ? (input.reason ?? undefined) : undefined,
            }),
          ) as unknown as Answer);

    if (answer?.saved) {
      const { scores, values, replaced } = answer;
      const what = i18n.list([
        ...(scores > 0 ? [i18n.n("answerImport.scores", scores)] : []),
        ...(values > 0 ? [i18n.n("answerImport.values", values)] : []),
      ]);
      return { message: what ? "answerImport.saved" : "answerImport.savedNone", values: { what }, data: { kind: "saved", wave: input.wave_id, scores, values, replaced } };
    }

    const byRow = new Map(filled.map((r) => [r.row, r]));
    const judged = new Map(answer?.rows.map((r) => [r.row, r]));
    const usable = filled.filter((r) => !judged.get(r.row)?.problem);
    const names = judged.size > 0 ? await loadNames(db, orgId, input.programme_id) : new Map<string, string>();
    const person = (row: number) => {
      const code = byRow.get(row)!.code;
      const full = names.get(judged.get(row)?.enrolment_id ?? "");
      return full ? `${full} (${code})` : code;
    };
    const people = (wanted: (row: Judgement["rows"][number]) => boolean) => [...new Set(usable.filter((r) => wanted(judged.get(r.row)!)).map((r) => person(r.row)))];
    const problems = (r: RowAnswers & { row: number }): RowProblem[] => {
      const found = judged.get(r.row);
      if (!found?.problem) return r.problems;
      return [{ field: "code", key: PROBLEMS[found.problem], given: r.code, values: { row: found.first_row ?? 0 } }];
    };
    const dates = usable.map((r) => (r.assessment?.assessed_on ?? r.values[0]?.asked_on)!).sort();
    return {
      data: {
        kind: "check",
        wave: input.wave_id,
        check: answer?.check ?? null,
        changed: answer?.changed ?? false,
        newScores: answer?.new_scores ?? 0,
        newValues: answer?.new_values ?? 0,
        same: answer?.same ?? 0,
        emptyRows: rows.filter((r) => !byRow.has(r.row) && r.problems.length === 0).length,
        dates: dates.length > 0 ? { from: dates[0]!, to: dates.at(-1)! } : null,
        errors: rows.map((r) => ({ row: r.row, code: r.code, problems: problems(r) })).filter((r) => r.problems.length > 0),
        differences: (answer?.differences ?? []).map((d): AnswerDifference => {
          const { assessment, values } = byRow.get(d.row)!;
          return {
            row: d.row,
            person: person(d.row),
            field: d.indicator_id ? `measure_${d.indicator_id}` : "score",
            isDraft: d.is_draft,
            before: d.before,
            given: (d.indicator_id ? values.find((v) => v.indicator_id === d.indicator_id) : assessment) as AnswerOnRecord,
          };
        }),
        noPermission: people((r) => !r.permitted),
        otherVersion: people((r) => r.other_version),
      },
    };
  },
);
