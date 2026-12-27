"use client";

import { useState } from "react";
import type { IndicatorRecord, OutcomeRecord } from "@/data/measurement";
import { unitText } from "@/i18n/values";
import { AppLink } from "./app-link";
import { ActionForm, CheckField, ChoiceField, DateField, SelectField, SubmitButton, TextField, useFormState, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Notice, Section } from "./ui";

function CodesField({ name, options, chosen }: { name: string; options: { value: string; label: string }[]; chosen: string[] }) {
  const { t } = useI18n();
  const error = useFormState().errors[name];
  return (
    <fieldset>
      <legend className="font-semibold text-navy">{t("outcomes.chooseAll")}</legend>
      <div className="grid gap-x-6 sm:grid-cols-2" data-invalid={error ? "" : undefined} tabIndex={error ? -1 : undefined}>
        {options.map((o) => (
          <CheckField key={o.value} name={`${name}[]`} value={o.value} label={o.label} defaultChecked={chosen.includes(o.value)} />
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Measure({ indicator, current, months, month, today }: { indicator: IndicatorRecord; current: OutcomeRecord | undefined; months: string[]; month: string; today: string }) {
  const i18n = useI18n();
  const { t, number, pick, month: monthName, language } = i18n;
  const [state, setState] = useState<string>(current?.state ?? "recorded");
  const name = `values.${indicator.id}`;
  const { value_min: min, value_max: max } = indicator;
  const hint =
    min !== null && max !== null
      ? t("outcomes.rangeHint", { min: number(min, 2, { trim: true }), max: number(max, 2, { trim: true }) })
      : min === null && indicator.value_type === "currency"
        ? t("outcomes.lossHint")
        : undefined;
  return (
    <Section title={pick(indicator, "label")} lead={indicator.code === "monthly_net_profit" ? t("outcomes.neverInfer") : undefined}>
      <div className="space-y-5">
        <ChoiceField
          name={`${name}.state`}
          label={<span className="sr-only">{pick(indicator, "label")}</span>}
          defaultValue={state}
          onChange={setState}
          options={[
            { value: "recorded", label: t("outcomes.stateRecorded") },
            { value: "missing", label: t("outcomes.stateMissing") },
            { value: "declined", label: t("outcomes.stateDeclined") },
          ]}
        />
        {state === "recorded" && indicator.value_type === "codes" && (
          <CodesField name={`${name}.codes`} options={indicator.options.map((o) => ({ value: o.code, label: o[language] }))} chosen={current?.codes ?? []} />
        )}
        {state === "recorded" && (
          <div className="grid gap-5 sm:grid-cols-2">
            {indicator.value_type !== "codes" && (
              <TextField
                name={`${name}.value`}
                label={indicator.value_type === "currency" ? t("outcomes.amount") : `${t("outcomes.value")}: ${unitText(i18n, indicator.unit)}`}
                hint={hint}
                inputMode={min === null || min < 0 ? "text" : "decimal"}
                defaultValue={current?.value ?? ""}
              />
            )}
            {indicator.needs_month && (
              <SelectField
                name={`${name}.month`}
                label={t("outcomes.month")}
                hint={t("outcomes.monthHint")}
                defaultValue={current?.reference_month ?? month}
                options={[...new Set([...(current?.reference_month ? [current.reference_month] : []), ...months])].sort().reverse().map((m) => ({ value: m, label: monthName(m) }))}
              />
            )}
            <SelectField
              name={`${name}.source`}
              label={t("outcomes.source")}
              defaultValue={current?.source ?? "self_reported"}
              options={(["self_reported", "documented"] as const).map((v) => ({ value: v, label: t(`options.source.${v}`) }))}
            />
            <TextField name={`${name}.note`} label={t("outcomes.evidence")} hint={t("outcomes.evidenceHint")} maxLength={500} optional defaultValue={current?.evidence_note ?? ""} />
          </div>
        )}
        {/* A saved value keeps the day it was asked, also when a typing mistake is corrected later. */}
        {current && (
          <DateField
            name={`${name}.asked_on`}
            label={t("outcomes.askedOn")}
            hint={current.asked_on ? undefined : t("outcomes.askedOnUnknown")}
            optional={!current.asked_on}
            defaultValue={current.asked_on ?? ""}
            max={today}
            className="max-w-xs"
          />
        )}
      </div>
    </Section>
  );
}

export function OutcomeForm({
  action,
  enrolmentId,
  wave,
  indicators,
  records,
  months,
  month,
  today,
  list,
  cancelHref,
}: {
  action: FormAction;
  enrolmentId: string;
  wave: { id: string; code: string };
  indicators: IndicatorRecord[];
  records: OutcomeRecord[];
  /** Months to choose from, newest first. */
  months: string[];
  /** The month suggested for a new value. */
  month: string;
  today: string;
  list?: string;
  cancelHref: string;
}) {
  const { t } = useI18n();
  const saved = new Map(records.map((r) => [r.indicator_id, r]));
  return (
    <ActionForm action={action} className="space-y-6">
      <input type="hidden" name="enrolment_id" value={enrolmentId} />
      <input type="hidden" name="wave_id" value={wave.id} />
      <input type="hidden" name="wave" value={wave.code} />
      {list && <input type="hidden" name="list" value={list} />}
      {records.length > 0 && <Notice tone="warn">{t("outcomes.correctionLead")}</Notice>}
      {indicators.some((i) => !saved.has(i.id)) && (
        <Section>
          <DateField
            name="asked_on"
            label={t("outcomes.askedOn")}
            hint={t(records.length > 0 ? "outcomes.askedOnNew" : "outcomes.askedOnHint")}
            defaultValue={today}
            max={today}
            className="max-w-xs"
          />
        </Section>
      )}
      {indicators.map((indicator) => (
        <Measure key={indicator.id} indicator={indicator} current={saved.get(indicator.id)} months={months} month={month} today={today} />
      ))}
      {records.length > 0 && (
        <Section>
          <TextField name="reason" label={t("assessments.correctionReason")} hint={t("assessments.correctionHint")} maxLength={500} optional />
        </Section>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton>{t("common.save")}</SubmitButton>
        <AppLink href={cancelHref} className="btn btn-secondary">
          {t("common.cancel")}
        </AppLink>
      </div>
    </ActionForm>
  );
}
