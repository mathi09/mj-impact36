import { Pencil } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app-link";
import { ActionButton, ActionForm, DialogButton, SelectField, SubmitButton, TextAreaField } from "@/components/form";
import { PrintButton } from "@/components/print-button";
import { ReportStatus } from "@/components/report-status";
import { ReportView } from "@/components/report-view";
import { Badge, ButtonLink, Notice, PageHeader, Section, TabLinks } from "@/components/ui";
import { findCloseReports, liveReport, loadReport } from "@/data/reports";
import { loadStaff } from "@/data/staff";
import { malaysianDate } from "@/domain/dates";
import { canonical } from "@/domain/report/document";
import { approveReport, newReportVersion, resolveReview, returnReport, revokeReport, shareReport, stopSharing, submitReport } from "@/server/actions/reports";
import { getI18n } from "@/server/i18n";
import { asId, href, readParams } from "@/server/programme";
import { reportOrganisation } from "@/server/reports";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("reports.report") });

export default async function ReportPage({ params, searchParams }: PageProps<"/reports/[id]">) {
  const session = await requireManager();
  const [{ id: rawId }, query] = await Promise.all([params, readParams(searchParams)]);
  const report = await loadReport(session.db, session.orgId, asId(rawId));
  if (!report) notFound();
  const organisation = reportOrganisation(session.active);
  const [live, staff, i18n] = await Promise.all([liveReport(session.db, session.orgId, organisation, report), loadStaff(session.db, session.orgId), getI18n()]);
  const { t, dateTime, date } = i18n;
  const { id, status, stored, shares, versions } = report;
  const isAdmin = session.role === "org_admin";
  const external = query.copy === "funder";
  const copies = stored ?? live;
  const day = (at: string | null) => (at ? date(malaysianDate(new Date(at))) : "");
  const outdated = status === "approved" && stored !== null && canonical(stored.internal.figures) !== canonical(live.internal.figures);
  const close =
    status === "in_review" && isAdmin
      ? await findCloseReports(
          session.db,
          session.orgId,
          report,
          live.members.filter((m) => m.is_matched).map((m) => m.enrolment_id),
          organisation.minGroupSize,
        )
      : [];
  const own = report.submitted_by === session.userId;
  const needsSecond = own && session.active.secondApprover;
  const openDraft = versions.find((v) => v.status === "draft" || v.status === "in_review");
  const viewers = staff.filter((s) => s.role === "viewer" && s.active);
  const free = viewers.filter((v) => !shares.some((s) => s.viewerId === v.userId));

  const nextVersion =
    status !== "approved" && status !== "revoked" ? null : openDraft ? (
      <ButtonLink href={`/reports/${openDraft.id}`}>
        {t("report.version", { n: openDraft.version })}: {t(`options.reportStatus.${openDraft.status}`)}
      </ButtonLink>
    ) : (
      <ActionButton small={false} action={newReportVersion} fields={{ id }}>
        {t("reports.newVersion")}
      </ActionButton>
    );
  const revoke = isAdmin && status === "approved" && (
    <DialogButton small={false} tone="danger" action={revokeReport} fields={{ id }} trigger={t("reports.revoke")} title={t("reports.revokeTitle")} body={t("reports.revokeBody")} confirm={t("reports.revoke")}>
      <TextAreaField name="note" label={t("common.reason")} maxLength={1000} rows={3} />
    </DialogButton>
  );

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={report.title}
          back={{ href: "/reports", label: t("reports.title") }}
          badge={
            <>
              <ReportStatus i18n={i18n} status={status} needsReview={report.needs_review} />
              <Badge>{t("report.version", { n: report.version })}</Badge>
            </>
          }
          actions={
            <>
              {status === "draft" && (
                <ButtonLink href={`/reports/${id}/edit`} icon={Pencil}>
                  {t("common.edit")}
                </ButtonLink>
              )}
              <PrintButton />
            </>
          }
        />
      </div>
      <div className="no-print mb-6 grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {query.changed && status === "in_review" && <Notice tone="warn">{t("errors.db.report_data_changed")}</Notice>}
          {status === "draft" && (
            <Step title={t("reports.step")}>
              {report.returned_note && <p>{t("reports.returnedBody", { note: report.returned_note })}</p>}
              <p>{t("reports.draftBody")}</p>
              <ActionButton small={false} tone="primary" action={submitReport} fields={{ id }}>
                {t("reports.submit")}
              </ActionButton>
            </Step>
          )}
          {status === "in_review" && (
            <Step title={t("reports.step")}>
              <p>{t(isAdmin && !needsSecond ? "reports.checkBody" : "reports.waiting")}</p>
              {close.map((other) => (
                <Notice key={other.id} tone="warn">
                  {t("reports.closeTo", { title: other.title, version: other.version, n: other.n })}
                </Notice>
              ))}
              {isAdmin && own && (needsSecond ? <Notice>{t("reports.needsSecond")}</Notice> : <p className="text-sm text-muted">{t("reports.ownDraft")}</p>)}
              {isAdmin && (
                <div className="flex flex-wrap gap-3">
                  {!needsSecond && (
                    <DialogButton
                      small={false}
                      tone="primary"
                      action={approveReport}
                      fields={{ id, hash: live.hash }}
                      trigger={t("reports.approve")}
                      title={t("reports.approveTitle")}
                      body={t("reports.approveBody")}
                      confirm={t("reports.approve")}
                    />
                  )}
                  <DialogButton small={false} action={returnReport} fields={{ id }} trigger={t("reports.return")} title={t("reports.returnTitle")} confirm={t("reports.return")}>
                    <TextAreaField name="note" label={t("reports.returnNote")} maxLength={1000} rows={3} />
                  </DialogButton>
                </div>
              )}
            </Step>
          )}
          {status === "approved" && report.needs_review && (
            <Notice tone="warn" title={t("reports.reviewTitle")}>
              <div className="space-y-3">
                <p>{t("reports.reviewBody")}</p>
                {isAdmin ? (
                  <div className="flex flex-wrap gap-3">
                    {revoke}
                    <DialogButton small={false} action={resolveReview} fields={{ id }} trigger={t("reports.resolve")} title={t("reports.resolveTitle")} body={t("reports.resolveBody")} confirm={t("reports.resolve")}>
                      <TextAreaField name="note" label={t("reports.resolveNote")} maxLength={1000} rows={3} />
                    </DialogButton>
                  </div>
                ) : (
                  <p>{t("reports.reviewWait")}</p>
                )}
              </div>
            </Notice>
          )}
          {status === "approved" && (
            <Step title={t("options.reportStatus.approved")}>
              <p>{t("reports.approvedBody", { name: report.approver?.full_name ?? "", date: dateTime(report.approved_at!) })}</p>
              {report.resolution_note && !report.needs_review && report.resolved_at && (
                <p>{t("reports.resolvedBody", { name: report.resolver?.full_name ?? "", date: dateTime(report.resolved_at), note: report.resolution_note })}</p>
              )}
              {outdated && <Notice>{t("reports.newerData")}</Notice>}
              <div className="flex flex-wrap items-start gap-3">
                {nextVersion}
                {!report.needs_review && revoke}
              </div>
            </Step>
          )}
          {status === "revoked" && (
            <Step title={t("options.reportStatus.revoked")}>
              <p>{t("reports.revokedBody", { name: report.revoker?.full_name ?? "", date: dateTime(report.revoked_at!), reason: report.revoke_reason ?? "" })}</p>
              {nextVersion}
            </Step>
          )}
          {stored && !stored.intact && <Notice tone="danger">{t("reports.notIntact")}</Notice>}
        </div>
        <div className="space-y-4">
          {status === "approved" && (
            <Section id="sharing" title={t("reports.share")} lead={t("reports.shareLead")}>
              {shares.length === 0 ? (
                <p>{t("reports.notShared")}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {shares.map((share) => (
                    <li key={share.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
                      <span>{t("reports.sharedOn", { name: share.name, date: day(share.since) })}</span>
                      {isAdmin && (
                        <ActionButton action={stopSharing} fields={{ id: share.id }}>
                          {t("reports.stopSharing", { name: share.name })}
                        </ActionButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {isAdmin && !report.needs_review && (
                <div className="mt-4">
                  {free.length > 0 ? (
                    <ActionForm action={shareReport} guard={false} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={id} />
                      <SelectField name="viewer_id" label={t("reports.shareWith")} options={free.map((v) => ({ value: v.userId, label: v.name }))} className="min-w-0 grow basis-48" />
                      <SubmitButton>{t("reports.shareButton")}</SubmitButton>
                    </ActionForm>
                  ) : (
                    <p className="text-sm text-muted">{t(viewers.length === 0 ? "reports.noViewers" : "reports.allShared")}</p>
                  )}
                </div>
              )}
            </Section>
          )}
          {versions.length > 1 && (
            <Section id="versions" title={t("reports.versions")}>
              <ul className="space-y-2">
                {versions.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-3">
                    {v.id === id ? (
                      <span className="font-semibold" aria-current="page">
                        {t("report.version", { n: v.version })}
                      </span>
                    ) : (
                      <AppLink href={`/reports/${v.id}`} className="link">
                        {t("report.version", { n: v.version })}
                      </AppLink>
                    )}
                    <ReportStatus i18n={i18n} status={v.status} />
                    <span className="text-sm text-muted">{day(v.approved_at ?? v.created_at)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
      <TabLinks
        label={t("reports.copies")}
        even
        keepScroll
        tabs={[
          { href: `/reports/${id}`, label: t("report.internal"), active: !external },
          { href: href(`/reports/${id}`, { copy: "funder" }), label: t("report.external"), active: external },
        ]}
      />
      <ReportView
        report={external ? copies.external : copies.internal}
        state={status === "approved" ? { kind: "approved", on: malaysianDate(new Date(report.approved_at!)) } : status === "revoked" ? { kind: "withdrawn", on: malaysianDate(new Date(report.revoked_at!)) } : { kind: "draft" }}
      />
      {stored?.intact && <p className="no-print mx-auto mt-3 max-w-4xl text-sm text-muted">{t("reports.intact")}</p>}
    </>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title}>
      <div className="space-y-3">{children}</div>
    </Section>
  );
}
