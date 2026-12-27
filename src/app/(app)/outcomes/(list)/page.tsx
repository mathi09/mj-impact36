import { Download, TrendingUp, Upload } from "lucide-react";
import type { Metadata } from "next";
import { ChangeBarChart } from "@/components/charts/change-bar";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { ButtonLink, DataTable, EmptyState, Facts, Notice, PageHeader, Section } from "@/components/ui";
import type { IndicatorInfo } from "@/data/facts";
import { buildFigures, type CodeFrequency, type OutcomeComparison } from "@/domain/metrics";
import { outcomeChangeBar } from "@/domain/report/charts";
import { measureText } from "@/i18n/values";
import { cohortField, comparisonFields, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("outcomes.title") });

export default async function OutcomesPage({ searchParams }: PageProps<"/outcomes">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n, number, percent, rate, pick } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  if (!selected) {
    return (
      <>
        <PageHeader title={t("outcomes.title")} />
        <NoProgramme />
      </>
    );
  }
  const data = await programmeData(selected.id);
  const view = readView(data, params);
  const figures = buildFigures(data.facts, view.filters);
  const indicators = new Map(data.indicators.map((i) => [i.id, i]));
  const waves = new Map(data.waves.map((w) => [w.id, w]));
  const waveName = (id: string) => pick(waves.get(id)!, "label");
  const between = (waveId: string) => t("outcomes.comparedWith", { baseline: pick(view.baseline, "label"), wave: waveName(waveId) });
  const others = [...new Set([...figures.outcomes, ...figures.codes].map((x) => x.comparisonWaveId))].filter((id) => id !== view.comparison.id);
  const answered = figures.outcomeCoverage.some((c) => c.waves.some((w) => w.recorded > 0));

  const measure = (o: OutcomeComparison) => {
    const indicator = indicators.get(o.indicatorId)!;
    const text = (value: number, sign = false) => measureText(i18n, { valueType: o.valueType, unit: o.unit }, value, sign);
    const r = o.results;
    return (
      <Section key={o.indicatorId} id={o.code} title={pick(indicator, "label")} lead={between(o.comparisonWaveId)}>
        {!r ? (
          <EmptyState title={t("outcomes.noPairs")} body={t("outcomes.noPairsBody")} />
        ) : (
          <div className="space-y-5">
            <Facts
              items={[
                { label: t("outcomes.medianChange"), value: <span className="text-2xl text-navy">{text(r.medianChange, true)}</span> },
                { label: t("outcomes.paired"), value: <span>{rate(o.paired)}</span> },
                ...(o.valueType === "currency"
                  ? [
                      { label: t("outcomes.totalBefore"), value: text(r.totalBefore) },
                      { label: t("outcomes.totalAfter"), value: text(r.totalAfter) },
                    ]
                  : []),
              ]}
            />
            <ChangeBarChart chart={outcomeChangeBar(i18n, pick(indicator, "label"), r)} />
            <div className="space-y-1 text-sm text-muted">
              {o.valueType === "currency" && <p>{o.paired.numerator === 1 ? t("outcomes.totalNoteOne") : t("outcomes.totalNote", { n: number(o.paired.numerator) })}</p>}
              <p>{n("outcomes.documented", r.documented)}</p>
              {r.relative.unavailable > 0 && <p>{n("outcomes.relativeUnavailable", r.relative.unavailable)}</p>}
              {o.notComparable > 0 && <p>{n("outcomes.notComparable", o.notComparable)}</p>}
            </div>
          </div>
        )}
      </Section>
    );
  };

  const codes = (c: CodeFrequency) => {
    const indicator: IndicatorInfo = indicators.get(c.indicatorId)!;
    const later = waveName(c.comparisonWaveId);
    const cell = (side: CodeFrequency["baseline"], code: string) => {
      const count = side.counts[code] ?? 0;
      if (side.answered === 0) return "–";
      const share = (100 * count) / side.answered;
      return (
        <div className="flex items-center gap-3 md:justify-end">
          <span className="whitespace-nowrap">
            {number(count)} ({percent(share, 0)})
          </span>
          <span aria-hidden className="h-3 w-24 shrink-0 rounded-r bg-wash lg:w-32">
            <span className="block h-full rounded-r bg-mark-up" style={{ width: `${share}%` }} />
          </span>
        </div>
      );
    };
    return (
      <Section key={c.indicatorId} id={c.code} title={pick(indicator, "label")} lead={`${between(c.comparisonWaveId)}. ${t("outcomes.codesLead")}`} flush>
        <p className="px-4 pb-1 text-sm sm:px-5">
          {pick(view.baseline, "label")}: {n("outcomes.answered", c.baseline.answered)}. {later}: {n("outcomes.answered", c.comparison.answered)}.
        </p>
        {c.baseline.answered + c.comparison.answered === 0 ? (
          <EmptyState title={t("outcomes.noneRecorded")} />
        ) : (
          <DataTable
            caption={pick(indicator, "label")}
            rows={indicator.options}
            rowKey={(o) => o.code}
            columns={[
              { label: t("outcomes.choice"), isHeading: true, cell: (o) => <span className="font-semibold">{o[i18n.language]}</span> },
              { label: pick(view.baseline, "label"), numeric: true, cell: (o) => cell(c.baseline, o.code) },
              { label: later, numeric: true, cell: (o) => cell(c.comparison, o.code) },
            ]}
          />
        )}
      </Section>
    );
  };

  return (
    <>
      <PageHeader
        title={t("outcomes.title")}
        lead={t("outcomes.lead")}
        actions={
          <>
            {!data.programme.archived_at && (
              <ButtonLink href={href("/outcomes/record", { programme: selected.id, cohort: view.params.cohort })} tone="primary" icon={TrendingUp}>
                {t("outcomes.record")}
              </ButtonLink>
            )}
            {session.role !== "coach" && !data.programme.archived_at && (
              <ButtonLink href={href("/assessments/import", { programme: selected.id })} icon={Upload}>
                {t("answerImport.link")}
              </ButtonLink>
            )}
            {session.role !== "coach" && (
              <ButtonLink href={href("/outcomes/export", { programme: selected.id, cohort: view.params.cohort })} icon={Download}>
                {t("outcomes.export")}
              </ButtonLink>
            )}
          </>
        }
      />
      <FilterBar
        label={t("filters.label")}
        fields={[programmeField(i18n, options, selected.id), cohortField(i18n, data, view.params.cohort), ...comparisonFields(i18n, data, view).filter((f) => f.name === "wave")]}
      />
      {!answered ? (
        <div className="card">
          <EmptyState title={t("outcomes.noneRecorded")} body={t("outcomes.noPairsBody")} />
        </div>
      ) : (
        <div className="space-y-6">
          <Notice>
            {t("outcomes.sameBusinesses")} {others.length > 0 && t("outcomes.otherWave", { chosen: pick(view.comparison, "label"), wave: i18n.list(others.map(waveName)) })}
          </Notice>
          <div className="grid items-start gap-6 lg:grid-cols-2">{figures.outcomes.map(measure)}</div>
          {figures.codes.map(codes)}
          <Section id="coverage" title={t("outcomes.coverageTitle")} lead={`${t("assessments.coverageLead")} ${t("outcomes.coverageLead")}`} flush>
            <DataTable
              caption={t("outcomes.coverageTitle")}
              rows={figures.outcomeCoverage}
              rowKey={(c) => c.indicatorId}
              columns={[
                { label: t("outcomes.measure"), isHeading: true, cell: (c) => <span className="font-semibold">{pick(indicators.get(c.indicatorId)!, "label")}</span> },
                ...data.waves
                  .filter((w) => w.is_active)
                  .map((w) => ({
                    label: pick(w, "label"),
                    numeric: true,
                    cell: (c: (typeof figures.outcomeCoverage)[number]) => {
                      const x = c.waves.find((y) => y.waveId === w.id)!;
                      return x.recorded + x.declined === 0 ? "–" : rate(x.coverage, 0);
                    },
                  })),
              ]}
            />
          </Section>
        </div>
      )}
    </>
  );
}
