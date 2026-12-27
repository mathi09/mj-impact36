import "server-only";
import { BUSINESS_SECTORS, BUSINESS_STAGES } from "@/domain/options";
import { IMPORT_FIELDS, type ImportField } from "@/domain/import";
import { MESSAGES } from "@/i18n";

const both = (key: string): string[] => [MESSAGES.en[key]!, MESSAGES.ms[key]!];
const table = <K extends string>(keys: readonly K[], group: string) => Object.fromEntries(keys.map((k) => [k, both(`${group}.${k}`)])) as Record<K, string[]>;

/** A file may use the words of either language, whichever one the screen is in. */
export const FIELD_LABELS: Record<ImportField, string[]> = table(IMPORT_FIELDS, "import.fields");
export const SECTOR_LABELS = table(BUSINESS_SECTORS, "options.sector");
export const STAGE_LABELS = table(BUSINESS_STAGES, "options.stage");

/** Headings that name a column of a file with answers, in both languages, with the variable codes of the data file. */
export function answerHeadings(versions: { instrument_items: { id: string; position: number; text_en: string; text_ms: string }[] }[], measures: { id: string; code: string; label_en: string; label_ms: string }[]): Record<string, string[]> {
  const field = (name: string) => both(`answerImport.fields.${name}`);
  return {
    code: [...field("code"), "code", "kod", "participant"],
    date: [...field("date"), ...both("assessments.assessedOn"), ...both("outcomes.askedOn"), ...both("common.date")],
    score: [...field("score"), "total", "jumlah", "marks", "markah"],
    month: [...field("month"), ...both("outcomes.month"), "month", "bulan"],
    source: [...field("source"), ...both("outcomes.source"), "source", "sumber"],
    note: [...field("note"), "note", "nota", "evidence", "bukti"],
    ...Object.fromEntries(
      versions.flatMap((v) =>
        v.instrument_items.map((q) => [
          `question_${q.id}`,
          [...both("instruments.questionN").map((text) => text.replace("{n}", String(q.position))), `q${q.position}`, `s${q.position}`, q.text_en, q.text_ms],
        ]),
      ),
    ),
    ...Object.fromEntries(measures.map((m) => [`measure_${m.id}`, [m.label_en, m.label_ms, m.code]])),
  };
}
