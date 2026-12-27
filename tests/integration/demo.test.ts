import Papa from "papaparse";
import { beforeAll, describe, expect, it } from "vitest";
import { must, type Db } from "@/data/client";
import { loadResearchPermission } from "@/data/exports";
import { loadProgramme, type ProgrammeData } from "@/data/facts";
import { listShared, loadReport, loadShared } from "@/data/reports";
import { toCsv } from "@/domain/csv";
import { exportScope, exportTable } from "@/domain/export";
import { buildFigures, type FiguresWithPeople } from "@/domain/metrics";
import { compareOutcomes, compareScores, groupByProgramme, groupByYear } from "@/domain/metrics/across";
import { ACCOUNTS, DEFAULT_PASSWORD } from "../../scripts/demo/data";
import { signIn } from "../../scripts/lib/local";
import { stored } from "../helpers/workspace";

/**
 * The figures the pilot was asked to show, worked out four ways from the demo
 * records: by the dashboard, in the approved report, from the exported file,
 * and by a separate query that shares no code with the application.
 */
const EXPECTED = { enrolled: 24, matched: 20, coverage: "83.33", pre: 4.65, post: 9.2, gain: 4.55, improved: 20, above50: 18, atLeast50: 20 };

let manager: Db;
let orgId: string;
let data: ProgrammeData;
let figures: FiguresWithPeople;

beforeAll(async () => {
  const password = process.env.DEMO_PASSWORD ?? DEFAULT_PASSWORD;
  manager = await signIn(ACCOUNTS.manager.email, password).catch(() => {
    throw new Error("These tests read the demo workspace. Run: npm run seed:demo");
  });
  const programme = must(await manager.from("programmes").select("id, organisation_id").eq("code", "KDEP").single());
  orgId = programme.organisation_id;
  data = (await loadProgramme(manager, orgId, programme.id))!;
  const wave = (code: string) => data.waves.find((w) => w.code === code)!.id;
  figures = buildFigures(data.facts, {
    cohortId: null,
    instrumentVersionId: data.versions.find((v) => v.instrument.code === "KNOWLEDGE" && v.status === "published")!.id,
    baselineWaveId: wave("baseline"),
    comparisonWaveId: wave("post"),
    period: { from: null, to: null },
  });
});

/** Works out the figures again from pairs of scores, with plain arithmetic. */
const workOut = (pairs: [number, number][]) => {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    matched: pairs.length,
    pre: round(sum(pairs.map(([a]) => a)) / pairs.length),
    post: round(sum(pairs.map(([, b]) => b)) / pairs.length),
    gain: round(sum(pairs.map(([a, b]) => b - a)) / pairs.length),
    improved: pairs.filter(([a, b]) => b > a).length,
    above50: pairs.filter(([a, b]) => 2 * (b - a) > a).length,
    atLeast50: pairs.filter(([a, b]) => 2 * (b - a) >= a).length,
  };
};
const { enrolled, coverage, ...SCORES } = EXPECTED;

describe("the demo figures", () => {
  it("are right on the dashboard", () => {
    const c = figures.comparison;
    expect([c.enrolled, c.eligible, c.matched, c.preOnly, c.postOnly, c.neither]).toEqual([enrolled, enrolled, 20, 2, 1, 1]);
    expect(c.coverage.percent!.toFixed(2)).toBe(coverage);
    expect(c.results).toMatchObject({ preMean: SCORES.pre, postMean: SCORES.post, gainMean: SCORES.gain, improved: 20, unchanged: 0, declined: 0 });
    expect(c.targets.map((t) => [t.operator, t.threshold, t.met.numerator, t.met.denominator])).toEqual([
      ["more_than", 50, SCORES.above50, 20],
      ["at_least", 50, SCORES.atLeast50, 20],
    ]);
  });

  it("are the same when worked out by the database, without any code of the application", async () => {
    const [row] = await stored(
      `with pairs as (
         select e.cohort_id, pre.total_score as a, post.total_score as b
         from public.enrolments e
         join public.programmes p on p.id = e.programme_id and p.code = 'KDEP'
         join public.programme_waves w0 on w0.programme_id = p.id and w0.code = 'baseline'
         join public.programme_waves w1 on w1.programme_id = p.id and w1.code = 'post'
         join public.assessments pre on pre.enrolment_id = e.id and pre.wave_id = w0.id and pre.status = 'finalised' and pre.state = 'recorded'
         join public.assessments post on post.enrolment_id = e.id and post.wave_id = w1.id and post.status = 'finalised' and post.state = 'recorded'
          and post.instrument_version_id = pre.instrument_version_id
         where e.status <> 'void')
       select count(*)::int as matched, round(avg(a), 6)::float as pre, round(avg(b), 6)::float as post, round(avg(b - a), 6)::float as gain,
              count(*) filter (where b > a)::int as improved, count(*) filter (where 100 * (b - a) / a > 50)::int as "above50",
              count(*) filter (where 100 * (b - a) / a >= 50)::int as "atLeast50" from pairs`,
    );
    expect(row).toEqual(SCORES);
    const combinations = await stored(
      `select pre.total_score::int as pre, post.total_score::int as post, count(*)::int as people
       from public.assessments pre join public.assessments post using (enrolment_id)
       join public.programme_waves w0 on w0.id = pre.wave_id and w0.code = 'baseline' join public.programme_waves w1 on w1.id = post.wave_id and w1.code = 'post'
       join public.programmes p on p.id = pre.programme_id and p.code = 'KDEP'
       where pre.status = 'finalised' and post.status = 'finalised' group by 1, 2 order by 1, 2`,
    );
    expect(combinations.map((c) => [c.pre, c.post, c.people])).toEqual([
      [3, 9, 2],
      [4, 8, 4],
      [4, 9, 1],
      [5, 9, 3],
      [5, 10, 8],
      [6, 9, 2],
    ]);
  });

  it("are the same beside another programme and in their year, and the database agrees", async () => {
    const programmes = must(await manager.from("programmes").select("id, code").eq("organisation_id", orgId));
    expect(programmes.map((p) => p.code).sort()).toEqual(["KDEP", "KDSC"]);
    const loaded = await Promise.all(programmes.map(async (p) => ({ key: p.code, facts: (await loadProgramme(manager, orgId, p.id))!.facts })));
    const rounded = (value: number) => Math.round(value * 1e6) / 1e6;
    const shown = (groups: ReturnType<typeof groupByYear>) => {
      const [table, ...others] = compareScores(groups, "post");
      expect(others).toEqual([]);
      const sales = compareOutcomes(groups, "fu30").find((i) => i.indicator.code === "monthly_sales")!;
      return table!.rows
        .map(({ key, comparison: { enrolled: people, matched, results: r } }) => {
          const { paired, results } = sales.rows.find((row) => row.key === key)!.outcome;
          return { key, enrolled: people, matched, pre: rounded(r!.preMean), post: rounded(r!.postMean), gain: rounded(r!.gainMean), businesses: paired.numerator, sales: results!.medianChange };
        })
        .sort((a, b) => a.key.localeCompare(b.key));
    };
    const counted = (key: string) =>
      stored(
        `with people as (
           select ${key} as key, e.id,
             (select a.total_score from public.assessments a join public.programme_waves w on w.id = a.wave_id where a.enrolment_id = e.id and w.code = 'baseline' and a.status = 'finalised' and a.state = 'recorded') as a,
             (select a.total_score from public.assessments a join public.programme_waves w on w.id = a.wave_id where a.enrolment_id = e.id and w.code = 'post' and a.status = 'finalised' and a.state = 'recorded') as b,
             (select o.value from public.outcome_records o join public.programme_waves w on w.id = o.wave_id join public.outcome_indicators i on i.id = o.indicator_id
               where o.enrolment_id = e.id and w.code = 'baseline' and i.code = 'monthly_sales' and o.is_current and o.state = 'recorded') as sales_before,
             (select o.value from public.outcome_records o join public.programme_waves w on w.id = o.wave_id join public.outcome_indicators i on i.id = o.indicator_id
               where o.enrolment_id = e.id and w.code = 'fu30' and i.code = 'monthly_sales' and o.is_current and o.state = 'recorded') as sales_after
           from public.enrolments e join public.programmes p on p.id = e.programme_id join public.cohorts c on c.id = e.cohort_id
           where p.organisation_id = $1 and e.status <> 'void')
         select key, count(*)::int as enrolled, count(b - a)::int as matched,
           round(avg(a) filter (where b is not null), 6)::float as pre, round(avg(b) filter (where a is not null), 6)::float as post, round(avg(b - a), 6)::float as gain,
           count(sales_after - sales_before)::int as businesses, (percentile_cont(0.5) within group (order by sales_after - sales_before))::float as sales
         from people group by key order by key`,
        [orgId],
      );
    const byProgramme = shown(groupByProgramme(loaded));
    expect(byProgramme).toEqual(await counted("p.code"));
    expect(byProgramme[0]).toMatchObject({ key: "KDEP", enrolled, matched: SCORES.matched, pre: SCORES.pre, post: SCORES.post, gain: SCORES.gain });
    expect(byProgramme[1]).toMatchObject({ key: "KDSC", enrolled: 10, matched: 8, pre: 4.75, post: 6.75, gain: 2, businesses: 6, sales: 155 });
    expect(shown(groupByYear(loaded))).toEqual(await counted("to_char(c.starts_on, 'YYYY')"));
  });

  it("have ten matched records in each cohort of twelve", () => {
    const byCohort = data.cohorts.map((c) => {
      const people = figures.people.filter((p) => p.cohortId === c.id);
      return [people.length, people.filter((p) => p.match === "matched").length];
    });
    expect(byCohort).toEqual([
      [12, 10],
      [12, 10],
    ]);
  });

  it("are the same in the exported file, in both layouts", async () => {
    const scope = exportScope(data.facts, await loadResearchPermission(manager, orgId, data), "monitoring", null);
    expect([scope.enrolled, scope.leftMonitoring]).toEqual([enrolled, 0]);
    const read = (layout: "long" | "wide") => Papa.parse<Record<string, string>>(toCsv(exportTable(data, scope.facts, layout)).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: true }).data;

    const wide = read("wide");
    expect(wide).toHaveLength(enrolled);
    const name = "score_knowledge_v1";
    const fromWide = wide.filter((r) => r[`${name}_baseline_status`] === "recorded" && r[`${name}_post_status`] === "recorded").map((r): [number, number] => [Number(r[`${name}_baseline`]), Number(r[`${name}_post`])]);
    expect(workOut(fromWide)).toEqual(SCORES);

    const scores = read("long").filter((r) => r.variable === "score_knowledge" && r.status === "recorded");
    const at = (wave: string) => new Map(scores.filter((r) => r.wave === wave).map((r) => [r.participant_id!, Number(r.value)]));
    const after = at("post");
    const fromLong = [...at("baseline")].flatMap(([id, a]): [number, number][] => (after.has(id) ? [[a, after.get(id)!]] : []));
    expect(workOut(fromLong)).toEqual(SCORES);
  });

  it("are the same in the report the funder reads and in the internal copy", async () => {
    const [admin, funder] = await Promise.all([signIn(ACCOUNTS.admin.email, process.env.DEMO_PASSWORD ?? DEFAULT_PASSWORD), signIn(ACCOUNTS.funder.email, process.env.DEMO_PASSWORD ?? DEFAULT_PASSWORD)]);
    const [listed] = await listShared(funder, orgId);
    const shared = (await loadShared(funder, orgId, listed!.id))!;
    const approved = (await loadReport(admin, orgId, listed!.id))!.stored!;
    expect(approved.intact).toBe(true);
    for (const copy of [shared.document, approved.internal]) {
      const f = copy.figures;
      expect([f.enrolled, f.matched, f.preMean, f.postMean, f.gainMean, f.improved]).toEqual([enrolled, 20, SCORES.pre, SCORES.post, SCORES.gain, 20]);
      expect(f.targets.map((t) => [t.met, t.of])).toEqual([
        [18, 20],
        [20, 20],
      ]);
      expect(JSON.stringify(copy.sections)).toContain("83.33%");
    }
  });

  it("include actions that were due yesterday, today and next week when the demo was made", async () => {
    const rows = await stored<{ days: number; n: number }>(
      `select f.due_on - (o.created_at at time zone 'Asia/Kuala_Lumpur')::date as days, count(*)::int as n from public.follow_ups f
       join public.programmes p on p.id = f.programme_id and p.code = 'KDEP' join public.organisations o on o.id = p.organisation_id
       where f.status in ('open', 'in_progress') group by 1`,
    );
    const due = Object.fromEntries(rows.map((r) => [r.days, r.n]));
    expect(due[-1]).toBeGreaterThan(0);
    expect(due[0]).toBeGreaterThan(0);
    expect(rows.some((r) => r.days >= 1 && r.days <= 7)).toBe(true);
  });
});
