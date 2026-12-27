import { Download } from "lucide-react";
import type { Metadata } from "next";
import { AnswerImportForm } from "@/components/answer-import-form";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { ButtonLink, DataTable, EmptyState, Notice, PageHeader, Section } from "@/components/ui";
import { currentVersion } from "@/data/facts";
import { listAnswerImports } from "@/data/imports";
import { loadUsableVersions } from "@/data/measurement";
import { importAnswers } from "@/server/actions/answer-import";
import { programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { answerHeadings } from "@/server/import-labels";
import { recentMonths } from "@/server/measurement";
import { href, programmeData, readParams, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("answerImport.title") });

export default async function AnswerImportPage({ searchParams }: PageProps<"/assessments/import">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, n, pick, dateTime } = i18n;
  const { options, selected } = await selectProgramme(await readParams(searchParams));
  const header = (
    <PageHeader
      title={t("answerImport.title")}
      lead={t("answerImport.lead")}
      back={{ href: href("/assessments", { programme: selected?.id }), label: t("assessments.title") }}
      actions={
        selected &&
        !selected.archived && (
          <a href={href("/assessments/import/template", { programme: selected.id })} download className="btn btn-secondary">
            <Download aria-hidden className="size-4" />
            {t("import.template")}
          </a>
        )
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
  const data = await programmeData(selected.id);
  const [versions, history] = await Promise.all([loadUsableVersions(session.db, session.orgId, data.programme.instrument_id), listAnswerImports(session.db, session.orgId, selected.id)]);
  const waves = data.waves.filter((w) => w.is_active);
  const names = new Map(data.waves.map((w) => [w.id, pick(w, "label")]));
  const codes = [...data.people.values()].map((p) => p.participantCode).sort();
  const current = currentVersion(data)?.id;
  return (
    <>
      {header}
      {!selected.archived && <p className="-mt-3 mb-5 max-w-prose text-sm text-muted">{t("answerImport.templateHint")}</p>}
      <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id)]} />
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : codes.length === 0 ? (
        <div className="card">
          <EmptyState title={t("assessments.none")} action={<ButtonLink href={href("/participants/import", { programme: selected.id })}>{t("import.title")}</ButtonLink>} />
        </div>
      ) : (
        <AnswerImportForm
          key={selected.id}
          action={importAnswers}
          programmeId={selected.id}
          waves={waves.map((w) => ({ value: w.id, label: pick(w, "label") }))}
          versions={versions.map((v) => ({ ...v, label: t("assessments.versionName", { name: pick(v.instrument, "name"), version: v.version }) }))}
          versionId={versions.find((v) => v.id === current)?.id ?? versions[0]?.id ?? ""}
          measures={data.indicators}
          headings={answerHeadings(versions, data.indicators)}
          months={recentMonths(data.facts.today)}
          today={data.facts.today}
          exampleCode={codes[0]!}
        />
      )}
      {history.length > 0 && (
        <div className="mt-6">
          <Section title={t("import.history")} lead={t("answerImport.historyLead")} flush>
            <DataTable
              caption={t("import.history")}
              rows={history}
              rowKey={(b) => b.id}
              columns={[
                { label: t("import.file"), isHeading: true, cell: (b) => <span className="font-semibold wrap-anywhere">{b.file_name}</span> },
                { label: t("assessments.point"), cell: (b) => names.get(b.wave_id) },
                { label: t("common.date"), cell: (b) => `${dateTime(b.created_at)}, ${b.author.full_name}` },
                {
                  label: t("answerImport.result"),
                  cell: (b) =>
                    [
                      ...(b.score_count > 0 ? [n("answerImport.scores", b.score_count)] : []),
                      ...(b.value_count > 0 ? [n("answerImport.values", b.value_count)] : []),
                      ...(b.replaced_count > 0 ? [n("answerImport.replaced", b.replaced_count)] : []),
                    ].join(", "),
                },
              ]}
            />
          </Section>
        </div>
      )}
    </>
  );
}
