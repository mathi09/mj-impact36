import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { PrintButton } from "@/components/print-button";
import { ReportView } from "@/components/report-view";
import { loadShared } from "@/data/reports";
import { malaysianDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { requireRole } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("reports.report") });

/** The funder copy as it was approved. Nothing here reads a live record. */
export default async function SharedReportPage({ params }: PageProps<"/shared-reports/[id]">) {
  const session = await requireRole("viewer");
  const [shared, { t }] = await Promise.all([loadShared(session.db, session.orgId, asId((await params).id)), getI18n()]);
  if (!shared) notFound();
  return (
    <>
      <div className="no-print mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <AppLink href="/shared-reports" className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-brand hover:underline">
          <ArrowLeft aria-hidden className="size-4" />
          {t("sharedReports.title")}
        </AppLink>
        <PrintButton />
      </div>
      <ReportView report={shared.document} state={{ kind: "approved", on: malaysianDate(new Date(shared.approvedAt)) }} level={1} />
    </>
  );
}
