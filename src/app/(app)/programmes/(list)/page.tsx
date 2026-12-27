import { Columns2, Plus } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { NoProgramme } from "@/components/no-programme";
import { Badge, ButtonLink, DataTable, PageHeader } from "@/components/ui";
import { listProgrammeCards } from "@/data/programmes";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("programmes.title") });

export default async function ProgrammesPage() {
  const session = await requireManager();
  const { t, date, number } = await getI18n();
  const programmes = await listProgrammeCards(session.db, session.orgId);
  if (programmes.length === 0) {
    return (
      <>
        <PageHeader title={t("programmes.title")} lead={t("programmes.lead")} />
        <NoProgramme />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={t("programmes.title")}
        lead={t("programmes.lead")}
        actions={
          <>
            <ButtonLink href="/programmes/compare" icon={Columns2}>
              {t("compare.title")}
            </ButtonLink>
            {session.role === "org_admin" && (
              <ButtonLink href="/programmes/new" tone="primary" icon={Plus}>
                {t("programmes.new")}
              </ButtonLink>
            )}
          </>
        }
      />
      <div className="card">
        <DataTable
          caption={t("programmes.title")}
          rows={programmes}
          rowKey={(p) => p.id}
          columns={[
            {
              label: t("filters.programme"),
              isHeading: true,
              cell: (p) => (
                <>
                  <AppLink href={`/programmes/${p.id}`} className="link text-base">
                    {p.name}
                  </AppLink>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                    {p.code}
                    {p.archived && <Badge>{t("programmes.archived")}</Badge>}
                  </span>
                </>
              ),
            },
            { label: t("programmes.dates"), cell: (p) => t("common.fromTo", { from: date(p.startsOn), to: date(p.endsOn) }) },
            { label: t("programmes.owner"), cell: (p) => p.owner ?? t("common.notSet") },
            { label: t("programmes.cohorts"), numeric: true, cell: (p) => number(p.cohorts) },
            {
              label: t("programmes.enrolled"),
              numeric: true,
              cell: (p) => (p.target ? t("programmes.enrolledOfTarget", { n: number(p.enrolled), total: number(p.target) }) : number(p.enrolled)),
            },
          ]}
        />
      </div>
    </>
  );
}
