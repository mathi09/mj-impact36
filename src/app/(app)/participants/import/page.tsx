import { Download } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { FilterBar } from "@/components/filter-bar";
import { ImportForm } from "@/components/import-form";
import { NoProgramme } from "@/components/no-programme";
import { ButtonLink, DataTable, EmptyState, Notice, PageHeader, Section } from "@/components/ui";
import { listImports } from "@/data/imports";
import { previewImport } from "@/server/actions/import";
import { programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { FIELD_LABELS } from "@/server/import-labels";
import { href, programmeCohorts, readParams, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("import.title") });

export default async function ImportPage({ searchParams }: PageProps<"/participants/import">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, dateTime } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const header = (
    <PageHeader
      title={t("import.title")}
      lead={t("import.lead")}
      back={{ href: href("/participants", { programme: selected?.id }), label: t("participants.title") }}
      actions={
        <a href="/participants/import/template" download className="btn btn-secondary">
          <Download aria-hidden className="size-4" />
          {t("import.template")}
        </a>
      }
    />
  );
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }
  const [{ cohorts, cohort }, history] = await Promise.all([programmeCohorts(selected.id, params.cohort), listImports(session.db, session.orgId, selected.id)]);
  const open = cohorts.filter((c) => !c.archived_at);
  return (
    <>
      {header}
      <p className="-mt-3 mb-5 text-sm text-muted">{t("import.templateHint")}</p>
      <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id)]} />
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : open.length === 0 ? (
        <div className="card">
          <EmptyState title={t("programmes.noCohorts")} action={<ButtonLink href={`/programmes/${selected.id}`}>{selected.name}</ButtonLink>} />
        </div>
      ) : (
        <ImportForm
          key={selected.id}
          action={previewImport}
          cohorts={open.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))}
          cohortId={open.some((c) => c.id === cohort?.id) ? cohort?.id : undefined}
          labels={FIELD_LABELS}
        />
      )}
      {history.length > 0 && (
        <div className="mt-6">
          <Section title={t("import.history")} flush>
            <DataTable
              caption={t("import.history")}
              rows={history}
              rowKey={(b) => b.id}
              columns={[
                {
                  label: t("import.file"),
                  isHeading: true,
                  cell: (b) => (
                    <AppLink href={`/participants/import/${b.id}`} className="link">
                      {b.file_name}
                    </AppLink>
                  ),
                },
                { label: t("participants.cohort"), nowrap: true, cell: (b) => b.cohort.code },
                { label: t("common.date"), cell: (b) => `${dateTime(b.created_at)}, ${b.author.full_name}` },
                {
                  label: t("common.status"),
                  cell: (b) =>
                    b.status === "committed"
                      ? t("import.resultLine", { created: b.created_count, linked: b.linked_count, skipped: b.skipped_count, errors: b.error_count })
                      : t(b.status === "discarded" ? "import.statusDiscarded" : "import.statusPreview"),
                },
              ]}
            />
          </Section>
        </div>
      )}
    </>
  );
}
