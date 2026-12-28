import { Columns2, FileText } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { Change } from "@/components/change";
import { ChangeBarChart } from "@/components/charts/change-bar";
import { PairedTable } from "@/components/charts/paired-table";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { Stat } from "@/components/stat";
import { Badge, ButtonLink, DataTable, EmptyState, Facts, Notice, PageHeader, Section, TabLinks } from "@/components/ui";
import { listFollowUps } from "@/data/sessions";
import { daysBetween } from "@/domain/dates";
import { buildFigures, GROUP_DIMENSIONS, highestReachableBaseline, type GroupDimension, type Selection } from "@/domain/metrics";
import { pairedChart, scoreChangeBar } from "@/domain/report/charts";
import { groupLabel } from "@/i18n/values";
import { cohortField, comparisonFields, periodFields, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("overview.title") });

const URGENT = 5;

export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, n, number, percent, rate, date, pick } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  if (!selected) {
    return (
      <>
        <PageHeader title={t("overview.title")} />
        <NoProgramme />
      </>
    );
  }

  const data = await programmeData(selected.id);
  const view = readView(data, params);
  const { facts } = data;
  const urgent = await listFollowUps(session.db, session.orgId, { programmeId: selected.id, cohortId: view.cohort?.id, today: facts.today });
  const figures = buildFigures(facts, view.filters);
  const { comparison: c, attendance, followUps, waves } = figures;
  const { results } = c;
  const { version } = view;
  const scale = version ? { min: version.score_min, max: version.score_max, direction: version.direction } : null;
  const open = !data.programme.archived_at;

  const people = (show?: Selection, more: Record<string, string> = {}) => href("/participants", { ...view.params, show, ...more });
  const coaching = (group?: string) => href("/coaching", { programme: view.params.programme, cohort: view.params.cohort, tab: "follow-ups", group });
  const byWave = new Map(data.waves.map((w) => [w.id, w]));
  const labels = { baseline: pick(view.baseline, "label"), comparison: pick(view.comparison, "label") };
  const goal = view.cohort ? view.cohort.target_enrolment : data.programme.target_enrolment;
  const plain = (value: number) => number(value, 2, { trim: true });
  const unit = version ? pick(version, "unit") : "";
  const dimension: GroupDimension = GROUP_DIMENSIONS.find((d) => d === params.by) ?? "cohort";
  const groups = figures.breakdowns.find((b) => b.dimension === dimension)!.groups;
  const cohorts = new Map(data.cohorts.map((x) => [x.id, x]));

  const known = [
    c.matched > 0 && t("overview.supportMatched", { n: number(c.matched), total: number(c.eligible) }),
    results && t("overview.supportGain", { pre: number(results.preMean, 2), post: number(results.postMean, 2), gain: number(results.gainMean, 2, { sign: true }) }),
    attendance.sessions.training > 0 && t("overview.supportAttendance", { rate: rate(attendance.attendedTraining) }),
    ...figures.outcomes
      .filter((o) => o.results)
      .map((o) =>
        t("overview.supportSales", {
          indicator: pick(data.indicators.find((i) => i.id === o.indicatorId)!, "label"),
          n: number(o.paired.numerator),
          total: number(o.paired.denominator),
        }),
      ),
  ].filter((line) => typeof line === "string");
  const unknown = [
    c.preOnly > 0 && { text: n("overview.unknownPost", c.preOnly), link: people("pre_only") },
    c.postOnly > 0 && { text: n("overview.unknownPre", c.postOnly), link: people("post_only") },
    c.neither > 0 && { text: n("overview.unknownNeither", c.neither), link: people("neither") },
    c.versionMismatch > 0 && { text: n("overview.unknownVersion", c.versionMismatch), link: people("version_mismatch") },
    ...waves.coverage
      .filter((w) => byWave.get(w.waveId)!.kind === "follow_up")
      .flatMap((w) => {
        const wave = pick(byWave.get(w.waveId)!, "label");
        return [
          w.missing > 0 && { text: n("overview.unknownWave", w.missing, { wave }), link: people("wave_missing", { due: w.code }) },
          w.notYetDue > 0 && { text: n("overview.unknownNotDue", w.notYetDue, { wave }), link: null },
        ];
      }),
    c.excluded.total > 0 && { text: n("overview.unknownExcluded", c.excluded.total), link: people("excluded") },
    c.matched > 0 && c.matched < session.active.minGroupSize && { text: t("overview.unknownSmall", { min: session.active.minGroupSize }), link: null },
  ].filter((line) => typeof line === "object");

  return (
    <>
      <PageHeader
        title={t("overview.title")}
        lead={`${data.programme.name}, ${t("common.fromTo", { from: date(data.programme.starts_on), to: date(data.programme.ends_on) })}`}
        actions={
          <>
            {options.length > 1 && (
              <ButtonLink href="/programmes/compare" icon={Columns2}>
                {t("compare.title")}
              </ButtonLink>
            )}
            <ButtonLink href={href("/reports/new", view.params)} tone="primary" icon={FileText}>
              {t("overview.createReport")}
            </ButtonLink>
          </>
        }
      />
      <FilterBar
        label={t("filters.label")}
        fields={[programmeField(i18n, options, selected.id), cohortField(i18n, data, view.params.cohort), ...comparisonFields(i18n, data, view), ...periodFields(i18n, view)]}
      />
      {(view.params.from || view.params.to) && <p className="-mt-3 mb-6 max-w-prose text-sm text-muted">{t("overview.periodNote")}</p>}

      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          <Stat
            label={t("overview.enrolled")}
            value={number(c.enrolled)}
            href={people()}
            detail={
              <>
                <p>{goal ? t("overview.ofTarget", { target: number(goal) }) : t("overview.noTarget")}</p>
                {c.leftProgramme > 0 && <p>{n("overview.left", c.leftProgramme)}</p>}
              </>
            }
          />
          <Stat
            label={t("overview.coverage")}
            value={percent(c.coverage.percent)}
            href={people("matched")}
            detail={t("overview.coverageOf", { n: number(c.matched), total: number(c.eligible) })}
          />
          <Stat
            label={t("overview.gain")}
            value={
              results ? (
                <>
                  {number(results.gainMean, 2, { sign: true })} <span className="text-lg font-semibold">{unit}</span>
                </>
              ) : (
                <span className="block text-xl">{t("overview.noPairs")}</span>
              )
            }
            href={results ? people("matched") : undefined}
            detail={results ? n("overview.gainFrom", c.matched, { pre: number(results.preMean, 2), post: number(results.postMean, 2) }) : t("overview.noPairsBody", labels)}
          />
          <Stat
            label={t("overview.overdue")}
            value={number(followUps.overdue)}
            tone={followUps.overdue > 0 ? "warn" : "plain"}
            href={coaching("overdue")}
            detail={t("overview.overdueMore", { today: number(followUps.dueToday), week: number(followUps.nextSevenDays) })}
          />
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-6 xl:col-span-2">
            <Section
              id="paired"
              title={t("overview.chartTitle")}
              lead={version && `${pick(version.instrument, "name")}. ${t("assessments.scoreHint", { min: plain(version.score_min), max: plain(version.score_max), unit, direction: t(`options.direction.${version.direction}`) })}`}
            >
              {results && scale ? (
                <PairedTable chart={pairedChart(i18n, figures.people, scale)} caption={t("overview.chartTitle")} />
              ) : (
                <EmptyState
                  title={t("overview.noPairs")}
                  body={t("overview.noPairsBody", labels)}
                  action={
                    open &&
                    version && (
                      <ButtonLink href={href("/assessments/record", { programme: selected.id, cohort: view.params.cohort })} tone="primary">
                        {t("overview.recordOne")}
                      </ButtonLink>
                    )
                  }
                />
              )}
            </Section>

            <Section id="change" title={t("overview.changeTitle")}>
              {results ? (
                <div className="space-y-5">
                  <ChangeBarChart chart={scoreChangeBar(i18n, results)} links={{ up: people("improved"), flat: people("unchanged"), down: people("declined") }} />
                  <p>
                    {t("overview.changeSummary", {
                      median: number(results.gainMedian, 2, { sign: true, trim: true }),
                      min: number(results.gainMin, 2, { sign: true, trim: true }),
                      max: number(results.gainMax, 2, { sign: true, trim: true }),
                    })}
                  </p>
                  {results.relative.unavailable > 0 && <p className="text-sm text-muted">{n("overview.unavailable", results.relative.unavailable)}</p>}
                </div>
              ) : (
                <p className="text-muted">{t("overview.noPairs")}</p>
              )}
            </Section>
          </div>

          <Section
            id="urgent"
            title={t("overview.urgent")}
            actions={
              <AppLink href={coaching()} className="link">
                {t("overview.urgentAll")}
              </AppLink>
            }
          >
            {urgent.length === 0 && <p className="text-muted">{t("overview.urgentNone")}</p>}
            <ul className="divide-y divide-line">
              {urgent.slice(0, URGENT).map((f) => {
                const late = f.dueOn < facts.today;
                return (
                  <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                    <AppLink href={`/follow-ups/${f.id}`} className="link">
                      {f.participantName}
                    </AppLink>
                    <p>{f.action}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge tone={late ? "warn" : "neutral"}>
                        {late ? n("followUps.overdueDays", daysBetween(f.dueOn, facts.today)) : f.dueOn === facts.today ? t("followUps.dueToday") : t("followUps.due", { date: date(f.dueOn) })}
                      </Badge>
                      <span className="text-sm text-muted">{f.assigneeName}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>

        <Section id="missing" title={t("overview.missingTitle")} lead={t("overview.missingLead")} flush>
          <DataTable
            caption={t("overview.missingTitle")}
            rows={waves.coverage}
            rowKey={(w) => w.waveId}
            columns={[
              { label: t("assessments.point"), isHeading: true, cell: (w) => <span className="font-semibold">{pick(byWave.get(w.waveId)!, "label")}</span> },
              {
                label: t("assessments.missing"),
                numeric: true,
                cell: (w) =>
                  w.missing > 0 ? (
                    <AppLink href={people("wave_missing", { due: w.code })} className="link">
                      {number(w.missing)}
                    </AppLink>
                  ) : (
                    "0"
                  ),
              },
              { label: t("assessments.notYetDue"), numeric: true, cell: (w) => number(w.notYetDue) },
              { label: t("assessments.recorded"), numeric: true, cell: (w) => rate(w.coverage) },
            ]}
          />
        </Section>

        {results && c.targets.length > 0 && (
          <Section id="targets" title={t("overview.targets")}>
            <ul className="divide-y divide-line">
              {c.targets.map((x) => {
                const target = data.targets.find((y) => y.id === x.id)!;
                const reach = scale && highestReachableBaseline(x, scale);
                return (
                  <li key={x.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-bold">{pick(target, "label")}</h3>
                      {x.goalMet !== null && <Badge tone={x.goalMet ? "good" : "neutral"}>{t(x.goalMet ? "overview.goalMet" : "overview.goalNotMet")}</Badge>}
                    </div>
                    <p className="mt-1">
                      <AppLink href={people("target_met", { target: x.id })} className="link">
                        {t("overview.targetMet", { rate: rate(x.met) })}
                      </AppLink>{" "}
                      {x.goalShare !== null && t("overview.targetGoal", { share: percent(x.goalShare, Number.isInteger(x.goalShare) ? 0 : 2) })}
                    </p>
                    {x.unavailable > 0 && <p className="mt-1 text-sm text-muted">{n("overview.unavailable", x.unavailable)}</p>}
                    {x.unreachable > 0 && scale && (
                      <div className="mt-2">
                        <Notice tone="warn">
                          {n("overview.ceiling", x.unreachable, { total: number(x.baselines), max: plain(scale.direction === "higher_is_better" ? scale.max : scale.min) })}{" "}
                          {reach !== null && t("overview.ceilingFrom", { score: plain(Math.floor(reach * 100) / 100) })}
                        </Notice>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section id="groups" title={t("overview.groupsTitle")} flush>
          <div className="px-4 sm:px-5">
            <TabLinks
              label={t("overview.groupsTitle")}
              keepScroll
              tabs={GROUP_DIMENSIONS.map((d) => ({ href: href("/overview", { ...view.params, by: d }), label: d === "cohort" ? t("filters.cohort") : t(`options.${d}`), active: d === dimension }))}
            />
          </div>
          <DataTable
            caption={t("overview.groupsTitle")}
            rows={groups}
            rowKey={(g) => g.key ?? "none"}
            columns={[
              { label: t("overview.group"), isHeading: true, cell: (g) => <span className="font-semibold">{groupLabel(i18n, dimension, g.key, cohorts)}</span> },
              { label: t("overview.enrolled"), numeric: true, cell: (g) => number(g.enrolled) },
              { label: t("overview.matchedOf"), numeric: true, cell: (g) => t("common.ofNone", { n: number(g.matched), total: number(g.eligible) }) },
              { label: t("overview.meanBefore"), numeric: true, cell: (g) => (g.preMean === null ? "–" : number(g.preMean, 2)) },
              { label: t("overview.meanAfter"), numeric: true, cell: (g) => (g.postMean === null ? "–" : number(g.postMean, 2)) },
              {
                label: t("overview.gain"),
                numeric: true,
                cell: (g) => (g.gainMean === null || !scale ? "–" : <Change fixed gain={g.gainMean} kind={g.gainMean === 0 ? "unchanged" : g.gainMean > 0 === (scale.direction === "higher_is_better") ? "improved" : "declined"} />),
              },
            ]}
          />
        </Section>

        <Section id="attendance" title={t("overview.attendanceTitle")}>
          <Facts
            columns={3}
            items={[
              {
                label: t("overview.attendedTraining"),
                value: (
                  <AppLink href={people("attended")} className="link">
                    {rate(attendance.attendedTraining)}
                  </AppLink>
                ),
              },
              { label: t("overview.attendanceRate"), value: rate(attendance.attendanceRate) },
              { label: t("overview.delivered"), value: t("overview.deliveredValue", { training: number(attendance.sessions.training), coaching: number(attendance.sessions.coaching) }) },
            ]}
          />
          <p className="mt-3 text-sm text-muted">
            {t("overview.attendanceRule")} {attendance.marks.unmarked > 0 && n("overview.unmarked", attendance.marks.unmarked)}
          </p>
        </Section>

        <Section id="evidence" title={t("overview.evidenceTitle")} lead={t("overview.causality")}>
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="mb-2 font-bold">{t("overview.supported")}</h3>
              <ul className="list-disc space-y-1.5 pl-5">
                {known.length === 0 && <li>{t("overview.noPairs")}</li>}
                {known.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 font-bold">{t("overview.unknown")}</h3>
              <ul className="list-disc space-y-1.5 pl-5">
                {unknown.length === 0 && <li>{t("common.none")}</li>}
                {unknown.map((line) => (
                  <li key={line.text}>
                    {line.link ? (
                      <AppLink href={line.link} className="link font-normal">
                        {line.text}
                      </AppLink>
                    ) : (
                      line.text
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
