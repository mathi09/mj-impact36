/**
 * Reads one business value as a person wrote it, in a form or in a file.
 * The database applies the same rules again. Here they come with the name of
 * the part that has to be corrected.
 */
import type { MessageKey } from "@/i18n";
import type { ValueState } from "./metrics";
import type { INDICATOR_TYPES } from "./options";
import { parseNumber } from "./validation";

export interface MeasureRules {
  id: string;
  value_type: (typeof INDICATOR_TYPES)[number];
  value_min: number | null;
  value_max: number | null;
  needs_month: boolean;
  options: { code: string }[];
}

export interface WrittenValue {
  state: ValueState;
  value: string;
  codes: string[];
  /** First day of the month, or nothing. */
  month: string;
  source?: "self_reported" | "documented" | undefined;
  note: string | null;
  askedOn: string | null;
}

/** One entry as the database function save_outcomes takes it. */
export interface OutcomeEntry {
  indicator_id: string;
  state: ValueState;
  value: number | null;
  codes: string[] | null;
  reference_month: string | null;
  source: string | null;
  evidence_note: string | null;
  asked_on: string | null;
}

export type ValuePart = "value" | "codes" | "month" | "source" | "asked_on";
export type ValueResult = { ok: true; entry: OutcomeEntry } | { ok: false; key: MessageKey; part: ValuePart };

export const isBlank = (measure: MeasureRules, written: WrittenValue): boolean =>
  written.state === "recorded" && (measure.value_type === "codes" ? written.codes.length === 0 : written.value.trim() === "");

/** `undated` allows an empty date, for a value that was saved before the date was kept. */
export function readValue(measure: MeasureRules, written: WrittenValue, { today, undated = false }: { today: string; undated?: boolean }): ValueResult {
  const wrong = (key: MessageKey, part: ValuePart): ValueResult => ({ ok: false, key, part });
  const { askedOn } = written;
  const entry: OutcomeEntry = {
    indicator_id: measure.id,
    state: written.state,
    value: null,
    codes: null,
    reference_month: null,
    source: null,
    evidence_note: written.note,
    asked_on: askedOn,
  };
  if (written.state === "recorded") {
    const isList = measure.value_type === "codes";
    if (isBlank(measure, written)) return wrong("errors.required", isList ? "codes" : "value");
    if (isList) {
      if (written.codes.some((code) => !measure.options.some((o) => o.code === code))) return wrong("errors.db.outcome_unknown_option", "codes");
      if (written.codes.includes("none") && written.codes.length > 1) return wrong("outcomes.noneWithOthers", "codes");
      entry.codes = [...new Set(written.codes)];
    } else {
      const value = parseNumber(written.value);
      if (value === null) return wrong("errors.numberExpected", "value");
      if ((measure.value_min !== null && value < measure.value_min) || (measure.value_max !== null && value > measure.value_max)) return wrong("errors.outOfRange", "value");
      if (measure.value_type === "count" && !Number.isInteger(value)) return wrong("errors.db.outcome_must_be_whole", "value");
      entry.value = value;
    }
    if (measure.needs_month) {
      if (!written.month) return wrong("errors.db.outcome_needs_month", "month");
      if (written.month > today) return wrong("errors.db.outcome_month_in_future", "month");
      if (askedOn && written.month > askedOn) return wrong("errors.db.outcome_month_after_asked", "month");
      entry.reference_month = written.month;
    }
    if (!written.source) return wrong("errors.choose", "source");
    entry.source = written.source;
  }
  if (askedOn === null && !undated) return wrong("errors.db.outcome_needs_date", "asked_on");
  if (askedOn !== null && askedOn > today) return wrong("errors.db.date_in_future", "asked_on");
  return { ok: true, entry };
}
