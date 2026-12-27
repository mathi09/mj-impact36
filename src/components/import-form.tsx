"use client";

import { useState } from "react";
import { guessMapping, IMPORT_FIELDS, type ImportField } from "@/domain/import";
import { useCsvTable } from "./csv-table";
import { ActionForm, FileField, SelectField, SubmitButton, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Section } from "./ui";

export function ImportForm({
  action,
  cohorts,
  cohortId,
  labels,
}: {
  action: FormAction;
  cohorts: { value: string; label: string }[];
  cohortId?: string;
  labels: Record<ImportField, string[]>;
}) {
  const { t, n } = useI18n();
  const [chosen, setChosen] = useState<Partial<Record<ImportField, string>>>({});
  const { table, problem, read, matched, columns, example } = useCsvTable(({ header }) => {
    const guess = guessMapping(header, labels);
    setChosen(Object.fromEntries(IMPORT_FIELDS.map((f) => [f, guess[f] === undefined ? "" : String(guess[f])])));
  });

  return (
    <ActionForm action={action} className="space-y-6">
      <input type="hidden" name="matched" value={matched} />
      <Section title={t("import.step1")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField name="cohort_id" label={t("participants.cohort")} options={cohorts} defaultValue={cohortId ?? (cohorts.length === 1 ? cohorts[0]!.value : "")} placeholder={t("form.choose")} />
          <FileField name="file" accept=".csv,text/csv" label={t("import.file")} hint={t("import.fileHint")} problem={problem} onFile={read} />
        </div>
      </Section>
      {table && (
        <Section title={t("import.step2")} lead={t("import.columnsLead")}>
          <p role="status" className="mb-4 font-semibold">
            {n("import.rowsFound", table.rows.length)}
          </p>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_FIELDS.map((field) => {
              const sample = example(chosen[field]);
              return (
                <SelectField
                  key={field}
                  name={`mapping.${field}`}
                  label={t(`import.fields.${field}`)}
                  hint={sample ? t("import.example", { value: sample }) : undefined}
                  optional={field !== "full_name"}
                  options={[{ value: "", label: t("import.notInFile") }, ...columns]}
                  value={chosen[field] ?? ""}
                  onChange={(e) => setChosen((old) => ({ ...old, [field]: e.target.value }))}
                />
              );
            })}
          </div>
          <div className="mt-6">
            <SubmitButton>{t("import.preview")}</SubmitButton>
          </div>
        </Section>
      )}
    </ActionForm>
  );
}
