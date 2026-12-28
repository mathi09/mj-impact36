"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { answerFields, guessColumns, type AnswerCheck, type AnswerField, type AnswersSaved, type ListedMeasure, type QuestionRules, type ScoreRules } from "@/domain/answer-import";
import { addDays, monthStart } from "@/domain/dates";
import type { CsvTable } from "@/domain/import";
import { compareAnswers } from "@/i18n/answers";
import { AppLink } from "./app-link";
import { useCsvTable } from "./csv-table";
import { ActionForm, CheckField, DateField, FileField, SelectField, SubmitButton, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Badge, DataTable, Facts, Notice, Section, type Column } from "./ui";

export interface ImportVersion extends Omit<ScoreRules, "instrument_items"> {
  id: string;
  label: string;
  instrument_items: (QuestionRules & { text_en: string; text_ms: string })[];
}
export type ImportMeasure = ListedMeasure & { label_en: string; label_ms: string; unit: string };

/** Details that are often the same for the whole file, so they need no column. */
const SHARED = ["date", "month", "source"] as const;
const isShared = (field: AnswerField): field is (typeof SHARED)[number] => (SHARED as readonly string[]).includes(field);

/** The first rows of a long table, and the rest on request. */
function LongTable<Row>({ rows, ...props }: { caption: string; columns: Column<Row>[]; rows: Row[]; rowKey: (row: Row) => string }) {
  const { t, number } = useI18n();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 50);
  return (
    <>
      <DataTable {...props} rows={shown} />
      {shown.length < rows.length && (
        <div className="px-4 py-3 sm:px-5">
          <button type="button" className="btn btn-secondary" onClick={() => setAll(true)}>
            {t("answerImport.showAll", { n: number(rows.length) })}
          </button>
        </div>
      )}
    </>
  );
}

function CheckResult({ result, wave, label, measures }: { result: AnswerCheck; wave: string; label: (field: AnswerField) => string; measures: ImportMeasure[] }) {
  const i18n = useI18n();
  const { t, n, date, number } = i18n;
  const [replace, setReplace] = useState(false);
  const fresh = result.newScores + result.newValues;
  const { dates } = result;
  // A long list of people belongs in a table, not in a sentence.
  const some = (people: string[]) => (people.length > 10 ? `${people.slice(0, 10).join("; ")}; …` : people.join("; "));
  const measureOf = (field: AnswerField) => {
    const measure = measures.find((m) => field === `measure_${m.id}`);
    return measure ? { valueType: measure.value_type, unit: measure.unit, options: measure.options } : null;
  };
  return (
    <>
      <Section title={t("import.step3")} lead={`${t("answerImport.checkedPoint", { wave })}. ${t("answerImport.nothingSaved")}`}>
        <div className="space-y-4">
          {result.changed && <Notice tone="warn">{t("answerImport.recordChanged")}</Notice>}
          <Facts
            columns={3}
            items={[
              { label: t("answerImport.newScores"), value: number(result.newScores) },
              { label: t("answerImport.newValues"), value: number(result.newValues) },
              { label: t("answerImport.dates"), value: !dates ? "–" : dates.from === dates.to ? date(dates.from) : t("answerImport.dateRange", { from: date(dates.from), to: date(dates.to) }) },
              { label: t("answerImport.same"), value: number(result.same) },
              { label: t("answerImport.different"), value: number(result.differences.length) },
              { label: t("answerImport.errorRows"), value: number(result.errors.length) },
            ]}
          />
          {result.emptyRows > 0 && <p className="text-muted">{n("answerImport.emptyRows", result.emptyRows)}</p>}
          {result.noPermission.length > 0 && <Notice tone="warn">{n("answerImport.noPermission", result.noPermission.length, { people: some(result.noPermission) })}</Notice>}
          {result.otherVersion.length > 0 && <Notice tone="warn">{n("answerImport.otherVersion", result.otherVersion.length, { people: some(result.otherVersion) })}</Notice>}
          {fresh === 0 && result.differences.length === 0 && <p className="font-semibold">{t("answerImport.nothingNew")}</p>}
        </div>
      </Section>

      {result.errors.length > 0 && (
        <Section title={t("answerImport.errorRows")} lead={t("answerImport.errorsLead")} flush>
          <LongTable
            caption={t("answerImport.errorRows")}
            rows={result.errors}
            rowKey={(r) => String(r.row)}
            columns={[
              { label: t("import.row"), isHeading: true, nowrap: true, cell: (r) => r.row },
              { label: t("answerImport.fields.code"), nowrap: true, cell: (r) => r.code },
              {
                label: t("import.problems"),
                cell: (r) => (
                  <ul className="space-y-1">
                    {r.problems.map((p) => (
                      <li key={p.field}>
                        <span className="font-semibold">{label(p.field)}:</span> {t(p.key, p.values)}
                        {p.given && <span className="block text-sm text-muted">{t("answerImport.given", { value: p.given })}</span>}
                      </li>
                    ))}
                  </ul>
                ),
              },
            ]}
          />
        </Section>
      )}

      {result.differences.length > 0 && (
        <Section title={t("answerImport.differencesTitle")} lead={t("answerImport.differencesLead")} flush>
          <LongTable
            caption={t("answerImport.differencesTitle")}
            rows={result.differences.map((d) => ({ ...d, sides: compareAnswers(i18n, measureOf(d.field), d.before, d.given) }))}
            rowKey={(d) => `${d.row}|${d.field}`}
            columns={[
              { label: t("import.row"), isHeading: true, nowrap: true, cell: (d) => d.row },
              { label: t("participants.participant"), cell: (d) => d.person },
              { label: t("outcomes.measure"), cell: (d) => label(d.field) },
              {
                label: t("import.onRecord"),
                cell: (d) => (
                  <>
                    {d.sides[0]} {d.isDraft && <Badge>{t("assessments.draft")}</Badge>}
                  </>
                ),
              },
              { label: t("import.inFile"), cell: (d) => d.sides[1] },
            ]}
          />
          <div className="space-y-4 px-4 py-4 sm:px-5" onChange={(event) => event.target instanceof HTMLInputElement && event.target.name === "replace" && setReplace(event.target.checked)}>
            <CheckField name="replace" value="yes" label={t("answerImport.replace")} hint={t("answerImport.replaceHint")} />
            {replace && <TextField name="reason" label={t("assessments.correctionReason")} hint={t("assessments.correctionHint")} maxLength={500} className="max-w-xl" />}
          </div>
        </Section>
      )}

      {result.check && fresh + result.differences.length > 0 && (
        <SubmitButton name="check" value={result.check} disabled={fresh === 0 && !replace}>
          {t("answerImport.save")}
        </SubmitButton>
      )}
    </>
  );
}

function SavedResult({ result, wave, programmeId }: { result: AnswersSaved; wave: string; programmeId: string }) {
  const { t, n, list } = useI18n();
  const parts = [...(result.scores > 0 ? [n("answerImport.scores", result.scores)] : []), ...(result.values > 0 ? [n("answerImport.values", result.values)] : [])];
  return (
    <Notice tone="good" title={t("answerImport.savedPoint", { wave })}>
      <p>
        {parts.length > 0 ? `${list(parts)}. ` : `${t("answerImport.savedNone")} `}
        {result.replaced > 0 && `${n("answerImport.replaced", result.replaced)}. `}
        {t("answerImport.savedNext")}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-5">
        {result.scores > 0 && (
          <AppLink href={`/assessments?programme=${programmeId}`} className="link inline-flex min-h-9 items-center">
            {t("assessments.title")}
          </AppLink>
        )}
        {result.values > 0 && (
          <AppLink href={`/outcomes?programme=${programmeId}`} className="link inline-flex min-h-9 items-center">
            {t("outcomes.title")}
          </AppLink>
        )}
      </p>
    </Notice>
  );
}

export function AnswerImportForm({
  action,
  programmeId,
  waves,
  versions,
  versionId: firstVersion,
  measures,
  headings,
  months,
  today,
  exampleCode,
}: {
  action: FormAction;
  programmeId: string;
  waves: { value: string; label: string }[];
  versions: ImportVersion[];
  versionId: string;
  measures: ImportMeasure[];
  /** Words that name a column, for each field. */
  headings: Record<string, string[]>;
  /** Months to choose from, newest first. */
  months: string[];
  today: string;
  exampleCode: string;
}) {
  const i18n = useI18n();
  const { t, n, pick, number, month: monthName } = i18n;
  const [wave, setWave] = useState("");
  const [versionId, setVersionId] = useState(firstVersion);
  const [chosen, setChosen] = useState<Partial<Record<AnswerField, string>>>({});
  const [shared, setShared] = useState({ date: "", month: "", source: "self_reported" });
  const [result, setResult] = useState<AnswerCheck | AnswersSaved | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const version = versions.find((v) => v.id === versionId) ?? null;
  const fields = answerFields({ version, measures });

  const match = ({ header, rows }: CsvTable, wanted: AnswerField[]) => {
    const guess = guessColumns(header, wanted.map((name) => ({ name, headings: headings[name] ?? [] })));
    const column = (field: AnswerField) => {
      const index = guess[field];
      // An empty column for the date is the same as no column.
      if (index === undefined || (isShared(field) && !rows.some((r) => r.cells[index]))) return isShared(field) ? "same" : "";
      return String(index);
    };
    setChosen(Object.fromEntries(wanted.map((field) => [field, column(field)])));
  };
  const { table, problem, read, matched, columns, example } = useCsvTable((next) => match(next, fields));

  useEffect(() => {
    if (result) panel.current?.focus();
  }, [result]);

  const label = (field: AnswerField): string => {
    if (field.startsWith("question_")) return t("instruments.questionN", { n: version?.instrument_items.find((q) => field === `question_${q.id}`)?.position ?? "" });
    if (field.startsWith("measure_")) return pick(measures.find((m) => field === `measure_${m.id}`)!, "label");
    return t(`answerImport.fields.${field as "code"}`);
  };
  const plain = (value: number) => number(value, 2, { trim: true });
  const range = (min: number, max: number) => ({ min: plain(min), max: plain(max) });
  const help = (field: AnswerField): ReactNode => {
    if (field === "code") return t("answerImport.codeHelp", { example: exampleCode });
    if (field === "date") return t("answerImport.dateHelp", { example: addDays(today, -1).split("-").map(Number).reverse().join("/") });
    if (field === "month") return t("answerImport.monthHelp", { example: monthStart(today, -1).slice(0, 7) });
    if (field === "source") return t("answerImport.sourceHelp", { self: t("options.source.self_reported"), documented: t("options.source.documented") });
    if (field === "note") return t("outcomes.evidenceHint");
    if (field === "score") return t("answerImport.numberHelp", range(version!.score_min, version!.score_max));
    const question = version?.instrument_items.find((q) => field === `question_${q.id}`);
    if (question) {
      return (
        <>
          {t("answerImport.questionHelp", { ...range(question.value_min, question.value_max), text: pick(question, "text") })} {!question.is_required && t("answerImport.questionOptional")}
        </>
      );
    }
    const { value_type: type, value_min: min, value_max: max, options } = measures.find((m) => field === `measure_${m.id}`)!;
    if (type === "codes") return t("answerImport.choicesHelp", { options: options.map((o) => o[i18n.language]).join("; ") });
    if (type === "currency") return t(min === null || min < 0 ? "answerImport.lossHelp" : "answerImport.amountHelp");
    if (min === null || max === null) return t(type === "count" ? "answerImport.wholeAny" : "answerImport.anyNumber");
    return t(type === "count" ? "answerImport.wholeHelp" : "answerImport.numberHelp", range(min, max));
  };

  const inFile = measures.filter((m) => example(chosen[`measure_${m.id}`]));
  const hasMeasure = inFile.length > 0;
  const needsMonth = inFile.some((m) => m.needs_month);
  // Month, source and note belong to business values. The template has their columns even when only scores were filled in.
  const visible = fields.filter((field) => (field === "month" ? needsMonth : field === "source" || field === "note" ? hasMeasure : true));
  const waveName = waves.find((w) => w.value === result?.wave)?.label ?? "";

  return (
    <div className="space-y-6">
      <ActionForm action={action} className="space-y-6" label={t("answerImport.title")} onDone={(done) => setResult(done.data as AnswerCheck | AnswersSaved)}>
        <input type="hidden" name="programme_id" value={programmeId} />
        <input type="hidden" name="matched" value={matched} />
        {/* A result belongs to one file, one point and one choice of columns. */}
        <div className="space-y-6" onChange={() => setResult(null)}>
          <Section title={t("answerImport.step1")}>
            <div className="grid gap-5 sm:grid-cols-2">
              <SelectField name="wave_id" label={t("assessments.point")} hint={t("answerImport.pointHint")} options={waves} placeholder={t("form.choose")} value={wave} onChange={(e) => setWave(e.target.value)} />
              <FileField name="file" accept=".csv,text/csv" label={t("import.file")} hint={t("import.fileHint")} problem={problem} onFile={read} />
              {versions.length > 1 ? (
                <SelectField
                  name="version_id"
                  label={t("assessments.version")}
                  options={versions.map((v) => ({ value: v.id, label: v.label }))}
                  value={versionId}
                  onChange={(e) => {
                    setVersionId(e.target.value);
                    if (table) match(table, answerFields({ version: versions.find((v) => v.id === e.target.value) ?? null, measures }));
                  }}
                />
              ) : (
                <input type="hidden" name="version_id" value={versionId} />
              )}
            </div>
          </Section>
          {table && (
            <Section title={t("import.step2")} lead={t("import.columnsLead")}>
              <p role="status" className="mb-4 font-semibold">
                {n("import.rowsFound", table.rows.length)}
              </p>
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((field) => {
                  const sample = example(chosen[field]);
                  return (
                    <div key={field} className="space-y-3">
                      <SelectField
                        name={`columns.${field}`}
                        label={label(field)}
                        hint={sample ? t("import.example", { value: sample }) : undefined}
                        optional={field !== "code" && !isShared(field)}
                        options={[isShared(field) ? { value: "same", label: t("answerImport.sameForAll") } : { value: "", label: t("import.notInFile") }, ...columns]}
                        value={chosen[field] ?? ""}
                        onChange={(e) => setChosen((old) => ({ ...old, [field]: e.target.value }))}
                      />
                      {field === "date" && chosen.date === "same" && (
                        <DateField name="shared.date" label={t("outcomes.askedOn")} max={today} defaultValue={shared.date} onChange={(e) => setShared({ ...shared, date: e.target.value })} />
                      )}
                      {field === "month" && chosen.month === "same" && (
                        <SelectField
                          name="shared.month"
                          label={t("outcomes.month")}
                          options={months.map((m) => ({ value: m, label: monthName(m) }))}
                          placeholder={t("form.choose")}
                          value={shared.month}
                          onChange={(e) => setShared({ ...shared, month: e.target.value })}
                        />
                      )}
                      {field === "source" && chosen.source === "same" && (
                        <SelectField
                          name="shared.source"
                          label={t("outcomes.source")}
                          options={(["self_reported", "documented"] as const).map((v) => ({ value: v, label: t(`options.source.${v}`) }))}
                          value={shared.source}
                          onChange={(e) => setShared({ ...shared, source: e.target.value })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              {!result && (
                <div className="mt-6">
                  <SubmitButton>{t("import.preview")}</SubmitButton>
                </div>
              )}
            </Section>
          )}
        </div>
        {result && (
          <div ref={panel} tabIndex={-1} className="space-y-6 outline-none">
            {result.kind === "check" ? (
              <CheckResult key={result.check} result={result} wave={waveName} label={label} measures={measures} />
            ) : (
              <SavedResult result={result} wave={waveName} programmeId={programmeId} />
            )}
          </div>
        )}
      </ActionForm>

      <Section title={t("answerImport.helpTitle")} lead={t("answerImport.helpLead")} flush>
        <DataTable
          caption={t("answerImport.helpTitle")}
          rows={fields}
          rowKey={(field) => field}
          columns={[
            { label: t("answerImport.column"), isHeading: true, cell: (field) => <span className="font-semibold">{label(field)}</span> },
            { label: t("answerImport.write"), cell: help },
          ]}
        />
      </Section>
    </div>
  );
}
