"use client";

import { useState } from "react";
import { LANGUAGES, type Language } from "@/domain/options";
import { createI18n } from "@/i18n";
import { ActionForm, DateField, SelectField, SubmitButton, TextAreaField, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { ButtonLink, Section } from "./ui";

interface Option {
  value: string;
  label: string;
}

export interface ReportValues {
  /** Empty for a new report, which gets a suggested title. */
  title: string;
  language: Language;
  cohort_id: string;
  comparison_wave_id: string;
  instrument_version_id: string;
  period_from: string;
  period_to: string;
  next_steps: string;
  limitations: string;
}

export function ReportForm({
  action,
  hidden,
  programme,
  cohorts,
  waves,
  versions,
  values,
  submit,
  cancel,
}: {
  action: FormAction;
  hidden: Record<string, string>;
  programme: string;
  cohorts: Option[];
  waves: Option[];
  versions: Option[];
  values: ReportValues;
  submit: string;
  cancel: string;
}) {
  const { t } = useI18n();
  const suggested = (language: Language) => createI18n(language).t("reports.defaultName", { programme }).slice(0, 200);
  const [language, setLanguage] = useState(values.language);
  const [title, setTitle] = useState(values.title || suggested(values.language));

  return (
    <ActionForm action={action} className="space-y-6">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Section title={t("reports.formTitle")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="title" label={t("reports.name")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="sm:col-span-2" />
          <SelectField
            name="language"
            label={t("reports.language")}
            value={language}
            options={LANGUAGES.map((l) => ({ value: l, label: t(`options.language.${l}`) }))}
            onChange={(e) => {
              const next = e.target.value as Language;
              // A suggested title follows the language. A title somebody typed stays.
              if (title === suggested(language)) setTitle(suggested(next));
              setLanguage(next);
            }}
          />
          <SelectField name="cohort_id" label={t("reports.cohort")} defaultValue={values.cohort_id} options={[{ value: "", label: t("filters.allCohorts") }, ...cohorts]} />
          <SelectField name="comparison_wave_id" label={t("reports.comparison")} defaultValue={values.comparison_wave_id} options={waves} />
          {versions.length > 1 ? (
            <SelectField name="instrument_version_id" label={t("filters.version")} defaultValue={values.instrument_version_id} options={versions} />
          ) : (
            <input type="hidden" name="instrument_version_id" value={values.instrument_version_id} />
          )}
          <DateField name="period_from" label={t("filters.from")} defaultValue={values.period_from} optional className="sm:col-start-1" />
          <DateField name="period_to" label={t("filters.to")} defaultValue={values.period_to} optional />
        </div>
      </Section>
      <Section title={t("reports.formText")}>
        <div className="space-y-5">
          <TextAreaField name="next_steps" label={t("reports.nextSteps")} hint={t("reports.nextStepsHint")} defaultValue={values.next_steps} maxLength={3000} rows={4} optional />
          <TextAreaField name="limitations" label={t("reports.limitations")} hint={t("reports.limitationsHint")} defaultValue={values.limitations} maxLength={3000} rows={4} optional />
        </div>
      </Section>
      <div className="flex flex-wrap gap-3">
        <SubmitButton>{submit}</SubmitButton>
        <ButtonLink href={cancel}>{t("common.cancel")}</ButtonLink>
      </div>
    </ActionForm>
  );
}
