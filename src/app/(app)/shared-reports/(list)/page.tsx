import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/ui";
import { listShared } from "@/data/reports";
import { malaysianDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { requireRole } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("sharedReports.title") });

export default async function SharedReportsPage() {
  const session = await requireRole("viewer");
  const [reports, { t, date }] = await Promise.all([listShared(session.db, session.orgId), getI18n()]);
  return (
    <>
      <PageHeader title={t("sharedReports.title")} lead={t("sharedReports.lead")} />
      <div className="card">
        {reports.length === 0 ? (
          <EmptyState title={t("sharedReports.none")} body={t("sharedReports.noneBody")} />
        ) : (
          <ul className="divide-y divide-line">
            {reports.map((report) => (
              <li key={report.id} className="px-4 py-4 sm:px-5">
                <h2 className="text-lg font-bold" lang={report.language}>
                  <AppLink href={`/shared-reports/${report.id}`} className="link">
                    {report.title}
                  </AppLink>
                </h2>
                <p className="mt-1 text-muted">{report.programme}</p>
                <p className="text-sm text-muted">
                  {t("report.version", { n: report.version })}. {t("sharedReports.approved", { date: date(malaysianDate(new Date(report.approvedAt))) })}. {t(`options.language.${report.language}`)}.
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
