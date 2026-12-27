import { z } from "zod";
import type { MessageKey } from "@/i18n";
import { INDICATOR_TYPES, LANGUAGES, TWO_STEP_SCOPES } from "./options";
import { checked, oneOf, optionalText, parseNumber, text } from "./validation";

const key = (message: MessageKey) => message;
const wholeNumber = (min: number, max: number, message: MessageKey) =>
  z.preprocess((v) => parseNumber(v) ?? Number.NaN, z.number(message).int(message).min(min, message).max(max, message));
const lines = (value: string | null) => (value ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const longText = z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().min(10, key("notices.rule")).max(4000, key("notices.rule")));
const label = z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().min(2, key("measures.nameRule")).max(120, key("measures.nameRule")));

export const organisationInput = z.object({
  name: text(160),
  default_language: oneOf(LANGUAGES),
  participant_code_prefix: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""), z.string().regex(/^[A-Z]{1,6}$/, key("settings.prefixRule"))),
  location_options: optionalText(20_000)
    .transform((v) => [...new Set(lines(v))])
    .pipe(z.array(z.string().max(80, key("settings.locationsRule"))).min(1, key("settings.locationsRule")).max(200, key("settings.locationsRule"))),
  min_group_size: wholeNumber(3, 50, key("settings.minGroupRule")),
  retention_months: wholeNumber(1, 240, key("settings.retentionRule")),
  two_step_for: oneOf(TWO_STEP_SCOPES),
  second_approver: checked,
  record_reading: checked,
});

export const noticeInput = { body_en: longText, body_ms: longText };
export const measureNames = { label_en: label, label_ms: label };

export interface MeasureChoice {
  code: string;
  en: string;
  ms: string;
}

/** Reads "code | English | Bahasa Melayu", one choice on each line. Returns the number of the first bad line instead when there is one. */
export function readChoices(value: string | null): { choices: MeasureChoice[] } | { badLine: number } {
  const choices: MeasureChoice[] = [];
  for (const [index, line] of lines(value).entries()) {
    const [code = "", en = "", ms = "", ...rest] = line.split("|").map((part) => part.trim());
    if (rest.length || !/^[a-z][a-z0-9_]{1,39}$/.test(code) || !en || !ms || en.length > 120 || ms.length > 120 || choices.some((c) => c.code === code)) return { badLine: index + 1 };
    choices.push({ code, en, ms });
  }
  return { choices };
}

const limit = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? (parseNumber(v) ?? Number.NaN) : null),
  z.number(key("measures.rangeRule")).min(-999_999_999, key("measures.rangeRule")).max(999_999_999, key("measures.rangeRule")).nullable(),
);

export const measureInput = z
  .object({
    code: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().regex(/^[a-z][a-z0-9_]{2,39}$/, key("measures.codeRule"))),
    ...measureNames,
    type: oneOf(INDICATOR_TYPES),
    unit: optionalText(40),
    min: limit,
    max: limit,
    needs_month: checked,
    choices: optionalText(20_000),
  })
  .superRefine((v, context) => {
    const wrong = (path: string, message: MessageKey) => context.addIssue({ code: "custom", path: [path], message });
    if (v.type === "count" && !v.unit) wrong("unit", "measures.unitRule");
    if (v.type === "scale" && (v.min === null || v.max === null)) wrong(v.min === null ? "min" : "max", "measures.scaleRule");
    if (v.type !== "codes" && v.min !== null && v.max !== null && v.max <= v.min) wrong("max", "measures.rangeOrder");
  });

/**
 * The unit a new measure is stored with. Values are compared only when their
 * units match, so amounts, scales and lists get their unit from what they are.
 */
export function measureUnit(measure: z.output<typeof measureInput>): string {
  switch (measure.type) {
    case "currency":
      return measure.needs_month ? "MYR_PER_MONTH" : "MYR";
    case "scale":
      return `SCORE_${measure.min}_${measure.max}`;
    case "codes":
      return "CHOICES";
    default:
      return measure.unit!;
  }
}
