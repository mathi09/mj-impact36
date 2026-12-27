import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { ReportForm } from "@/components/report-form";
import { PageHeader } from "@/components/ui";
import { createReport } from "@/server/actions/reports";
import { programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { reportOptions } from "@/server/reports";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("reports.newTitle") });

export default async function NewReportPage({ searchParams }: PageProps<"/reports/new">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const header = <PageHeader title={t("reports.newTitle")} lead={t("reports.noneBody")} back={{ href: "/reports", label: t("reports.title") }} />;
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }
  const data = await programmeData(selected.id);
  const { filters } = readView(data, params);
  return (
    <div className="max-w-3xl">
      {header}
      {options.length > 1 && <FilterBar label={t("filters.programme")} fields={[programmeField(i18n, options, selected.id)]} />}
      <ReportForm
        key={selected.id}
        action={createReport}
        hidden={{ programme_id: selected.id }}
        programme={selected.name}
        {...reportOptions(i18n, data)}
        values={{
          title: "",
          language: session.active.defaultLanguage,
          cohort_id: filters.cohortId ?? "",
          comparison_wave_id: filters.comparisonWaveId,
          instrument_version_id: filters.instrumentVersionId ?? "",
          period_from: filters.period.from ?? "",
          period_to: filters.period.to ?? "",
          next_steps: "",
          limitations: "",
        }}
        submit={t("reports.create")}
        cancel="/reports"
      />
    </div>
  );
}
