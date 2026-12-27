"use client";

import { useState } from "react";
import { INDICATOR_TYPES } from "@/domain/options";
import { ActionForm, CheckField, ChoiceField, SubmitButton, TextAreaField, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";

/** Asks only for what the chosen type of answer needs. */
export function MeasureForm({ action }: { action: FormAction }) {
  const { t } = useI18n();
  const [type, setType] = useState<string>("currency");
  return (
    <ActionForm action={action}>
      <TextField name="code" label={t("measures.code")} hint={t("measures.codeHint")} maxLength={40} autoComplete="off" />
      <TextField name="label_en" label={t("measures.nameEn")} maxLength={120} />
      <TextField name="label_ms" label={t("measures.nameMs")} maxLength={120} />
      <ChoiceField
        name="type"
        label={t("measures.type")}
        defaultValue={type}
        onChange={setType}
        options={INDICATOR_TYPES.map((value) => ({ value, label: t(`options.indicatorType.${value}`), hint: t(`measures.typeHint.${value}`) }))}
      />
      {type === "count" && <TextField name="unit" label={t("measures.unit")} hint={t("measures.unitHint")} maxLength={40} />}
      {type === "codes" ? (
        <TextAreaField name="choices" label={t("measures.choices")} hint={t("measures.choicesHint")} rows={6} />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField name="min" label={t("measures.min")} hint={type === "scale" ? undefined : t("measures.rangeHint")} optional={type !== "scale"} inputMode="decimal" />
            <TextField name="max" label={t("measures.max")} hint={type === "scale" ? undefined : t("measures.rangeHint")} optional={type !== "scale"} inputMode="decimal" />
          </div>
          <CheckField name="needs_month" label={t("measures.needsMonth")} hint={t("measures.needsMonthHint")} />
        </>
      )}
      <SubmitButton>{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}
