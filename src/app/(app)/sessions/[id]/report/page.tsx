import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintRules } from "@/components/print-rules";
import { timeRange } from "@/components/session-table";
import { DataTable, Facts, PageHeader } from "@/components/ui";
import { loadSession } from "@/data/sessions";
import { malaysianDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("coaching.reportTitle") });

/** One internal page for each coaching session. Private notes are never loaded into it. */
export default async function CoachingReportPage({ params }: PageProps<"/sessions/[id]/report">) {
  const session = await requireStaff();
  const [data, i18n] = await Promise.all([loadSession(session.db, session.orgId, asId((await params).id), { withNotes: false }), getI18n()]);
  if (!data || data.kind !== "coaching") notFound();
  const { t, date, dateLong, dateTime } = i18n;
  const count = (status: string) => data.roster.filter((p) => p.status === status).length;
  const names = new Map(data.roster.map((p) => [p.enrolmentId, p.name]));
  return (
    <>
      <PageHeader title={t("coaching.reportTitle")} back={{ href: `/sessions/${data.id}`, label: data.title }} actions={<PrintButton />} />
      <article className="card print-plain space-y-6 p-4 sm:p-8">
        <PrintRules />
        <header className="border-b-2 border-navy pb-4">
          <p className="text-sm font-semibold text-muted">
            {session.active.organisationName}. {data.programme.name}
          </p>
          <h2 className="mt-1 text-xl font-bold">{data.title}</h2>
          <p className="mt-1 text-sm">{t("coaching.reportInternal")}</p>
        </header>
        <Facts
          columns={3}
          items={[
            { label: t("sessions.date"), value: dateLong(data.session_date) },
            { label: t("sessions.time"), value: timeRange(i18n, data.starts_at, data.ends_at) || t("common.notSet") },
            { label: t("participants.cohort"), value: `${data.cohort.code} ${data.cohort.name}` },
            { label: t("sessions.facilitator"), value: data.facilitatorName },
            { label: t("sessions.format"), value: t(`options.sessionFormat.${data.format}`) },
            { label: t("sessions.venue"), value: data.mode === "online" ? t("options.mode.online") : (data.venue ?? t("common.notSet")) },
          ]}
        />
        <section className="keep-together">
          <h3 className="font-bold">{t("sessions.objectives")}</h3>
          <p className="whitespace-pre-line">{data.objectives ?? t("common.notSet")}</p>
        </section>
        <section>
          <h3 className="font-bold">{t("coaching.summary")}</h3>
          <p className="whitespace-pre-line">{data.shared_summary ?? t("coaching.notSubmitted")}</p>
          {data.report_submitted_at && (
            <p className="mt-1 text-sm text-muted">{t("coaching.submittedOn", { date: dateTime(data.report_submitted_at), name: data.submitter?.full_name ?? "" })}</p>
          )}
        </section>
        <section>
          <h3 className="font-bold">{t("sessions.attendance")}</h3>
          <p>{t("sessions.summaryLine", { present: count("present"), absent: count("absent"), excused: count("excused"), unmarked: count("unmarked") })}</p>
        </section>
        <section>
          <h3 className="mb-1 font-bold">{t("coaching.reportOwners")}</h3>
          {data.followUps.length === 0 ? (
            <p>{t("coaching.noActions")}</p>
          ) : (
            <DataTable
              caption={t("coaching.reportOwners")}
              rows={data.followUps}
              rowKey={(f) => f.id}
              columns={[
                { label: t("followUps.participant"), isHeading: true, cell: (f) => <span className="font-semibold">{names.get(f.enrolment_id)}</span> },
                { label: t("followUps.action"), cell: (f) => f.action_agreed },
                { label: t("followUps.responsible"), cell: (f) => t(`options.responsible.${f.responsible}`) },
                { label: t("followUps.assignedTo"), cell: (f) => f.assigneeName },
                { label: t("followUps.dueOn"), nowrap: true, cell: (f) => date(f.due_on) },
                { label: t("common.status"), cell: (f) => t(`options.followUp.${f.status}`) },
              ]}
            />
          )}
        </section>
        <footer className="border-t border-line pt-3 text-sm text-muted">{t("coaching.reportPrepared", { date: date(malaysianDate()) })}</footer>
      </article>
    </>
  );
}
