import { FilePlus2 } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { ReportStatus } from "@/components/report-status";
import { ButtonLink, DataTable, EmptyState, PageHeader } from "@/components/ui";
import { listReports } from "@/data/reports";
import { malaysianDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("reports.title") });

export default async function ReportsPage() {
  const session = await requireManager();
  const [reports, i18n] = await Promise.all([listReports(session.db, session.orgId), getI18n()]);
  const { t, n, date } = i18n;
  const create = (
    <ButtonLink href="/reports/new" tone="primary" icon={FilePlus2}>
      {t("reports.new")}
    </ButtonLink>
  );
  return (
    <>
      <PageHeader title={t("reports.title")} lead={t("reports.lead")} actions={create} />
      <div className="card">
        {reports.length === 0 ? (
          <EmptyState title={t("reports.none")} body={t("reports.noneBody")} />
        ) : (
          <DataTable
            caption={t("reports.title")}
            rows={reports}
            rowKey={(r) => r.id}
            columns={[
              {
                label: t("reports.report"),
                isHeading: true,
                cell: (r) => (
                  <>
                    <AppLink href={`/reports/${r.id}`} className="link font-semibold">
                      {r.title}
                    </AppLink>
                    <span className="block text-sm text-muted">
                      {t("report.version", { n: r.version })}. {t(`options.language.${r.language}`)}
                    </span>
                  </>
                ),
              },
              {
                label: t("reports.covers"),
                cell: (r) => (
                  <>
                    {r.programme?.name}
                    <span className="block text-sm text-muted">{r.cohort ? `${r.cohort.code} ${r.cohort.name}` : t("filters.allCohorts")}</span>
                  </>
                ),
              },
              {
                label: t("common.status"),
                cell: (r) => (
                  <>
                    <ReportStatus i18n={i18n} status={r.status} needsReview={r.needs_review} />
                    {r.shares > 0 && !r.needs_review && <span className="mt-1 block text-sm text-muted">{n("reports.shared", r.shares)}</span>}
                  </>
                ),
              },
              { label: t("reports.updated"), nowrap: true, cell: (r) => date(malaysianDate(new Date(r.lastStep))) },
            ]}
          />
        )}
      </div>
    </>
  );
}
