import type { ProgrammeData } from "@/data/facts";
import { createI18n } from "@/i18n";
import { groupLabel, measureText } from "@/i18n/values";
import {
  buildFigures,
  differenceIsSafe,
  highestReachableBaseline,
  publishBreakdown,
  rate,
  waveDueOn,
  type CodeFrequency,
  type Filters,
  type FiguresWithPeople,
  type OutcomeComparison,
} from "../metrics";
import type { Language } from "../options";
import { meansChart, pairedChart, scoreChangeBar } from "./charts";
import type { Block, ReportDocument, ReportFigures, ReportSection } from "./document";

export interface ReportRequest {
  title: string;
  version: number;
  language: Language;
  nextSteps: string | null;
  limitations: string | null;
  filters: Filters;
}

export interface ReportContext {
  organisation: { name: string; isSynthetic: boolean; minGroupSize: number };
  data: ProgrammeData;
}

export interface BuiltReport {
  internal: ReportDocument;
  external: ReportDocument;
  /** Everyone counted, so that a later change of permission can find the reports it affects. */
  members: { enrolment_id: string; is_matched: boolean }[];
}

/** Both copies from one set of figures. The external copy is written separately and never cut out of the internal one. */
export function buildReport(request: ReportRequest, context: ReportContext): BuiltReport {
  const figures = buildFigures(context.data.facts, request.filters);
  // The whole programme with the same choices. A report on one cohort must not reveal a small rest.
  const whole = request.filters.cohortId === null ? figures : buildFigures(context.data.facts, { ...request.filters, cohortId: null });
  return {
    internal: write("internal", request, context, figures, whole),
    external: write("external", request, context, figures, whole),
    members: figures.people.filter((p) => p.match !== "excluded").map((p) => ({ enrolment_id: p.enrolmentId, is_matched: p.match === "matched" })),
  };
}

function write(audience: "internal" | "external", request: ReportRequest, { organisation, data }: ReportContext, figures: FiguresWithPeople, whole: FiguresWithPeople): ReportDocument {
  const i18n = createI18n(request.language);
  const { t, n, number, percent, rate: rateText, date, pick } = i18n;
  const external = audience === "external";
  const min = organisation.minGroupSize;
  const { filters } = request;
  const { comparison: c, attendance, waves, followUps } = figures;
  const { facts, programme } = data;

  const wave = new Map(data.waves.map((w) => [w.id, w]));
  const waveName = (id: string) => pick(wave.get(id)!, "label");
  const baseline = waveName(filters.baselineWaveId);
  const comparison = waveName(filters.comparisonWaveId);
  const version = data.versions.find((v) => v.id === filters.instrumentVersionId) ?? null;
  const scale = version ? { min: version.score_min, max: version.score_max, direction: version.direction } : null;
  const unit = version ? pick(version, "unit") : "";
  const cohorts = new Map(data.cohorts.map((x) => [x.id, x]));
  const covered = data.cohorts.filter((x) => filters.cohortId === null || x.id === filters.cohortId);
  const plain = (value: number) => number(value, 2, { trim: true });
  const signed = (value: number) => number(value, 2, { sign: true });

  /** A result of n people may leave the organisation if n is large enough and so is the rest of the programme. */
  const allowed = (count: number, total: number) => !external || (count >= min && differenceIsSafe(total, count, min));
  /**
   * Within a group that may be shown, the funder copy still does not single out a few people.
   * In a report on one cohort the few may also be in the rest of the programme, which a second report gives away.
   */
  const few = (count: number, inProgramme = count) => external && [count, inProgramme - count].some((x) => x > 0 && x < min);
  const scoresAllowed = allowed(c.matched, whole.comparison.matched);
  const results = scoresAllowed ? c.results : null;
  const hidden = c.results !== null && !scoresAllowed;
  const everyone = whole.comparison.results;
  const together = results !== null && (few(results.unchanged, everyone?.unchanged) || few(results.declined, everyone?.declined));
  const scoresHidden: Block = { type: "notice", tone: "info", text: t("report.scoresHidden", { min }) };
  const noPairs: Block = { type: "notice", tone: "warn", text: `${t("overview.noPairs")}. ${t("overview.noPairsBody", { baseline, comparison })}` };

  // -- Programme details ------------------------------------------------------
  const { from, to } = filters.period;
  const period = from && to ? t("report.periodBoth", { from: date(from), to: date(to) }) : from ? t("report.periodFrom", { from: date(from) }) : to ? t("report.periodTo", { to: date(to) }) : t("report.periodAll");
  const place = [programme.venue, programme.location].filter(Boolean).join(", ");
  const details: ReportSection = {
    id: "details",
    title: t("report.details"),
    blocks: [
      {
        type: "facts",
        columns: 3,
        items: [
          { label: t("report.programme"), value: `${programme.name} (${programme.code})` },
          { label: t("report.dates"), value: t("report.periodBoth", { from: date(programme.starts_on), to: date(programme.ends_on) }) },
          { label: t("report.place"), value: place || t("common.notSet") },
          { label: t("report.funder"), value: programme.funder_name ?? t("common.notSet") },
          { label: t("report.owner"), value: programme.owner_name ?? t("common.notSet") },
          { label: t("report.period"), value: period },
          {
            label: t("report.cohorts"),
            value: covered.map((x) => t("report.cohortLine", { name: `${x.code} ${x.name}`, from: date(x.starts_on), to: date(x.ends_on) })).join("\n") || t("common.none"),
          },
          { label: t("report.compared"), value: t("report.comparedValue", { baseline, comparison }) },
          {
            label: t("report.assessment"),
            value: version
              ? `${t("report.assessmentValue", { name: pick(version.instrument, "name"), version: version.version, min: plain(version.score_min), max: plain(version.score_max), unit })}. ${t(`options.direction.${version.direction}`)}.`
              : t("common.notSet"),
          },
        ],
      },
      ...(programme.objectives ? [{ type: "text", text: `${t("report.objectives")}: ${programme.objectives}` } satisfies Block] : []),
    ],
  };

  // -- Main results -----------------------------------------------------------
  const goal = filters.cohortId === null ? programme.target_enrolment : (cohorts.get(filters.cohortId)?.target_enrolment ?? null);
  const targets = results ? c.targets : [];
  const targetName = (id: string) => pick(data.targets.find((x) => x.id === id)!, "label");
  const lead = targets[0];
  const main: ReportSection = {
    id: "main",
    title: t("report.main"),
    blocks: [
      {
        type: "stats",
        items: [
          { label: t("overview.enrolled"), value: number(c.enrolled), detail: goal ? t("overview.ofTarget", { target: number(goal) }) : t("overview.noTarget") },
          { label: t("overview.coverage"), value: percent(c.coverage.percent), detail: t("overview.coverageOf", { n: number(c.matched), total: number(c.eligible) }) },
          ...(results
            ? [{ label: t("overview.gain"), value: `${signed(results.gainMean)} ${unit}`, detail: n("overview.gainFrom", c.matched, { pre: number(results.preMean, 2), post: number(results.postMean, 2) }) }]
            : []),
          lead
            ? { label: targetName(lead.id), value: percent(lead.met.percent), detail: t("common.ofNone", { n: number(lead.met.numerator), total: number(lead.met.denominator) }) }
            : { label: t("overview.attendedTraining"), value: percent(attendance.attendedTraining.percent), detail: t("common.ofNone", { n: number(attendance.attendedTraining.numerator), total: number(attendance.attendedTraining.denominator) }) },
        ],
      },
      ...(results
        ? [
            {
              type: "text",
              text: `${t("overview.supportMatched", { n: number(c.matched), total: number(c.eligible) })} ${t("overview.supportGain", { pre: number(results.preMean, 2), post: number(results.postMean, 2), gain: signed(results.gainMean) })}`,
            } satisfies Block,
          ]
        : [hidden ? scoresHidden : noPairs]),
      { type: "text", muted: true, text: t("overview.causality") },
    ],
  };

  // -- Reach ------------------------------------------------------------------
  const reach: ReportSection = {
    id: "reach",
    title: t("report.reach"),
    blocks: [
      {
        type: "facts",
        columns: 3,
        items: [
          { label: t("overview.enrolled"), value: number(c.enrolled) },
          { label: t("report.eligible"), value: rateText(rate(c.eligible, c.enrolled)) },
          ...(c.leftProgramme > 0 ? [{ label: t("report.left"), value: number(c.leftProgramme) }] : []),
          { label: t("overview.delivered"), value: t("overview.deliveredValue", { training: number(attendance.sessions.training), coaching: number(attendance.sessions.coaching) }) },
          { label: t("overview.attendedTraining"), value: rateText(attendance.attendedTraining) },
          { label: t("overview.attendanceRate"), value: rateText(attendance.attendanceRate) },
        ],
      },
      { type: "text", muted: true, text: [t("report.eligibleNote"), t("overview.attendanceRule"), attendance.marks.unmarked > 0 && n("overview.unmarked", attendance.marks.unmarked)].filter(Boolean).join(" ") },
      ...(!external && c.excluded.total > 0
        ? [
            {
              type: "text",
              text: `${n("overview.unknownExcluded", c.excluded.total)} ${t("report.excludedLine", { declined: number(c.excluded.declined), withdrawn: number(c.excluded.withdrawn), notRecorded: number(c.excluded.notRecorded) })}`,
            } satisfies Block,
          ]
        : []),
    ],
  };

  // -- Before and after -------------------------------------------------------
  const cohortGroups = figures.breakdowns.find((b) => b.dimension === "cohort")!;
  const publishedCohorts = publishBreakdown(cohortGroups, min).groups;
  const shownCohorts = cohortGroups.groups.filter((g, i) => g.matched > 0 && (!external || !publishedCohorts[i]!.suppressed));
  const share = (count: number): string => percent(rate(count, c.eligible).percent);
  const row = (label: string, count: number, ofEligible = true) => [label, number(count), ofEligible ? share(count) : "–"];
  const who: Block = {
    type: "table",
    caption: t("report.who"),
    columns: [{ label: t("report.situation") }, { label: t("overview.chartPeople"), numeric: true }, { label: t("report.ofEligible"), numeric: true }],
    rows: external
      ? [
          row(t("options.match.matched"), c.matched),
          row(t("report.notMatched"), c.eligible - c.matched),
          ...(c.enrolled > c.eligible ? [row(t("report.notEligible"), c.enrolled - c.eligible, false)] : []),
          row(t("report.total"), c.enrolled, false),
        ]
      : [
          row(t("options.match.matched"), c.matched),
          row(t("report.preOnly"), c.preOnly),
          row(t("report.postOnly"), c.postOnly),
          row(t("report.neither"), c.neither),
          ...(c.excluded.total > 0 ? [row(t("report.excluded"), c.excluded.total, false)] : []),
          row(t("report.total"), c.enrolled, false),
        ],
  };
  const targetBlocks: Block[] =
    targets.length === 0 || !scale
      ? []
      : [
          {
            type: "table",
            caption: t("overview.targets"),
            columns: [{ label: t("report.target") }, { label: t("report.met"), numeric: true }, { label: t("report.goal"), numeric: true }, { label: t("report.reached") }],
            rows: targets.map((x) => [
              targetName(x.id),
              rateText(x.met),
              x.goalShare === null ? "–" : percent(x.goalShare, Number.isInteger(x.goalShare) ? 0 : 2),
              x.goalMet === null ? "–" : t(x.goalMet ? "common.yes" : "common.no"),
            ]),
          },
          ...targets.flatMap((x): Block[] => {
            const highest = highestReachableBaseline(x, scale);
            const inProgramme = whole.comparison.targets.find((y) => y.id === x.id)?.unreachable;
            const end = plain(scale.direction === "higher_is_better" ? scale.max : scale.min);
            return x.unreachable > 0
              ? [
                  {
                    type: "notice",
                    tone: "warn",
                    text: [
                      `${targetName(x.id)}:`,
                      few(x.unreachable, inProgramme) ? t("report.fewCeiling", { min, max: end }) : n("overview.ceiling", x.unreachable, { total: number(x.baselines), max: end }),
                      highest !== null && t("overview.ceilingFrom", { score: plain(Math.floor(highest * 100) / 100) }),
                    ]
                      .filter(Boolean)
                      .join(" "),
                  },
                ]
              : [];
          }),
          ...(c.results && c.results.relative.unavailable > 0 ? [{ type: "text", muted: true, text: n("overview.unavailable", c.results.relative.unavailable) } satisfies Block] : []),
        ];
  const beforeAfter: ReportSection = {
    id: "comparison",
    title: t("report.comparison"),
    blocks: results
      ? [
          {
            type: "facts",
            columns: 3,
            items: [
              { label: t("overview.meanBefore"), value: number(results.preMean, 2) },
              { label: t("overview.meanAfter"), value: number(results.postMean, 2) },
              { label: t("overview.gain"), value: signed(results.gainMean) },
              { label: t("report.medianGain"), value: number(results.gainMedian, 2, { sign: true, trim: true }) },
              // The lowest and highest gain each belong to one person.
              ...(external ? [] : [{ label: t("report.range"), value: t("report.rangeValue", { min: number(results.gainMin, 2, { sign: true, trim: true }), max: number(results.gainMax, 2, { sign: true, trim: true }) }) }]),
            ],
          },
          ...(scale
            ? [
                {
                  type: "paired",
                  caption: t("overview.chartTitle"),
                  chart: external
                    ? meansChart(
                        i18n,
                        [
                          { label: t("report.everyone"), n: c.matched, pre: results.preMean, post: results.postMean, gain: results.gainMean },
                          ...(filters.cohortId === null ? shownCohorts.map((g) => ({ label: groupLabel(i18n, "cohort", g.key, cohorts), n: g.matched, pre: g.preMean!, post: g.postMean!, gain: g.gainMean! })) : []),
                        ],
                        scale,
                      )
                    : pairedChart(i18n, figures.people, scale),
                } satisfies Block,
              ]
            : []),
          { type: "change", chart: scoreChangeBar(i18n, results, together) },
          ...(together ? [{ type: "text", muted: true, text: t("report.peopleTogether", { min }) } satisfies Block] : []),
          ...targetBlocks,
          who,
        ]
      : [hidden ? scoresHidden : noPairs, who],
  };

  // -- Groups -----------------------------------------------------------------
  // The funder copy of a report on one cohort has no further groups. Next to a report on the whole programme they would reveal the other cohort's groups.
  const breakdowns = !results || (external && filters.cohortId !== null) ? [] : figures.breakdowns.filter((b) => !(b.dimension === "cohort" && filters.cohortId !== null));
  let groupLeftOut = false;
  const groupTables = breakdowns.flatMap((b): Block[] => {
    const published = publishBreakdown(b, min).groups;
    const shown = b.groups.filter((_, i) => !external || !published[i]!.suppressed);
    if (shown.length < b.groups.length) groupLeftOut = true;
    if (b.groups.length < 2 || shown.length === 0) return [];
    const name = b.dimension === "cohort" ? t("filters.cohort") : t(`options.${b.dimension}`);
    return [
      {
        type: "table",
        caption: t("report.byGroup", { dimension: name.toLowerCase() }),
        columns: [
          { label: name },
          { label: t("overview.matchedOf"), numeric: true },
          { label: t("overview.meanBefore"), numeric: true },
          { label: t("overview.meanAfter"), numeric: true },
          { label: t("overview.gain"), numeric: true },
        ],
        rows: shown.map((g) => [
          groupLabel(i18n, b.dimension, g.key, cohorts),
          external ? number(g.matched) : t("common.ofNone", { n: number(g.matched), total: number(g.eligible) }),
          g.preMean === null ? "–" : number(g.preMean, 2),
          g.postMean === null ? "–" : number(g.postMean, 2),
          g.gainMean === null ? "–" : signed(g.gainMean),
        ]),
      },
    ];
  });
  if (groupLeftOut) groupTables.push({ type: "text", muted: true, text: t("report.groupsHidden", { min }) });
  const groups: ReportSection = { id: "groups", title: t("overview.groupsTitle"), blocks: groupTables };

  // -- Answers at each point --------------------------------------------------
  const fixed = waves.fixedCohort && allowed(waves.fixedCohort.n, whole.waves.fixedCohort?.n ?? 0) && (!external || differenceIsSafe(c.matched, waves.fixedCohort.n, min)) ? waves.fixedCohort : null;
  const followUp: ReportSection = {
    id: "follow-up",
    title: t("report.followUp"),
    blocks: [
      {
        type: "table",
        caption: t("report.followUp"),
        columns: [
          { label: t("assessments.point") },
          { label: t("assessments.recorded"), numeric: true },
          ...(external ? [{ label: t("report.noAnswer"), numeric: true }] : [{ label: t("assessments.missing"), numeric: true }, { label: t("assessments.declined"), numeric: true }]),
          { label: t("assessments.notYetDue"), numeric: true },
        ],
        rows: waves.coverage.map((w) => [
          waveName(w.waveId),
          rateText(w.coverage),
          ...(external ? [number(w.missing + w.declined)] : [number(w.missing), number(w.declined)]),
          number(w.notYetDue),
        ]),
      },
      ...(fixed
        ? [
            { type: "text", text: n("report.fixed", fixed.n) } satisfies Block,
            {
              type: "table",
              caption: t("assessments.meanScore"),
              columns: [{ label: t("assessments.point") }, { label: t("assessments.meanScore"), numeric: true }],
              rows: fixed.waves.map((w) => [waveName(w.waveId), number(w.mean, 2)]),
            } satisfies Block,
          ]
        : []),
    ],
  };

  // -- Business outcomes ------------------------------------------------------
  const indicator = (id: string) => data.indicators.find((i) => i.id === id)!;
  const inWhole = (o: OutcomeComparison): OutcomeComparison => {
    const all = whole.outcomes.find((x) => x.indicatorId === o.indicatorId)!;
    // The rest of the programme may use another follow-up, and then there is nothing to subtract.
    return all.comparisonWaveId === o.comparisonWaveId ? all : o;
  };
  const measureAllowed = (o: OutcomeComparison) => allowed(o.paired.numerator, inWhole(o).paired.numerator);
  const measured = figures.outcomes.filter((o) => o.results);
  const shown = measured.filter(measureAllowed);
  const names = (list: OutcomeComparison[]) => i18n.list(list.map((o) => pick(indicator(o.indicatorId), "label")));
  const withheld = measured.filter((o) => !shown.includes(o));
  const none = figures.outcomes.filter((o) => !o.results);
  const codeTables = figures.codes.flatMap((x): Block[] => {
    const all = whole.codes.find((y) => y.indicatorId === x.indicatorId)!;
    const side = (part: CodeFrequency["baseline"], total: CodeFrequency["baseline"]) => part.answered > 0 && allowed(part.answered, total.answered);
    const sides = [
      { name: baseline, data: x.baseline, total: all.baseline },
      { name: waveName(x.comparisonWaveId), data: x.comparison, total: x.comparisonWaveId === all.comparisonWaveId ? all.comparison : x.comparison },
    ].filter((s) => side(s.data, s.total));
    if (sides.length === 0) return [];
    const cell = (s: (typeof sides)[number], code: string) => {
      const count = s.data.counts[code] ?? 0;
      if (few(count, s.total.counts[code])) return count < min ? t("report.fewer", { min }) : t("report.notShown");
      return `${number(count)} (${percent((100 * count) / s.data.answered, 0)})`;
    };
    return [
      {
        type: "table",
        caption: pick(indicator(x.indicatorId), "label"),
        columns: [{ label: t("outcomes.choice") }, ...sides.map((s) => ({ label: `${s.name}: ${n("outcomes.answered", s.data.answered)}`, numeric: true }))],
        rows: indicator(x.indicatorId).options.map((o) => [o[i18n.language], ...sides.map((s) => cell(s, o.code))]),
      },
    ];
  });
  // One line when every measure is compared at the same points, otherwise the point stands beside each measure.
  const [firstWave] = shown.map((o) => o.comparisonWaveId);
  const sameWave = shown.every((o) => o.comparisonWaveId === firstWave);
  const startedLow = shown.filter((o) => o.results!.relative.unavailable > 0);
  const fewStartedLow = startedLow.filter((o) => few(o.results!.relative.unavailable, inWhole(o).results!.relative.unavailable));
  const sameOrDown = (o: OutcomeComparison) => {
    const all = inWhole(o).results!;
    return few(o.results!.unchanged, all.unchanged) || few(o.results!.decreased, all.decreased);
  };
  const outcomeBlocks: Block[] = [
    ...(shown.length > 0
      ? [
          {
            type: "text",
            text: sameWave ? `${t("report.outcomesLead")} ${t("report.compared")}: ${t("report.comparedValue", { baseline, comparison: waveName(firstWave!) })}.` : t("report.outcomesLead"),
          } satisfies Block,
          {
            type: "table",
            caption: t("report.outcomes"),
            columns: [
              { label: t("outcomes.measure") },
              { label: t("outcomes.paired"), numeric: true },
              { label: t("outcomes.medianChange"), numeric: true },
              { label: t("outcomes.totalBefore"), numeric: true },
              { label: t("outcomes.totalAfter"), numeric: true },
              { label: t("report.upSameDown"), numeric: true },
              { label: t("report.documented"), numeric: true },
            ],
            rows: shown.map((o) => {
              const text = (value: number, sign = false) => measureText(i18n, { valueType: o.valueType, unit: o.unit }, value, sign);
              const r = o.results!;
              const money = o.valueType === "currency";
              return [
                sameWave ? pick(indicator(o.indicatorId), "label") : `${pick(indicator(o.indicatorId), "label")} (${waveName(o.comparisonWaveId)})`,
                rateText(o.paired),
                text(r.medianChange, true),
                money ? text(r.totalBefore) : "–",
                money ? text(r.totalAfter) : "–",
                sameOrDown(o)
                  ? t("report.upOrNot", { up: number(r.increased), rest: number(r.unchanged + r.decreased) })
                  : [r.increased, r.unchanged, r.decreased].map((count) => number(count)).join("\u00a0/\u00a0"),
                number(r.documented),
              ];
            }),
          } satisfies Block,
          ...(shown.some(sameOrDown) ? [{ type: "text", muted: true, text: t("report.businessesTogether", { min }) } satisfies Block] : []),
          ...startedLow
            .filter((o) => !fewStartedLow.includes(o))
            .map((o): Block => ({ type: "text", muted: true, text: `${pick(indicator(o.indicatorId), "label")}: ${n("outcomes.relativeUnavailable", o.results!.relative.unavailable)}` })),
          ...(fewStartedLow.length > 0 ? [{ type: "text", muted: true, text: t("report.fewUnavailable", { min, measures: names(fewStartedLow) }) } satisfies Block] : []),
        ]
      : []),
    ...(withheld.length > 0 ? [{ type: "text", muted: true, text: t("report.measuresHidden", { min, measures: names(withheld) }) } satisfies Block] : []),
    ...(none.length > 0 ? [{ type: "text", muted: true, text: t("report.measuresNone", { measures: names(none) }) } satisfies Block] : []),
    ...codeTables,
  ];
  const outcomes: ReportSection = { id: "outcomes", title: t("report.outcomes"), blocks: outcomeBlocks };

  // -- Limitations and next actions -------------------------------------------
  const later = waves.coverage.filter((w) => wave.get(w.waveId)!.kind === "follow_up");
  const unmatched = c.eligible - c.matched;
  const limits: ReportSection = {
    id: "limits",
    title: t("report.limits"),
    blocks: [
      {
        type: "list",
        items: [
          c.matched === 0 ? t("report.limitNoPairs") : unmatched > 0 && n("report.limitUnmatched", unmatched, { total: number(c.eligible) }),
          ...later.map((w) => w.recorded < c.eligible && t("report.limitWave", { wave: waveName(w.waveId), n: number(w.recorded), total: number(c.eligible) })),
          !external && c.excluded.total > 0 && n("overview.unknownExcluded", c.excluded.total),
          !external && c.versionMismatch > 0 && n("overview.unknownVersion", c.versionMismatch),
          shown.length > 0 && t("report.limitReported"),
          (from || to) && t("report.limitPeriod"),
          t("overview.causality"),
        ].filter((line) => typeof line === "string"),
      },
      ...(request.limitations ? [{ type: "text", text: request.limitations } satisfies Block] : []),
    ],
  };
  const firstDue = (waveId: string) => covered.map((x) => waveDueOn({ kind: wave.get(waveId)!.kind, dayOffset: wave.get(waveId)!.day_offset }, { startsOn: x.starts_on, endsOn: x.ends_on })).filter((d) => d > facts.today).sort()[0];
  const todo = [
    ...waves.coverage.map((w) => w.missing > 0 && n(w.waveId === filters.baselineWaveId ? "report.nextBaseline" : "report.nextMissing", w.missing, { wave: waveName(w.waveId) })),
    ...waves.coverage.map((w) => {
      const due = firstDue(w.waveId);
      return w.notYetDue > 0 && due !== undefined && n("report.nextLater", w.notYetDue, { wave: waveName(w.waveId), date: date(due) });
    }),
    !external && followUps.open + followUps.completed > 0 && t("report.nextFollowUps", { open: number(followUps.open), overdue: number(followUps.overdue), completed: number(followUps.completed) }),
  ].filter((line) => typeof line === "string");
  const next: ReportSection = {
    id: "next",
    title: t("report.next"),
    blocks: [
      ...(request.nextSteps ? [{ type: "text", text: request.nextSteps } satisfies Block] : []),
      ...(todo.length > 0 ? [{ type: "list", items: todo } satisfies Block] : []),
      ...(!request.nextSteps && todo.length === 0 ? [{ type: "text", muted: true, text: t("report.nextNone") } satisfies Block] : []),
    ],
  };
  const method: ReportSection = {
    id: "method",
    title: t("report.method"),
    blocks: [
      {
        type: "list",
        items: [
          t("report.methodMatched"),
          t("report.methodGain"),
          t("report.methodRelative"),
          t("report.methodTargets"),
          ...(external ? [t("report.methodSmall", { min })] : []),
          `${t("report.methodRounding")} ${t("report.formula", { version: figures.formulaVersion })}.`,
        ],
      },
    ],
  };

  const marked = attendance.marks.present + attendance.marks.absent + attendance.marks.excused;
  const summary: ReportFigures = {
    enrolled: c.enrolled,
    eligible: c.eligible,
    matched: c.matched,
    preMean: results?.preMean ?? null,
    postMean: results?.postMean ?? null,
    gainMean: results?.gainMean ?? null,
    gainMedian: results?.gainMedian ?? null,
    improved: results?.improved ?? null,
    unchanged: together ? null : (results?.unchanged ?? null),
    declined: together ? null : (results?.declined ?? null),
    targets: targets.map((x) => ({ label: targetName(x.id), met: x.met.numerator, of: x.met.denominator })),
    cohorts: results && filters.cohortId === null ? shownCohorts.map((g) => ({ code: cohorts.get(g.key!)!.code, matched: g.matched, gainMean: g.gainMean })) : [],
    attendance: { training: attendance.sessions.training, coaching: attendance.sessions.coaching, present: attendance.marks.present, marked, cameToTraining: attendance.attendedTraining.numerator },
    waves: waves.coverage.map((w) => ({ code: w.code, recorded: w.recorded })),
    outcomes: shown.map((o) => ({
      code: o.code,
      wave: wave.get(o.comparisonWaveId)!.code,
      paired: o.paired.numerator,
      medianChange: o.results!.medianChange,
      totalBefore: o.results!.totalBefore,
      totalAfter: o.results!.totalAfter,
    })),
  };

  return {
    layout: 1,
    audience,
    language: request.language,
    title: request.title,
    version: request.version,
    organisation: organisation.name,
    programme: programme.name,
    synthetic: organisation.isSynthetic,
    preparedOn: facts.today,
    formulaVersion: figures.formulaVersion,
    minGroupSize: min,
    sections: [details, main, reach, beforeAfter, groups, followUp, outcomes, limits, next, method].filter((s) => s.blocks.length > 0),
    figures: summary,
  };
}
