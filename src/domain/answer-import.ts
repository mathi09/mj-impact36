/**
 * Reads scores and business values from a CSV file, the answers of one person
 * in each row. The rules are those of the forms: an empty cell was not asked,
 * a refusal and a missing answer are written as words, and zero is a value.
 */
import type { MessageKey, Values } from "@/i18n";
import { readValue, type MeasureRules, type OutcomeEntry } from "./answers";
import { parseMalaysianDate, parseMonth } from "./dates";
import { plain } from "./import";
import type { ValueState } from "./metrics";
import type { IsoDate } from "./metrics/types";
import { parseNumber } from "./validation";

export interface QuestionRules {
  id: string;
  position: number;
  value_min: number;
  value_max: number;
  is_required: boolean;
}
export interface ScoreRules {
  scoring: "direct" | "sum_of_items";
  score_min: number;
  score_max: number;
  instrument_items: QuestionRules[];
}
export type ListedMeasure = Omit<MeasureRules, "options"> & { options: { code: string; en: string; ms: string }[] };
export interface AnswerRules {
  /** null when the programme has no assessment. */
  version: ScoreRules | null;
  measures: ListedMeasure[];
}

/** What a column can hold. Month, source and note belong to the business values of the row. */
export type AnswerField = "code" | "date" | "month" | "source" | "note" | "score" | `question_${string}` | `measure_${string}`;
export type AnswerColumns = Partial<Record<AnswerField, number>>;
export type ValueSource = "self_reported" | "documented";
/** Details that are the same for every row of the file. */
export interface SharedDetails {
  date?: IsoDate | undefined;
  month?: IsoDate | undefined;
  source?: ValueSource | undefined;
}

export interface AssessmentEntry {
  state: "recorded" | "missing" | "declined";
  assessed_on: IsoDate;
  /** For a quiz, the total of the required questions. The database counts it again. */
  score: number | null;
  items: { item_id: string; state: "recorded" | "missing" | "declined"; value: number | null }[];
}
export interface RowProblem {
  field: AnswerField;
  key: MessageKey;
  /** What the cell holds, to find the mistake. */
  given: string;
  values?: Values;
}
export interface RowAnswers {
  code: string;
  assessment: AssessmentEntry | null;
  values: OutcomeEntry[];
  problems: RowProblem[];
}

/** One answer as it is on record. A score has an assessment date, a business value has the rest. */
export interface AnswerOnRecord {
  state: ValueState;
  score?: number | null;
  assessed_on?: IsoDate;
  value?: number | null;
  codes?: string[] | null;
  unit?: string;
  reference_month?: IsoDate | null;
  source?: ValueSource | null;
  evidence_note?: string | null;
  asked_on?: IsoDate | null;
}
export interface AnswerDifference {
  row: number;
  person: string;
  field: AnswerField;
  isDraft: boolean;
  before: AnswerOnRecord;
  given: AnswerOnRecord;
}

/** What a file would do, before anything is saved. */
export interface AnswerCheck {
  kind: "check";
  /** The measurement point that was looked at. The form may show another one when the answer arrives. */
  wave: string;
  /** Comes back with the same file to save it. null when no row can be saved. */
  check: string | null;
  /** The record changed between the check and the attempt to save. */
  changed: boolean;
  newScores: number;
  newValues: number;
  same: number;
  emptyRows: number;
  dates: { from: IsoDate; to: IsoDate } | null;
  errors: { row: number; code: string; problems: RowProblem[] }[];
  differences: AnswerDifference[];
  noPermission: string[];
  otherVersion: string[];
}
export interface AnswersSaved {
  kind: "saved";
  wave: string;
  scores: number;
  values: number;
  replaced: number;
}

export const answerFields = ({ version, measures }: AnswerRules): AnswerField[] => [
  "code",
  "date",
  ...(version ? (version.scoring === "direct" ? (["score"] as const) : version.instrument_items.map((q) => `question_${q.id}` as const)) : []),
  ...measures.map((m) => `measure_${m.id}` as const),
  ...(measures.some((m) => m.needs_month) ? (["month"] as const) : []),
  ...(measures.length > 0 ? (["source", "note"] as const) : []),
];

/**
 * "Tiada" and "none" are left out on purpose: they could mean no answer, no
 * challenge or no sales. Whoever filled in the file has to say which.
 */
const DECLINED = new Set(["declined", "declined to answer", "refused", "enggan", "enggan menjawab"]);
const MISSING = new Set(["missing", "no answer", "not known", "could not be assessed", "tiada jawapan", "tidak diketahui", "tidak dapat dinilai"]);
const stateWord = (text: string): "declined" | "missing" | null => {
  const word = plain(text);
  return DECLINED.has(word) ? "declined" : MISSING.has(word) ? "missing" : null;
};

const SOURCES: Record<ValueSource, string[]> = {
  self_reported: ["self reported", "self report", "self", "dilaporkan sendiri", "lapor sendiri", "sendiri"],
  documented: ["documented", "document", "documents", "seen in documents", "dokumen", "didokumenkan", "dilihat dalam dokumen"],
};
const sourceOf = (text: string) => (Object.keys(SOURCES) as ValueSource[]).find((s) => SOURCES[s].includes(plain(text)));

/** Splits a cell into choices. A comma can separate two choices or be part of one, so the longest match wins. */
export function readChoices(text: string, options: ListedMeasure["options"]): { codes: string[]; unknown: string | null } {
  const find = (name: string) => options.find((o) => [o.code, o.en, o.ms].some((x) => plain(x) === plain(name)))?.code;
  const codes: string[] = [];
  for (const part of text.split(/[|;\n]/).filter((p) => p.trim())) {
    const pieces = part.split(",");
    for (let start = 0; start < pieces.length; ) {
      let end = pieces.length;
      while (end > start && !find(pieces.slice(start, end).join(","))) end--;
      if (end === start) {
        const unknown = pieces[start]!.trim();
        if (unknown) return { codes, unknown };
        end = start + 1;
      } else codes.push(find(pieces.slice(start, end).join(","))!);
      start = end;
    }
  }
  return { codes: [...new Set(codes)], unknown: null };
}

export function readAnswers(cells: string[], columns: AnswerColumns, shared: SharedDetails, rules: AnswerRules, today: IsoDate): RowAnswers {
  const cell = (field: AnswerField) => (columns[field] === undefined ? "" : (cells[columns[field]] ?? "").trim());
  // One message for each column is enough. The first one says what to correct first.
  const problems = new Map<AnswerField, RowProblem>();
  const wrong = (field: AnswerField, key: MessageKey) => {
    if (!problems.has(field)) problems.set(field, { field, key, given: cell(field).slice(0, 60) });
  };
  const inRange = (value: number, min: number | null, max: number | null) => (min === null || value >= min) && (max === null || value <= max);

  const code = cell("code").toUpperCase();
  const date = shared.date ?? parseMalaysianDate(cell("date"));
  const month = shared.month ?? parseMonth(cell("month"));
  const source = shared.source ?? sourceOf(cell("source"));
  const note = cell("note").replace(/\s+/g, " ") || null;

  let assessment: Omit<AssessmentEntry, "assessed_on"> | null = null;
  const { version } = rules;
  if (version?.scoring === "direct" && cell("score")) {
    const text = cell("score");
    const state = stateWord(text);
    const score = state ? null : parseNumber(text);
    if (!state && score === null) wrong("score", "answerImport.notNumber");
    else if (score !== null && !inRange(score, version.score_min, version.score_max)) wrong("score", "errors.outOfRange");
    assessment = { state: state ?? "recorded", score, items: [] };
  }
  if (version?.scoring === "sum_of_items") {
    const answers = version.instrument_items.map((question) => {
      const text = cell(`question_${question.id}`);
      return { question, text, state: stateWord(text) };
    });
    const filled = answers.filter((a) => a.text);
    const [first] = filled;
    if (first?.state && filled.every((a) => a.state === first.state)) {
      // The same word in every cell: the whole assessment was declined or not possible.
      assessment = { state: first.state, score: null, items: [] };
    } else if (first) {
      const items = answers.map(({ question, text, state }): AssessmentEntry["items"][number] => {
        const field = `question_${question.id}` as const;
        const value = text && !state ? parseNumber(text) : null;
        if (value !== null) {
          if (!inRange(value, question.value_min, question.value_max)) wrong(field, "errors.outOfRange");
          return { item_id: question.id, state: "recorded", value };
        }
        if (text && !state) wrong(field, "answerImport.notNumber");
        else if (question.is_required) wrong(field, "answerImport.questionRequired");
        return { item_id: question.id, state: state ?? "missing", value: null };
      });
      const required = new Set(version.instrument_items.filter((q) => q.is_required).map((q) => q.id));
      assessment = { state: "recorded", score: items.reduce((sum, i) => sum + (required.has(i.item_id) ? (i.value ?? 0) : 0), 0), items };
    }
  }

  const values: OutcomeEntry[] = [];
  let answered = assessment !== null;
  for (const measure of rules.measures) {
    const field = `measure_${measure.id}` as const;
    const text = cell(field);
    if (!text) continue;
    answered = true;
    const state = stateWord(text);
    let codes: string[] = [];
    if (!state) {
      if (!source) wrong("source", cell("source") ? "answerImport.notSource" : "answerImport.needsSource");
      if (measure.needs_month && !month) wrong("month", cell("month") ? "answerImport.notMonth" : "answerImport.needsMonth");
      if (measure.value_type === "codes") {
        const choices = readChoices(text, measure.options);
        if (choices.unknown !== null || choices.codes.length === 0) {
          wrong(field, "answerImport.unknownChoice");
          continue;
        }
        codes = choices.codes;
      } else if (parseNumber(text) === null) {
        wrong(field, "answerImport.notNumber");
        continue;
      }
    }
    if (note && note.length > 500) wrong("note", "errors.tooLong");
    const read = readValue(measure, { state: state ?? "recorded", value: state ? "" : text, codes, month: month ?? "", source, note, askedOn: date }, { today });
    if (read.ok) values.push(read.entry);
    else wrong(read.part === "value" || read.part === "codes" ? field : read.part === "asked_on" ? "date" : read.part, read.part === "asked_on" && cell("date") && !date ? "errors.invalidDate" : read.key);
  }

  if (!answered) return { code, assessment: null, values: [], problems: [] };
  if (!code) wrong("code", "errors.required");
  if (!date) wrong("date", cell("date") ? "errors.invalidDate" : "answerImport.needsDate");
  else if (date > today) wrong("date", "errors.db.date_in_future");
  if (problems.size > 0 || !date) return { code, assessment: null, values: [], problems: [...problems.values()] };
  return { code, assessment: assessment && { ...assessment, assessed_on: date }, values, problems: [] };
}

/** Finds the column for each field by its heading. A column is used once. */
export function guessColumns(header: string[], fields: { name: AnswerField; headings: string[] }[]): AnswerColumns {
  const names = header.map(plain);
  const used = new Set<number>();
  const columns: AnswerColumns = {};
  for (const { name, headings } of fields) {
    const wanted = new Set(headings.map(plain));
    const index = names.findIndex((text, i) => text !== "" && wanted.has(text) && !used.has(i));
    if (index < 0) continue;
    used.add(index);
    columns[name] = index;
  }
  return columns;
}
