"use client";

import { Download, FileText } from "lucide-react";
import { useState } from "react";
import type { ExportLayout, ExportPurpose } from "@/domain/export";
import type { Language } from "@/domain/options";
import { ActionForm, ChoiceField, SelectField, SubmitButton, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Facts, Section } from "./ui";

/** What the file would hold, worked out on the server for each choice. */
export interface ExportPreview {
  people: number;
  enrolled: number;
  leftMonitoring: number;
  leftResearch: number;
  rows: Record<ExportLayout, number>;
  matched: number;
}

const isFile = (data: unknown): data is { name: string; text: string } => typeof data === "object" && data !== null && "name" in data && "text" in data;

function save({ name, text }: { name: string; text: string }) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ExportForm({
  action,
  programmeId,
  cohortId,
  previews,
  onOverview,
  comparison,
}: {
  action: FormAction;
  programmeId: string;
  cohortId?: string;
  previews: Record<ExportPurpose, ExportPreview>;
  /** Matched pairs on the overview with the same selection. */
  onOverview: number;
  comparison: string;
}) {
  const { t, n, number, language } = useI18n();
  const [purpose, setPurpose] = useState<ExportPurpose>("monitoring");
  const [layout, setLayout] = useState<ExportLayout>("long");
  const preview = previews[purpose];
  const languages: { value: Language; label: string }[] = [
    { value: "en", label: t("options.language.en") },
    { value: "ms", label: t("options.language.ms") },
  ];
  return (
    <ActionForm
      action={action}
      guard={false}
      className="grid items-start gap-5 lg:grid-cols-2"
      onDone={({ data }) => {
        if (isFile(data)) save(data);
      }}
    >
      <Section title={t("exports.contents")}>
        <input type="hidden" name="programme_id" value={programmeId} />
        {cohortId && <input type="hidden" name="cohort_id" value={cohortId} />}
        <div className="space-y-5">
          <ChoiceField
            name="purpose"
            label={t("exports.purpose")}
            defaultValue={purpose}
            onChange={(value) => setPurpose(value as ExportPurpose)}
            options={[
              { value: "monitoring", label: t("options.exportPurpose.monitoring"), hint: t("exports.purposeMonitoring") },
              { value: "research", label: t("options.exportPurpose.research"), hint: t("exports.purposeResearch") },
            ]}
          />
          <ChoiceField
            name="layout"
            label={t("exports.layout")}
            defaultValue={layout}
            onChange={(value) => setLayout(value as ExportLayout)}
            options={[
              { value: "long", label: t("options.layout.long"), hint: t("exports.layoutLong") },
              { value: "wide", label: t("options.layout.wide"), hint: t("exports.layoutWide") },
            ]}
          />
          <SelectField name="language" label={t("exports.language")} options={languages} defaultValue={language} />
        </div>
      </Section>
      <Section title={t("exports.preview")}>
        <div aria-live="polite" className="space-y-4">
          <Facts
            columns={2}
            items={[
              { label: t("exports.included"), value: t("exports.includedOf", { n: number(preview.people), total: number(preview.enrolled) }) },
              { label: t("exports.rows"), value: number(preview.rows[layout]) },
            ]}
          />
          <Facts
            columns={1}
            items={[
              {
                label: t("exports.matchedInFile"),
                value: (
                  <>
                    {number(preview.matched)}
                    <span className="block text-sm font-normal text-muted">{comparison}</span>
                    <span className="block text-sm font-normal text-muted">
                      {preview.matched === onOverview
                        ? t("exports.sameAsDashboard")
                        : n("exports.differsFromDashboard", onOverview - preview.matched, { dashboard: number(onOverview) })}
                    </span>
                  </>
                ),
              },
            ]}
          />
          {(preview.leftMonitoring > 0 || preview.leftResearch > 0) && (
            <ul className="list-disc space-y-1 pl-5">
              {preview.leftMonitoring > 0 && <li>{n("exports.leftMonitoring", preview.leftMonitoring)}</li>}
              {preview.leftResearch > 0 && <li>{n("exports.leftResearch", preview.leftResearch)}</li>}
            </ul>
          )}
        </div>
        <div className="mt-5 space-y-3 border-t border-line pt-4 text-sm text-muted">
          <p>{t("exports.leavesOut")}</p>
          <p>{t("exports.recognise")}</p>
          {purpose === "research" && <p>{t("exports.ethics")}</p>}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <SubmitButton name="file" value="data" disabled={preview.people === 0}>
            <Download aria-hidden className="size-4" />
            {t("exports.download")}
          </SubmitButton>
          <SubmitButton name="file" value="dictionary" tone="secondary">
            <FileText aria-hidden className="size-4" />
            {t("exports.dictionary")}
          </SubmitButton>
        </div>
        <p className="mt-3 text-sm text-muted">{preview.people === 0 ? t("exports.empty") : t("exports.dictionaryNote")}</p>
      </Section>
    </ActionForm>
  );
}
