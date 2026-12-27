import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { DialogButton } from "@/components/form";
import { pageOf, Pager } from "@/components/pager";
import { RemoveDetails } from "@/components/remove-details";
import { DataTable, EmptyState, PageHeader, Section } from "@/components/ui";
import { loadOrganisation, loadRetention, participantNames } from "@/data/settings";
import { discardImport } from "@/server/actions/import";
import { getI18n } from "@/server/i18n";
import { readParams } from "@/server/programme";
import { requireAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.retention") });

export default async function RetentionPage({ searchParams }: PageProps<"/settings/retention">) {
  const { db, orgId } = await requireAdmin();
  const [{ t, n, date, dateTime, month, number }, params, organisation, { due, later, imports }] = await Promise.all([
    getI18n(),
    readParams(searchParams),
    loadOrganisation(db, orgId),
    loadRetention(db, orgId),
  ]);
  const { rows, page, pages } = pageOf(due, params.page);
  const names = await participantNames(db, orgId, rows.map((r) => r.participant_id));
  return (
    <>
      <PageHeader
        title={t("settings.section.retention")}
        lead={t("retention.lead", { period: n("settings.months", organisation.retention_months) })}
        back={{ href: "/settings", label: t("settings.title") }}
      />
      <div className="space-y-6">
        <Section title={t("retention.due")} flush>
          {rows.length === 0 ? (
            <EmptyState title={t("retention.dueNone")} />
          ) : (
            <DataTable
              caption={t("retention.due")}
              rows={rows}
              rowKey={(r) => r.participant_id}
              columns={[
                {
                  label: t("retention.participant"),
                  isHeading: true,
                  cell: (r) => (
                    <>
                      <AppLink href={`/participants/${r.participant_id}`} className="link">
                        {names.get(r.participant_id) ?? r.code}
                      </AppLink>
                      <span className="block text-sm font-normal text-muted">{r.code}</span>
                    </>
                  ),
                },
                { label: t("retention.lastCohort"), cell: (r) => date(r.last_ended_on), nowrap: true },
                { label: t("retention.reviewOn"), cell: (r) => date(r.review_on), nowrap: true },
                { label: t("retention.remove"), cell: (r) => <RemoveDetails participantId={r.participant_id} code={r.code} /> },
              ]}
            />
          )}
          <Pager path="/settings/retention" params={{}} page={page} pages={pages} />
        </Section>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Section title={t("retention.imports")} lead={t("retention.importsLead")}>
            {imports.length === 0 ? (
              <p className="text-muted">{t("retention.importsNone")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {imports.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <AppLink href={`/participants/import/${i.id}`} className="link break-all">
                        {i.file_name}
                      </AppLink>
                      <p className="text-sm text-muted">{`${i.cohort.programme.name}, ${i.cohort.code} ${i.cohort.name}`}</p>
                      <p className="text-sm text-muted">
                        {dateTime(i.created_at)}. {t("retention.by")}: {i.author?.full_name}.
                      </p>
                    </div>
                    <DialogButton
                      action={discardImport}
                      fields={{ id: i.id }}
                      trigger={t("retention.discard")}
                      label={t("retention.discardFor", { file: i.file_name })}
                      title={t("retention.discardFor", { file: i.file_name })}
                      body={<p>{t("retention.discardBody")}</p>}
                      confirm={t("retention.discard")}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={t("retention.later")} flush={later.length > 0}>
            {later.length === 0 ? (
              <p className="text-muted">{t("retention.laterNone")}</p>
            ) : (
              <DataTable
                caption={t("retention.later")}
                rows={later}
                rowKey={(r) => r.month}
                stack={false}
                columns={[
                  { label: t("retention.month"), isHeading: true, cell: (r) => month(r.month) },
                  { label: t("retention.people"), numeric: true, cell: (r) => number(r.people) },
                ]}
              />
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
