import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app-link";
import { PairedTable } from "@/components/charts/paired-table";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { PrintButton } from "@/components/print-button";
import { PrintRules } from "@/components/print-rules";
import { Badge, DataTable, Notice, PageHeader, Section } from "@/components/ui";
import { listProgrammeCards } from "@/data/programmes";
import { malaysianDate } from "@/domain/dates";
import { compareOutcomes, compareReach, compareScores, fullestOutcomeWave, groupByProgramme, groupByYear, laterWaves } from "@/domain/metrics/across";
import { meansChart } from "@/domain/report/charts";
import { measureText } from "@/i18n/values";
import { getI18n } from "@/server/i18n";
import { href, manyProgrammes, readParams } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("compare.title") });

const LIMIT = 12;

/** Programmes or years side by side, for managers. Nothing is stored and nothing can be shared with a funder from here. */
export default async function ComparePage({ searchParams }: PageProps<"/programmes/compare">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, n, number, percent, rate, date, pick, list } = i18n;
  const back = { href: "/programmes", label: t("programmes.title") };
  const all = (await listProgrammeCards(session.db, session.orgId)).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  if (all.length === 0) {
    return (
      <>
        <PageHeader title={t("compare.title")} back={back} />
        <NoProgramme />
      </>
    );
  }

  const params = await readParams(searchParams);
  const asked = [(await searchParams).p ?? []].flat();
  if (asked.some((id) => !all.some((p) => p.id === id))) notFound();
  const wanted = asked.length > 0 ? all.filter((p) => asked.includes(p.id)) : all;
  const shown = wanted.slice(0, LIMIT).reverse();
  const loaded = await manyProgrammes(shown.map((p) => p.id));

  const byYear = params.by === "year";
  const source = loaded.map((d) => ({ key: d.programme.id, facts: d.facts }));
  const groups = byYear ? groupByYear(source) : groupByProgramme(source);
  const waves = laterWaves(groups);
  const find = (code: string | undefined) => waves.find((w) => w.code === code)?.code;
  const wave = find(params.wave) ?? waves[0]?.code ?? "post";
  const valuesWave = find(params.values) ?? fullestOutcomeWave(groups) ?? wave;
  // An organisation can rename a measurement point. The newest programme decides.
  const waveNames = new Map(loaded.flatMap((d) => d.waves).map((w) => [w.code, pick(w, "label")]));
  const waveOptions = waves.map((w) => ({ value: w.code, label: waveNames.get(w.code)! }));

  const versions = new Map(loaded.flatMap((d) => d.versions).map((v) => [v.id, v]));
  const versionName = (id: string) => t("assessments.versionName", { name: pick(versions.get(id)!.instrument, "name"), version: versions.get(id)!.version });
  const scores = compareScores(groups, wave).sort((a, b) => versionName(a.versionId).localeCompare(versionName(b.versionId)));
  const outcomes = compareOutcomes(groups, valuesWave).filter((i) => i.rows.some((r) => r.outcome.results));
  const indicators = new Map(loaded.flatMap((d) => d.indicators).map((i) => [i.id, i]));

  const programmes = new Map(shown.map((p) => [p.id, p]));
  const name = (key: string) => {
    const p = programmes.get(key);
    return p ? `${p.code} ${p.name}` : key;
  };
  const inYear = (year: string) => loaded.filter((d) => d.cohorts.some((c) => c.starts_on.startsWith(year))).map((d) => d.programme.code);
  const heading = (key: string, link?: string): ReactNode => {
    const p = programmes.get(key);
    return (
      <>
        <span className="font-semibold">
          {link ? (
            <AppLink href={link} className="link">
              {name(key)}
            </AppLink>
          ) : (
            name(key)
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-2 text-sm font-normal text-muted">
          {p ? t("common.fromTo", { from: date(p.startsOn), to: date(p.endsOn) }) : list(inYear(key))}
          {p?.archived && <Badge>{t("programmes.archived")}</Badge>}
        </span>
      </>
    );
  };
  const first = t(byYear ? "compare.year" : "filters.programme");
  const without = groups.filter((g) => !scores.some((s) => s.rows.some((r) => r.key === g.key))).map((g) => name(g.key));
  const min = session.active.minGroupSize;

  return (
    <>
      <PrintRules />
      <PageHeader
        title={t("compare.title")}
        back={back}
        lead={
          <>
            {t("compare.lead")}
            <span className="block text-sm">{t("compare.asOf", { organisation: session.active.organisationName, date: date(malaysianDate()) })}</span>
          </>
        }
        actions={<PrintButton />}
      />
      <FilterBar
        label={t("filters.label")}
        fields={[
          {
            name: "by",
            label: t("compare.by"),
            value: byYear ? "year" : "",
            options: [
              { value: "", label: t("compare.byProgramme") },
              { value: "year", label: t("compare.byYear") },
            ],
          },
          { name: "wave", label: t("compare.wave"), value: wave, options: waveOptions },
          { name: "values", label: t("compare.values"), value: valuesWave, options: waveOptions },
        ]}
      />
      {all.length > 1 && (
        <details className="no-print -mt-3 mb-6">
          <summary className="link inline-flex min-h-11 cursor-pointer items-center">{n("compare.choose", shown.length)}</summary>
          <form action="/programmes/compare" className="card mt-1 p-4 sm:p-5">
            {(["by", "wave", "values"] as const).map((key) => params[key] && <input key={key} type="hidden" name={key} value={params[key]} />)}
            <fieldset>
              <legend className="mb-1 font-bold">{t("compare.chooseTitle")}</legend>
              <div className="grid gap-x-6 sm:grid-cols-2">
                {all.map((p) => (
                  <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                    <input type="checkbox" name="p" value={p.id} defaultChecked={programmes.has(p.id)} className="size-5 shrink-0 accent-brand" />
                    <span>
                      {p.code} {p.name}
                      {p.archived && ` (${t("filters.archived")})`}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className="btn btn-secondary mt-3">
              {t("compare.show")}
            </button>
          </form>
        </details>
      )}

      <div className="space-y-6">
        <Notice tone="info">{t("compare.internal")}</Notice>
        {wanted.length > LIMIT && <Notice tone="warn">{t("compare.limit", { max: LIMIT, total: number(wanted.length) })}</Notice>}
        {groups.length < 2 && <Notice tone="info">{t("compare.single")}</Notice>}

        <Section id="reach" title={t("compare.reach")} flush>
          <DataTable
            caption={t("compare.reach")}
            rows={compareReach(groups)}
            rowKey={(r) => r.key}
            columns={[
              { label: first, isHeading: true, cell: (r) => heading(r.key, byYear ? undefined : href("/overview", { programme: r.key })) },
              { label: t("overview.enrolled"), numeric: true, cell: (r) => number(r.enrolled) },
              { label: t("report.eligible"), numeric: true, cell: (r) => number(r.eligible) },
              { label: t("compare.training"), numeric: true, cell: (r) => number(r.training) },
              { label: t("overview.attendedTraining"), numeric: true, cell: (r) => (r.training > 0 ? rate(r.attendedTraining) : "–") },
              { label: t("overview.attendanceRate"), numeric: true, cell: (r) => (r.attendanceRate.denominator > 0 ? rate(r.attendanceRate) : "–") },
            ]}
          />
        </Section>

        {scores.map(({ versionId, rows }) => {
          const v = versions.get(versionId)!;
          const title = versionName(versionId);
          const plain = (value: number) => number(value, 2, { trim: true });
          const range = t("assessments.scoreHint", { min: plain(v.score_min), max: plain(v.score_max), unit: pick(v, "unit"), direction: t(`options.direction.${v.direction}`) });
          const means = rows.flatMap(({ key, comparison: { matched, results: r } }) => (r ? [{ label: name(key), n: matched, pre: r.preMean, post: r.postMean, gain: r.gainMean }] : []));
          return (
            <Section key={versionId} id={`scores-${versionId}`} title={title} lead={t("compare.scoresLead", { range, wave: waveNames.get(wave)! })} flush>
              {means.length > 0 && (
                <div className="px-4 pb-4 sm:px-5">
                  <PairedTable chart={meansChart(i18n, means, { min: v.score_min, max: v.score_max, direction: v.direction })} caption={title} />
                </div>
              )}
              <DataTable
                caption={title}
                rows={rows}
                rowKey={(r) => r.key}
                columns={[
                  {
                    label: first,
                    isHeading: true,
                    cell: (r) => heading(r.key, byYear ? undefined : href("/overview", { programme: r.key, wave: wave === "post" ? undefined : wave, version: versionId })),
                  },
                  {
                    label: t("overview.coverage"),
                    numeric: true,
                    cell: ({ comparison: c }) => (
                      <>
                        {rate(c.coverage)}
                        {c.versionMismatch > 0 && <span className="block text-sm text-muted">{n("compare.otherVersion", c.versionMismatch)}</span>}
                        {c.matched > 0 && c.matched < min && (
                          <span className="mt-1 block">
                            <Badge tone="warn">{t("compare.fewer", { min })}</Badge>
                          </span>
                        )}
                      </>
                    ),
                  },
                  { label: t("report.medianGain"), numeric: true, cell: ({ comparison: { results: r } }) => (r ? number(r.gainMedian, 2, { sign: true, trim: true }) : t("overview.noPairs")) },
                  {
                    label: t("options.change.improved"),
                    numeric: true,
                    cell: ({ comparison: { matched, results: r } }) =>
                      r ? t("common.ofWithPercent", { n: number(r.improved), total: number(matched), percent: percent((100 * r.improved) / matched) }) : "–",
                  },
                  { label: t("options.change.unchanged"), numeric: true, cell: ({ comparison: { results: r } }) => (r ? number(r.unchanged) : "–") },
                  { label: t("options.change.declined"), numeric: true, cell: ({ comparison: { results: r } }) => (r ? number(r.declined) : "–") },
                ]}
              />
            </Section>
          );
        })}
        {scores.length === 0 && (
          <Section id="scores" title={t("overview.chartTitle")}>
            <p className="text-muted">{t("compare.noScores")}</p>
          </Section>
        )}
        {scores.length > 0 && without.length > 0 && <p className="text-muted">{t("compare.without", { names: list(without) })}</p>}

        <Section id="values" title={t("compare.valuesTitle")} lead={outcomes.length > 0 ? t("compare.valuesLead", { wave: waveNames.get(valuesWave)! }) : undefined} flush={outcomes.length > 0}>
          {outcomes.length === 0 ? (
            <p className="text-muted">{t("compare.valuesNone")}</p>
          ) : (
            <DataTable
              caption={t("compare.valuesTitle")}
              rows={groups}
              rowKey={(g) => g.key}
              columns={[
                { label: first, isHeading: true, cell: (g) => heading(g.key) },
                ...outcomes.map(({ indicator, rows }) => ({
                  label: pick(indicators.get(indicator.id)!, "label"),
                  numeric: true,
                  cell: (g: { key: string }) => {
                    const { results, paired } = rows.find((r) => r.key === g.key)!.outcome;
                    if (!results) return "–";
                    return (
                      <>
                        <span className="font-semibold">{measureText(i18n, indicator, results.medianChange, true)}</span>
                        <span className="block text-sm text-muted">{n("compare.businesses", paired.numerator)}</span>
                      </>
                    );
                  },
                })),
              ]}
            />
          )}
        </Section>

        <Section id="read" title={t("compare.readTitle")}>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>{t("compare.readCause")}</li>
            <li>{t("compare.readVersion")}</li>
            <li>{t("compare.readMatched")}</li>
            <li>{t("compare.readTwice")}</li>
            {byYear && <li>{t("compare.readYear")}</li>}
          </ul>
        </Section>
      </div>
    </>
  );
}
