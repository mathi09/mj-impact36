import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { toCsv } from "@/domain/csv";
import { exportDictionary, exportScope, exportTable, type ExportLayout, type ExportPurpose } from "@/domain/export";
import { buildFigures, mean, type IndicatorFact, type ProgrammeFacts } from "@/domain/metrics";
import { createI18n } from "@/i18n";
import { facts, filters, outcome, person, POST, PRE, programmeData, PROFIT, score, specifiedProgramme, V2 } from "../helpers/facts";

const everyone = (source: ProgrammeFacts) => new Set(source.enrolments.map((e) => e.enrolmentId));

/** Writes the file and reads it back, as a spreadsheet or statistics program would. */
function file(source: ProgrammeFacts, layout: ExportLayout, purpose: ExportPurpose = "monitoring", research = everyone(source)) {
  const data = programmeData(source);
  const scope = exportScope(source, research, purpose, null);
  const text = toCsv(exportTable(data, scope.facts, layout));
  const rows = Papa.parse<Record<string, string>>(text.replace(/^\ufeff/, ""), { header: true, skipEmptyLines: true }).data;
  return { text, rows, scope, data };
}

const CHALLENGES: IndicatorFact = { id: "challenges", code: "business_challenges", valueType: "codes", unit: "CHALLENGE_CODES", direction: "higher_is_better", needsMonth: false };

describe("export of outcomes", () => {
  it.each(["long", "wide"] as const)("gives the dashboard's figures back from the %s file", (layout) => {
    const source = specifiedProgramme();
    const { rows } = file(source, layout);
    const pairs = new Map<string, { pre?: number; post?: number }>();
    for (const row of rows) {
      const entry = pairs.get(row.participant_id!) ?? {};
      if (layout === "wide") {
        if (row.score_knowledge_v1_baseline) entry.pre = Number(row.score_knowledge_v1_baseline);
        if (row.score_knowledge_v1_post) entry.post = Number(row.score_knowledge_v1_post);
      } else if (row.variable === "score_knowledge" && row.status === "recorded") {
        entry[row.wave === "baseline" ? "pre" : "post"] = Number(row.value);
      }
      pairs.set(row.participant_id!, entry);
    }
    const matched = [...pairs.values()].filter((p): p is { pre: number; post: number } => p.pre !== undefined && p.post !== undefined);
    const { comparison } = buildFigures(source, filters());
    expect(pairs.size).toBe(24);
    expect(matched).toHaveLength(comparison.matched);
    expect(matched).toHaveLength(20);
    expect(mean(matched.map((p) => p.pre))).toBeCloseTo(4.65, 10);
    expect(mean(matched.map((p) => p.post))).toBeCloseTo(9.2, 10);
    expect(mean(matched.map((p) => p.post - p.pre))).toBeCloseTo(comparison.results!.gainMean, 10);
  });

  it("uses project codes only", () => {
    const { text, rows } = file(specifiedProgramme(), "long");
    expect(text).not.toMatch(/participant-\d|UJ-\d|\bp\d+\b|wave-|version-|cohort-/);
    expect(Object.keys(rows[0]!)).toEqual([
      "participant_id", "cohort", "enrolment_status", "district", "age_band", "business_sector", "business_stage",
      "wave", "variable", "status", "value", "codes", "unit", "recorded_on", "reference_month", "source", "version",
    ]);
  });

  it("keeps a loss, a zero, a refusal and a gap apart", () => {
    const source = facts({
      enrolments: ["a", "b", "c", "d"].map((id) => person(id)),
      indicators: [PROFIT, CHALLENGES],
      outcomes: [
        outcome("a", PRE, -250.5),
        outcome("b", PRE, 0),
        outcome("c", PRE, null, { state: "declined", referenceMonth: null }),
        outcome("a", PRE, null, { indicatorId: "challenges", state: "recorded", codes: ["capital", "time"], unit: "CHALLENGE_CODES", referenceMonth: null, source: "self_reported" }),
      ],
    });
    const { rows, text } = file(source, "wide");
    const profit = Object.fromEntries(rows.map((r) => [r.participant_id, [r.monthly_net_profit_baseline, r.monthly_net_profit_baseline_status]]));
    expect(profit).toEqual({ "UJI-0": ["-250.5", "recorded"], "UJI-1": ["0", "recorded"], "UJI-2": ["", "declined"], "UJI-3": ["", "missing"] });
    expect(rows[0]!.monthly_net_profit_baseline_month).toBe("2026-12");
    // The day somebody was asked stands beside a value, and never beside a refusal.
    expect(rows.map((r) => r.monthly_net_profit_baseline_date)).toEqual(["2027-01-04", "2027-01-04", "", ""]);
    expect(rows[0]!.business_challenges_baseline).toBe("capital|time");
    expect(text, "a loss stays a number").not.toContain("'-250.5");

    const long = file(source, "long").rows.filter((r) => r.variable === "monthly_net_profit" && r.wave === "baseline");
    expect(long.map((r) => [r.participant_id, r.value, r.status])).toEqual([["UJI-0", "-250.5", "recorded"], ["UJI-1", "0", "recorded"], ["UJI-2", "", "declined"], ["UJI-3", "", "missing"]]);
    expect(long.every((r) => r.unit === "MYR")).toBe(true);
    expect(long.map((r) => r.recorded_on)).toEqual(["2027-01-04", "2027-01-04", "", ""]);
  });

  it("leaves out people without the permission that the purpose needs, and says how many", () => {
    const source = specifiedProgramme();
    source.enrolments[0] = { ...source.enrolments[0]!, permission: "withdrawn" };
    const research = everyone(source);
    research.delete("p2");
    research.delete("p3");
    const monitoring = file(source, "wide", "monitoring", research);
    const forResearch = file(source, "wide", "research", research);
    expect(monitoring.scope).toMatchObject({ enrolled: 24, leftMonitoring: 1, leftResearch: 0 });
    expect(forResearch.scope).toMatchObject({ enrolled: 24, leftMonitoring: 1, leftResearch: 2 });
    const codes = (rows: Record<string, string>[]) => rows.map((r) => r.participant_id);
    expect(codes(monitoring.rows)).not.toContain("UJI-0");
    expect(codes(monitoring.rows)).toContain("UJI-1");
    expect(codes(forResearch.rows)).toHaveLength(21);
    for (const code of ["UJI-0", "UJI-1", "UJI-2"]) expect(codes(forResearch.rows)).not.toContain(code);
  });

  it("keeps assessment versions apart", () => {
    const source = facts({ enrolments: [person("a"), person("b")], scores: [score("a", PRE, 4), score("a", POST, 8, { instrumentVersionId: V2 }), score("b", PRE, 5), score("b", POST, 9)] });
    const wide = file(source, "wide").rows;
    expect(wide[0]).toMatchObject({ score_knowledge_v1_baseline: "4", score_knowledge_v1_post: "", score_knowledge_v2_post: "8", score_knowledge_v1_post_status: "missing" });
    const long = file(source, "long").rows.filter((r) => r.wave === "post");
    expect(long.map((r) => [r.value, r.version])).toEqual([["8", "2"], ["9", "1"]]);
  });

  it("stops text that a spreadsheet would run as a formula", () => {
    const source = facts({ enrolments: [person("a", { groups: { district: "=HYPERLINK(1)", ageBand: "65+", businessSector: null, businessStage: null } })], scores: [score("a", PRE, 4)] });
    const [row] = file(source, "long").rows;
    expect(row).toMatchObject({ district: "'=HYPERLINK(1)", age_band: "65+" });
  });

  it.each(["en", "ms"] as const)("describes every column and variable in %s", (language) => {
    const source = facts({
      enrolments: [person("a")],
      indicators: [PROFIT, CHALLENGES],
      scores: [score("a", PRE, 4), score("a", POST, 8)],
      outcomes: [outcome("a", PRE, -5)],
    });
    const data = programmeData(source);
    const i18n = createI18n(language);
    for (const layout of ["long", "wide"] as const) {
      const header = exportTable(data, source, layout)[0]!;
      const [titles, ...rows] = exportDictionary(i18n, data, source, layout);
      expect(titles).toHaveLength(7);
      const described = rows.map((r) => r[0]);
      expect(described.filter((c) => !String(c).startsWith("variable ="))).toEqual(header);
      if (layout === "long") expect(described).toEqual(expect.arrayContaining(["variable = score_knowledge", "variable = monthly_net_profit", "variable = business_challenges"]));
      for (const row of rows) {
        expect(row.slice(1, 4).every((cell) => typeof cell === "string" && cell.length > 0 && !/^(dictionary|options)\.|[{}\u2014]/.test(cell)), JSON.stringify(row)).toBe(true);
        expect(row[6], "every column says what an empty cell means").toBeTruthy();
      }
    }
  });

  it("explains every empty cell that a recorded value can have", () => {
    const source = facts({
      enrolments: [person("a")],
      indicators: [PROFIT, CHALLENGES],
      scores: [score("a", PRE, 4)],
      outcomes: [outcome("a", PRE, -5, { askedOn: null }), outcome("a", PRE, null, { indicatorId: CHALLENGES.id, state: "recorded", codes: ["capital"], referenceMonth: null, source: "self_reported" })],
    });
    const recorded = file(source, "long").rows.filter((r) => r.status === "recorded");
    expect(recorded.map((r) => r.variable)).toEqual(["score_knowledge", "monthly_net_profit", "business_challenges"]);
    const emptyFor = new Set(recorded.flatMap((r) => Object.keys(r).filter((column) => r[column] === "")));
    const missing = new Map(exportDictionary(createI18n("en"), programmeData(source), source, "long").map((row) => [row[0], row[6]]));
    for (const column of ["value", "codes", "reference_month", "source", "version"]) {
      expect(emptyFor, column).toContain(column);
      expect(missing.get(column), column).toContain("Also empty for variables that do not use this column");
    }
    expect(emptyFor).toContain("recorded_on");
    expect(missing.get("recorded_on")).toContain("Also empty for business values saved before this date was kept");
    expect(missing.get("status")).toBe("Never empty.");
  });
});
