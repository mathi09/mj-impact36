import type { AnswerOnRecord } from "@/domain/answer-import";
import type { I18n } from "./index";
import { measureText, type Measured } from "./values";

export type DescribedMeasure = Measured & { options: { code: string; en: string; ms: string }[] };

function answerText(i18n: I18n, measure: DescribedMeasure | null, answer: AnswerOnRecord): string {
  if (answer.state !== "recorded") return i18n.t(`options.state.${answer.state}`);
  if (!measure) return answer.score === null || answer.score === undefined ? i18n.t("assessments.draft") : i18n.number(answer.score, 2, { trim: true });
  if (measure.valueType === "codes") return (answer.codes ?? []).map((code) => measure.options.find((o) => o.code === code)?.[i18n.language] ?? code).join(", ");
  return measureText(i18n, { ...measure, unit: answer.unit ?? measure.unit }, answer.value ?? 0);
}

/**
 * Two answers side by side, in words: the answer itself, then only those
 * details that are not the same. `measure` is null for a score.
 */
export function compareAnswers(i18n: I18n, measure: DescribedMeasure | null, before: AnswerOnRecord, given: AnswerOnRecord): [string, string] {
  const { t, date, month } = i18n;
  const details: [keyof AnswerOnRecord, (answer: AnswerOnRecord) => string | null | undefined][] = [
    ["reference_month", (a) => a.reference_month && month(a.reference_month)],
    ["source", (a) => a.source && t(`options.source.${a.source}`)],
    ["evidence_note", (a) => a.evidence_note],
    ["assessed_on", (a) => a.assessed_on && date(a.assessed_on)],
    ["asked_on", (a) => a.asked_on && date(a.asked_on)],
  ];
  const differ = details.filter(([name]) => (before[name] ?? null) !== (given[name] ?? null));
  const side = (answer: AnswerOnRecord) => [answerText(i18n, measure, answer), ...differ.map(([, text]) => text(answer) || t("common.notRecorded"))].join(", ");
  const [left, right] = [side(before), side(given)];
  // A quiz can have the same total with other answers to its questions.
  return left === right ? [left, `${right} (${t("answerImport.otherAnswers")})`] : [left, right];
}
