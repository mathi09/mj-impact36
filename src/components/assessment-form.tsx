"use client";

import { useState } from "react";
import type { ResponseRecord, VersionRecord } from "@/data/measurement";
import { parseNumber } from "@/domain/validation";
import { AppLink } from "./app-link";
import { ActionForm, ChoiceField, DateField, SubmitButton, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Notice, Section } from "./ui";

type Item = VersionRecord["instrument_items"][number];

/** Few whole-number answers are quicker to tap than to type. */
const tapValues = (item: Item): string[] | null =>
  Number.isInteger(item.value_min) && Number.isInteger(item.value_max) && item.value_max - item.value_min <= 10
    ? Array.from({ length: item.value_max - item.value_min + 1 }, (_, i) => String(item.value_min + i))
    : null;

export function AssessmentForm({
  action,
  enrolmentId,
  wave,
  version,
  existing,
  today,
  list,
  cancelHref,
}: {
  action: FormAction;
  enrolmentId: string;
  wave: { id: string; code: string };
  version: VersionRecord;
  existing: ResponseRecord | null;
  today: string;
  /** Set when the person came from the list of people still to do, so saving leads back to it. */
  list?: string;
  cancelHref: string;
}) {
  const { t, n, number, date, pick, language } = useI18n();
  const correcting = existing?.status === "finalised";
  const plain = (value: number) => number(value, 3, { trim: true });
  const unit = pick(version, "unit");
  const [state, setState] = useState<string>(existing?.state ?? "recorded");
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries((existing?.assessment_items ?? []).map((a) => [a.item_id, a.state === "declined" ? "declined" : a.value === null ? "" : String(a.value)])),
  );
  const answer = (id: string, value: string) => setAnswers((old) => ({ ...old, [id]: value }));
  const required = version.instrument_items.filter((i) => i.is_required);
  const given = required.map((i) => parseNumber(answers[i.id] ?? "")).filter((v) => v !== null);
  const other = language === "en" ? "text_ms" : "text_en";

  return (
    <ActionForm action={action} className="space-y-6">
      <input type="hidden" name="enrolment_id" value={enrolmentId} />
      <input type="hidden" name="wave_id" value={wave.id} />
      <input type="hidden" name="wave" value={wave.code} />
      <input type="hidden" name="version_id" value={version.id} />
      {list && <input type="hidden" name="list" value={list} />}
      {correcting && (
        <Notice tone="warn">
          {t("assessments.correcting")}{" "}
          {t("assessments.current", {
            score: existing.state === "recorded" && existing.total_score !== null ? `${plain(existing.total_score)} ${unit}` : t(`options.state.${existing.state}`),
            date: date(existing.assessed_on),
          })}
        </Notice>
      )}
      {existing?.status === "draft" && <Notice>{t("assessments.draftNotice")}</Notice>}

      <Section>
        <div className="grid gap-5 sm:grid-cols-2">
          <ChoiceField
            className="sm:col-span-2"
            name="state"
            label={t("assessments.state")}
            defaultValue={state}
            onChange={setState}
            options={[
              { value: "recorded", label: t("assessments.stateRecorded") },
              { value: "declined", label: t("assessments.stateDeclined") },
              { value: "missing", label: t("assessments.stateMissing") },
            ]}
          />
          {state === "recorded" && version.scoring === "direct" && (
            <TextField
              name="score"
              label={t("assessments.score")}
              hint={t("assessments.scoreHint", { min: plain(version.score_min), max: plain(version.score_max), unit, direction: t(`options.direction.${version.direction}`) })}
              inputMode="decimal"
              defaultValue={existing?.total_score ?? ""}
            />
          )}
          <DateField name="assessed_on" label={t("assessments.assessedOn")} defaultValue={existing?.assessed_on ?? today} max={today} />
        </div>
      </Section>

      {state === "recorded" && version.scoring === "sum_of_items" && (
        <Section title={t("assessments.questions")}>
          <ol className="space-y-6">
            {version.instrument_items.map((item, index) => {
              const name = `items.${item.id}`;
              const label = `${index + 1}. ${pick(item, "text")}`;
              const taps = tapValues(item);
              return (
                <li key={item.id}>
                  {taps ? (
                    <ChoiceField
                      name={name}
                      label={
                        <>
                          {label}
                          {!item.is_required && <span className="font-normal text-muted"> ({t("form.optional")})</span>}
                        </>
                      }
                      hint={<span lang={language === "en" ? "ms" : "en"}>{item[other]}</span>}
                      defaultValue={answers[item.id]}
                      onChange={(value) => answer(item.id, value)}
                      options={[...taps.map((v) => ({ value: v, label: v })), ...(item.is_required ? [] : [{ value: "declined", label: t("assessments.stateDeclined") }])]}
                    />
                  ) : (
                    <TextField
                      name={name}
                      label={label}
                      hint={
                        <>
                          <span lang={language === "en" ? "ms" : "en"} className="block">
                            {item[other]}
                          </span>
                          {t("assessments.questionRange", { min: plain(item.value_min), max: plain(item.value_max), unit })}
                        </>
                      }
                      optional={!item.is_required}
                      inputMode="decimal"
                      defaultValue={answers[item.id]}
                      onChange={(e) => answer(item.id, e.target.value)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
          <p role="status" className="mt-6 border-t border-line pt-4 font-semibold">
            {t("assessments.total", { total: plain(given.reduce((a, b) => a + b, 0)), max: plain(version.score_max), unit })}
            {given.length < required.length && <span className="block font-normal text-muted">{n("assessments.unanswered", required.length - given.length)}</span>}
          </p>
        </Section>
      )}

      {correcting && (
        <Section>
          <TextField name="reason" label={t("assessments.correctionReason")} hint={t("assessments.correctionHint")} maxLength={500} />
        </Section>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton name="intent" value="final">
          {t(correcting ? "assessments.saveCorrection" : "assessments.saveFinal")}
        </SubmitButton>
        {!correcting && state === "recorded" && (
          <SubmitButton tone="secondary" name="intent" value="draft">
            {t("assessments.saveDraft")}
          </SubmitButton>
        )}
        <AppLink href={cancelHref} className="btn btn-secondary">
          {t("common.cancel")}
        </AppLink>
      </div>
    </ActionForm>
  );
}
