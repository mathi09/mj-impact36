import type { Metadata } from "next";
import { ExportForm, type ExportPreview } from "@/components/export-form";
import { ExportHistory } from "@/components/export-history";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { PageHeader, Section } from "@/components/ui";
import { listExports, loadResearchPermission } from "@/data/exports";
import { exportScope, exportTable, type ExportPurpose } from "@/domain/export";
import { buildFigures } from "@/domain/metrics";
import { exportOutcomes } from "@/server/actions/exports";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("exports.title") });

export default async function ExportPage({ searchParams }: PageProps<"/outcomes/export">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, pick } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  if (!selected) {
    return (
      <>
        <PageHeader title={t("exports.title")} />
        <NoProgramme />
      </>
    );
  }
  const data = await programmeData(selected.id);
  const { filters, cohort, baseline, comparison, version } = readView(data, { programme: params.programme, cohort: params.cohort });
  const [research, history] = await Promise.all([loadResearchPermission(session.db, session.orgId, data), listExports(session.db, session.orgId, selected.id)]);

  const preview = (purpose: ExportPurpose): ExportPreview => {
    const scope = exportScope(data.facts, research, purpose, filters.cohortId);
    return {
      people: scope.facts.enrolments.length,
      enrolled: scope.enrolled,
      leftMonitoring: scope.leftMonitoring,
      leftResearch: scope.leftResearch,
      rows: { long: exportTable(data, scope.facts, "long").length - 1, wide: scope.facts.enrolments.length },
      matched: buildFigures(scope.facts, filters).comparison.matched,
    };
  };

  return (
    <>
      <PageHeader
        title={t("exports.title")}
        lead={t("exports.lead")}
        back={{ href: href("/outcomes", { programme: selected.id, cohort: cohort?.id }), label: t("outcomes.title") }}
      />
      <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id), cohortField(i18n, data, cohort?.id)]} />
      <div className="space-y-5">
        <ExportForm
          key={`${selected.id} ${cohort?.id ?? ""}`}
          action={exportOutcomes}
          programmeId={selected.id}
          cohortId={cohort?.id}
          previews={{ monitoring: preview("monitoring"), research: preview("research") }}
          onOverview={buildFigures(data.facts, filters).comparison.matched}
          comparison={t("exports.matchedNote", { baseline: pick(baseline, "label"), comparison: pick(comparison, "label"), version: version?.version ?? "–" })}
        />
        <Section title={t("exports.history")} flush={history.length > 0}>
          <ExportHistory i18n={i18n} records={history} canResolve={session.role === "org_admin"} />
        </Section>
      </div>
    </>
  );
}
