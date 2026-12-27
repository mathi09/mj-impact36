"use client";

import { useState } from "react";
import { guessMapping, IMPORT_FIELDS, ImportFileError, readCsv, type CsvTable, type ImportField } from "@/domain/import";
import { ActionForm, FileField, SelectField, SubmitButton, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Section } from "./ui";

/** The browser reads the header so that columns can be matched. The server reads the whole file again. */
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
  const [table, setTable] = useState<CsvTable | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<ImportField, string>>>({});

  async function read(file: File | undefined) {
    setTable(null);
    setProblem(null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setProblem(t("import.notCsv"));
    try {
      const next = readCsv(new Uint8Array(await file.arrayBuffer()));
      const guess = guessMapping(next.header, labels);
      setChosen(Object.fromEntries(IMPORT_FIELDS.map((f) => [f, guess[f] === undefined ? "" : String(guess[f])])));
      setTable(next);
    } catch (error) {
      setProblem(error instanceof ImportFileError ? t(`import.${error.problem}`, { row: error.row ?? 0 }) : t("errors.unexpected"));
    }
  }

  const sample = (index: string | undefined) => (index ? table?.rows.find((r) => r.cells[Number(index)])?.cells[Number(index)] : undefined);
  const columns = table?.header.map((name, i) => ({ value: String(i), label: name || `${i + 1}` })) ?? [];

  return (
    <ActionForm action={action} className="space-y-6">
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
              const example = sample(chosen[field]);
              return (
                <SelectField
                  key={field}
                  name={`mapping.${field}`}
                  label={t(`import.fields.${field}`)}
                  hint={example ? t("import.example", { value: example.slice(0, 60) }) : undefined}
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
