import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ReportForm } from "@/components/report-form";
import { PageHeader } from "@/components/ui";
import { loadReport } from "@/data/reports";
import { updateReport } from "@/server/actions/reports";
import { getI18n } from "@/server/i18n";
import { asId, programmeData } from "@/server/programme";
import { reportOptions } from "@/server/reports";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("reports.editTitle") });

export default async function EditReportPage({ params }: PageProps<"/reports/[id]/edit">) {
  const session = await requireManager();
  const report = await loadReport(session.db, session.orgId, asId((await params).id));
  if (!report) notFound();
  if (report.status !== "draft") redirect(`/reports/${report.id}`);
  const [data, i18n] = await Promise.all([programmeData(report.programme_id), getI18n()]);
  const { t } = i18n;
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("reports.editTitle")} lead={data.programme.name} back={{ href: `/reports/${report.id}`, label: report.title }} />
      <ReportForm
        action={updateReport}
        hidden={{ id: report.id }}
        programme={data.programme.name}
        {...reportOptions(i18n, data)}
        values={{
          title: report.title,
          language: report.language,
          cohort_id: report.cohort_id ?? "",
          comparison_wave_id: report.comparison_wave_id,
          instrument_version_id: report.instrument_version_id ?? "",
          period_from: report.period_from ?? "",
          period_to: report.period_to ?? "",
          next_steps: report.next_steps ?? "",
          limitations: report.limitations ?? "",
        }}
        submit={t("common.save")}
        cancel={`/reports/${report.id}`}
      />
    </div>
  );
}
