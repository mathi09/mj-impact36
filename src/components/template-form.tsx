"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { VersionRecord } from "@/data/measurement";
import { parseNumber } from "@/domain/validation";
import { ActionForm, CheckField, ChoiceField, SubmitButton, TextAreaField, TextField, useFormState, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Section } from "./ui";

interface Draft {
  key: string;
  text_en: string;
  text_ms: string;
  value_min: string;
  value_max: string;
  is_required: boolean;
}

function Questions({ items, setItems, unit }: { items: Draft[]; setItems: (change: (old: Draft[]) => Draft[]) => void; unit: string }) {
  const { t, number } = useI18n();
  const { touch } = useFormState();
  const update = (key: string, change: Partial<Draft>) => setItems((old) => old.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const required = items.filter((i) => i.is_required);
  const sum = (field: "value_min" | "value_max") => required.reduce((total, i) => total + (parseNumber(i[field]) ?? 0), 0);
  return (
    <Section title={t("instruments.questions")}>
      {items.length === 0 && <p className="text-muted">{t("instruments.noQuestions")}</p>}
      <ol className="space-y-6">
        {items.map((item, index) => (
          <li key={item.key} className="border-b border-line pb-6 last:border-0 last:pb-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="font-bold">{t("instruments.questionN", { n: index + 1 })}</p>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                aria-label={t("instruments.removeQuestion", { n: index + 1 })}
                onClick={() => {
                  touch();
                  setItems((old) => old.filter((i) => i.key !== item.key));
                }}
              >
                <Trash2 aria-hidden className="size-4" />
                {t("common.remove")}
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextAreaField name={`items.${index}.text_en`} label={t("instruments.textEn")} rows={2} maxLength={1000} value={item.text_en} onChange={(e) => update(item.key, { text_en: e.target.value })} />
              <TextAreaField name={`items.${index}.text_ms`} label={t("instruments.textMs")} rows={2} maxLength={1000} value={item.text_ms} onChange={(e) => update(item.key, { text_ms: e.target.value })} />
              <div className="grid grid-cols-2 gap-4">
                <TextField name={`items.${index}.value_min`} label={t("instruments.itemMin")} inputMode="decimal" value={item.value_min} onChange={(e) => update(item.key, { value_min: e.target.value })} />
                <TextField name={`items.${index}.value_max`} label={t("instruments.itemMax")} inputMode="decimal" value={item.value_max} onChange={(e) => update(item.key, { value_max: e.target.value })} />
              </div>
              <div className="self-end">
                <CheckField name={`items.${index}.is_required`} label={t("instruments.required")} checked={item.is_required} onChange={(e) => update(item.key, { is_required: e.target.checked })} />
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            touch();
            setItems((old) => [...old, { key: crypto.randomUUID(), text_en: "", text_ms: "", value_min: "0", value_max: "1", is_required: true }]);
          }}
        >
          <Plus aria-hidden className="size-4" />
          {t("instruments.addQuestion")}
        </button>
        {required.length > 0 && (
          <p role="status" className="text-muted">
            {t("instruments.totalRange", { min: number(sum("value_min"), 3, { trim: true }), max: number(sum("value_max"), 3, { trim: true }), unit })}
          </p>
        )}
      </div>
    </Section>
  );
}

export function TemplateForm({ action, version }: { action: FormAction; version: Omit<VersionRecord, "instrument"> }) {
  const { t, pick } = useI18n();
  const [scoring, setScoring] = useState<string>(version.scoring);
  const [items, setItems] = useState<Draft[]>(() =>
    version.instrument_items.map((i) => ({ key: i.id, text_en: i.text_en, text_ms: i.text_ms, value_min: String(i.value_min), value_max: String(i.value_max), is_required: i.is_required })),
  );
  return (
    <ActionForm action={action} className="space-y-6">
      <input type="hidden" name="id" value={version.id} />
      <Section>
        <div className="grid gap-5 sm:grid-cols-2">
          <ChoiceField
            className="sm:col-span-2"
            name="scoring"
            label={t("instruments.scoring")}
            defaultValue={scoring}
            onChange={setScoring}
            options={(["direct", "sum_of_items"] as const).map((v) => ({ value: v, label: t(`options.scoring.${v}`) }))}
          />
          <ChoiceField
            className="sm:col-span-2"
            name="direction"
            label={t("instruments.direction")}
            defaultValue={version.direction}
            options={(["higher_is_better", "lower_is_better"] as const).map((v) => ({ value: v, label: t(`options.direction.${v}`) }))}
          />
          {scoring === "direct" && (
            <>
              <TextField name="score_min" label={t("instruments.scoreMin")} inputMode="decimal" defaultValue={version.score_min} />
              <TextField name="score_max" label={t("instruments.scoreMax")} inputMode="decimal" defaultValue={version.score_max} />
            </>
          )}
          <TextField name="unit_en" label={t("instruments.unitEn")} hint={t("instruments.unitHint")} maxLength={40} defaultValue={version.unit_en} />
          <TextField name="unit_ms" label={t("instruments.unitMs")} hint={t("instruments.unitHint")} maxLength={40} defaultValue={version.unit_ms} />
        </div>
      </Section>
      {scoring === "sum_of_items" && <Questions items={items} setItems={setItems} unit={pick(version, "unit")} />}
      <SubmitButton>{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}
