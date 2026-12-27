import { describe, expect, it } from "vitest";
import type { ProgrammeFacts } from "@/domain/metrics";
import { buildReport, type ReportRequest } from "@/domain/report/build";
import { canonical, type Block, type ReportDocument } from "@/domain/report/document";
import { facts, filters, FU30, outcome, person, POST, PRE, PROFIT, programmeData, score, SPECIFIED_PAIRS, specifiedProgramme } from "../helpers/facts";

const request = (overrides: Partial<ReportRequest> = {}): ReportRequest => ({ title: "Test report", version: 1, language: "en", nextSteps: null, limitations: null, filters: filters(), ...overrides });
const build = (source: ProgrammeFacts, overrides: Partial<ReportRequest> = {}, minGroupSize = 5) =>
  buildReport(request(overrides), { organisation: { name: "Organisasi Contoh", isSynthetic: true, minGroupSize }, data: programmeData(source) });
const section = (report: ReportDocument, id: string) => report.sections.find((s) => s.id === id);
const blocks = <T extends Block["type"]>(report: ReportDocument, type: T) => report.sections.flatMap((s) => s.blocks).filter((b): b is Extract<Block, { type: T }> => b.type === type);

/** Every word a reader sees, without the names of the fields. */
const texts = (value: unknown): string[] => (typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.entries(value).filter(([key]) => !["type", "kind", "key", "id", "change"].includes(key)).flatMap(([, v]) => texts(v)) : []);

/** People with the same gain, so that a wrong mean is easy to see. */
const group = (prefix: string, cohortId: string, n: number, pre: number, post: number, groups: Partial<ReturnType<typeof person>["groups"]> = {}) => ({
  enrolments: Array.from({ length: n }, (_, i) => person(`${prefix}${i}`, { cohortId, groups: { district: null, ageBand: null, businessSector: null, businessStage: null, ...groups } })),
  scores: Array.from({ length: n }, (_, i) => [score(`${prefix}${i}`, PRE, pre), score(`${prefix}${i}`, POST, post)]).flat(),
});
const combine = (...groups: ReturnType<typeof group>[]) => facts({ enrolments: groups.flatMap((g) => g.enrolments), scores: groups.flatMap((g) => g.scores) });

describe("the specified programme", () => {
  const { internal, external, members } = build(specifiedProgramme());

  it.each([
    ["internal", internal],
    ["funder", external],
  ])("gives the required numbers in the %s copy", (_, report) => {
    expect(report.figures).toMatchObject({ enrolled: 24, eligible: 24, matched: 20, improved: 20, unchanged: 0, declined: 0 });
    expect(report.figures.preMean).toBeCloseTo(4.65, 10);
    expect(report.figures.postMean).toBeCloseTo(9.2, 10);
    expect(report.figures.gainMean).toBeCloseTo(4.55, 10);
    expect(report.figures.targets).toEqual([
      { label: "More than 50%", met: 18, of: 20 },
      { label: "At least 50%", met: 20, of: 20 },
    ]);
    const stats = blocks(report, "stats")[0]!.items.map((i) => [i.value, i.detail]);
    expect(stats[0]![0]).toBe("24");
    expect(stats[1]).toEqual(["83.33%", "20 of 24 eligible participants"]);
    expect(stats[2]![0]).toBe("+4.55 points");
    expect(stats[2]![1]).toContain("4.65");
    expect(stats[2]![1]).toContain("9.20");
    expect(stats[3]).toEqual(["90.00%", "18 of 20"]);
  });

  it("counts everyone who may be counted, and says who is matched", () => {
    expect(members).toHaveLength(24);
    expect(members.filter((m) => m.is_matched)).toHaveLength(20);
  });

  it("shows each pair to staff only", () => {
    const pairs = blocks(internal, "paired")[0]!.chart;
    expect(pairs.kind).toBe("people");
    expect(pairs.rows.map((r) => [r.pre, r.post, r.people])).toEqual(expect.arrayContaining(SPECIFIED_PAIRS.map(([pre, post, n]) => [pre, post, String(n)])));
    const means = blocks(external, "paired")[0]!.chart;
    expect(means.kind).toBe("groups");
    expect(means.rows.map((r) => r.people)).toEqual(["Everyone matched", "A Cohort A", "B Cohort B"]);
    expect(means.rows[0]).toMatchObject({ from: "4.65", to: "9.20", gain: "+4.55" });
    // The lowest and highest gain belong to single people.
    expect(canonical(internal)).toContain("Individual gains");
    expect(canonical(external)).not.toContain("Individual gains");
  });

  it("never holds a person's identifier", () => {
    for (const report of [internal, external]) expect(canonical(report)).not.toMatch(/"p\d+"|participant-|UJ-\d|UJI-\d/);
  });

  it("is written in the language of the report", () => {
    const malay = build(specifiedProgramme(), { language: "ms" });
    expect(malay.internal.sections.map((s) => s.title)).toContain("Keputusan utama");
    expect(blocks(malay.external, "stats")[0]!.items[2]!.value).toBe("+4.55 mata");
    expect(malay.external.figures.targets[0]!.label).toBe("Lebih daripada 50%");
    // No English words may be left over in the fixed texts. The objectives are the manager's own words.
    const fixed = texts([malay.internal.sections, malay.external.sections]).filter((line) => !line.includes("Test the report"));
    expect(fixed.length).toBeGreaterThan(100);
    expect(fixed.filter((line) => /\b(the|people|score|before|after|eligible|matched|training)\b/i.test(line))).toEqual([]);
  });
});

describe("small groups in the funder copy", () => {
  it("leaves out a district below the minimum, and a second one that would reveal it", () => {
    const source = combine(
      group("a", "cohort-a", 8, 4, 8, { district: "Kubang Pasu" }),
      group("b", "cohort-a", 6, 4, 9, { district: "Baling" }),
      group("c", "cohort-b", 2, 1, 10, { district: "Langkawi" }),
      group("d", "cohort-b", 9, 5, 9, { district: "Kulim" }),
    );
    const { internal, external } = build(source);
    const text = canonical(external);
    expect(canonical(internal)).toContain("Langkawi");
    expect(text).not.toContain("Langkawi");
    expect(text).not.toContain("Baling");
    expect(text).toContain("Kubang Pasu");
    expect(text).toContain("Kulim");
    expect(text).toContain("could point to fewer than 5 people");
  });

  it("hides results of a report on one cohort when that cohort is small", () => {
    const source = combine(group("a", "cohort-a", 9, 4, 8), group("b", "cohort-b", 3, 2, 7));
    const { internal, external } = build(source, { filters: filters({ cohortId: "cohort-b" }) });
    expect(internal.figures.gainMean).toBe(5);
    expect(external.figures).toMatchObject({ enrolled: 3, matched: 3, preMean: null, postMean: null, gainMean: null, improved: null, targets: [] });
    expect(blocks(external, "paired")).toHaveLength(0);
    expect(blocks(external, "change")).toHaveLength(0);
    expect(canonical(section(external, "main"))).not.toContain("+5.00");
  });

  it("hides results of a large cohort when the rest of the programme is small", () => {
    // Together with a report on the whole programme, these results would reveal the other three people.
    const source = combine(group("a", "cohort-a", 9, 4, 8), group("b", "cohort-b", 3, 2, 7));
    const { internal, external } = build(source, { filters: filters({ cohortId: "cohort-a" }) });
    expect(internal.figures.gainMean).toBe(4);
    expect(external.figures.gainMean).toBeNull();
    expect(canonical(external)).toContain("Score results are left out");
  });

  it("does not reveal the groups of another cohort", () => {
    const source = combine(group("a", "cohort-a", 9, 4, 8, { district: "Kulim" }), group("b", "cohort-b", 9, 2, 7, { district: "Baling" }));
    const { external } = build(source, { filters: filters({ cohortId: "cohort-a" }) });
    expect(external.figures.gainMean).toBe(4);
    expect(section(external, "groups")).toBeUndefined();
  });

  it("hides money results of a few businesses and says so", () => {
    const source = { ...combine(group("a", "cohort-a", 9, 4, 8)), indicators: [PROFIT] };
    source.outcomes = [0, 1, 2].flatMap((i) => [outcome(`a${i}`, PRE, -120 + i), outcome(`a${i}`, FU30, 345 + i)]);
    const { internal, external } = build(source, { filters: filters({ comparisonWaveId: FU30 }) });
    expect(internal.figures.outcomes).toEqual([{ code: "monthly_net_profit", wave: "fu30", paired: 3, medianChange: 465, totalBefore: -357, totalAfter: 1038 }]);
    expect(external.figures.outcomes).toEqual([]);
    const text = canonical(section(external, "outcomes"));
    expect(text).toContain("Monthly net profit");
    expect(text).not.toMatch(/465|357|1,038/);
  });

  it("does not single out the few people whose score stayed the same or fell", () => {
    const people = combine(group("up", "cohort-a", 9, 4, 8), group("same", "cohort-a", 1, 5, 5), group("down", "cohort-b", 6, 6, 4));
    const { internal, external } = build(people);
    expect(internal.figures).toMatchObject({ matched: 16, improved: 9, unchanged: 1, declined: 6 });
    expect(external.figures).toMatchObject({ matched: 16, improved: 9, unchanged: null, declined: null });
    const parts = (report: ReportDocument) => blocks(report, "change")[0]!.chart.items.map((i) => [i.label, i.count]);
    expect(parts(internal)).toEqual([["Improved", 9], ["Unchanged", 1], ["Went down", 6]]);
    expect(parts(external)).toEqual([["Improved", 9], ["Unchanged or went down", 7]]);
    expect(texts(external.sections).join(" ")).toContain("counted together here, because the separate numbers could point to fewer than 5 people");
    // Nobody unchanged and six who went down points to nobody, so a funder reads both.
    const { external: clear } = build(combine(group("up", "cohort-a", 9, 4, 8), group("down", "cohort-b", 6, 6, 4)));
    expect(parts(clear)).toEqual([["Improved", 9], ["Unchanged", 0], ["Went down", 6]]);
  });

  it("does not let two reports single out one person in the rest of the programme", () => {
    // Five of the six people who went down are in cohort A. Next to the report on everyone, "5" would point to one person in cohort B.
    const people = combine(group("up", "cohort-a", 10, 4, 8), group("down", "cohort-a", 5, 6, 4), group("up-b", "cohort-b", 9, 4, 8), group("down-b", "cohort-b", 1, 6, 4));
    const everyone = build(people).external;
    const cohortA = build(people, { filters: filters({ cohortId: "cohort-a" }) }).external;
    expect(everyone.figures).toMatchObject({ matched: 25, improved: 19, unchanged: 0, declined: 6 });
    expect(cohortA.figures).toMatchObject({ matched: 15, improved: 10, unchanged: null, declined: null });
  });

  it("does not single out the few businesses that earned less, or that started with a loss", () => {
    const source = { ...combine(group("a", "cohort-a", 9, 4, 8)), indicators: [PROFIT] };
    source.outcomes = Array.from({ length: 9 }, (_, i) => [outcome(`a${i}`, PRE, i === 0 ? -50 : 200), outcome(`a${i}`, FU30, i === 8 ? 150 : 300)]).flat();
    const { internal, external } = build(source, { filters: filters({ comparisonWaveId: FU30 }) });
    const direction = (report: ReportDocument) => section(report, "outcomes")!.blocks.flatMap((b) => (b.type === "table" ? b.rows.map((r) => r[5]) : []));
    expect(direction(internal)).toEqual(["8\u00a0/\u00a00\u00a0/\u00a01"]);
    expect(direction(external)).toEqual(["8 up, 1 same or down"]);
    const words = (report: ReportDocument) => texts(section(report, "outcomes")).join(" ");
    expect(words(internal)).toContain("1 business started at zero or below");
    expect(words(external)).toContain("Some businesses started at zero or below");
    expect(words(external)).not.toContain("1 business started");
  });

  it("does not single out the few people who started too high for a target", () => {
    const { internal, external } = build(combine(group("low", "cohort-a", 9, 4, 8), group("high", "cohort-a", 2, 9, 10)));
    const warnings = (report: ReportDocument) => blocks(report, "notice").map((b) => b.text);
    expect(warnings(internal).join(" ")).toContain("2 of 11 people with a baseline started too high");
    expect(warnings(external).join(" ")).toContain("Some people with a baseline started too high");
    expect(warnings(external).join(" ")).not.toContain("2 of 11");
  });

  it("writes small answer counts as a limit", () => {
    const challenges = { ...PROFIT, id: "challenges", code: "business_challenges", valueType: "codes" as const, unit: "CODES", needsMonth: false };
    const source = { ...combine(group("a", "cohort-a", 9, 4, 8)), indicators: [challenges] };
    source.outcomes = Array.from({ length: 9 }, (_, i) => outcome(`a${i}`, PRE, null, { indicatorId: "challenges", state: "recorded", codes: i < 2 ? ["capital", "time"] : ["time"], unit: "CODES", referenceMonth: null, source: "self_reported" }));
    const { internal, external } = build(source);
    const rows = (report: ReportDocument) => section(report, "outcomes")!.blocks.flatMap((b) => (b.type === "table" ? b.rows : []));
    expect(rows(internal)).toEqual([["Capital", "2 (22%)"], ["Time", "9 (100%)"]]);
    expect(rows(external)).toEqual([["Capital", "Fewer than 5"], ["Time", "9 (100%)"]]);
  });

  it("never calls a larger count small when only the rest of the programme is", () => {
    const challenges = { ...PROFIT, id: "challenges", code: "business_challenges", valueType: "codes" as const, unit: "CODES", needsMonth: false };
    const source = { ...combine(group("a", "cohort-a", 9, 4, 8), group("b", "cohort-b", 9, 4, 8)), indicators: [challenges] };
    // Capital: eight people in cohort A and two in cohort B. Time: everyone.
    const answer = (id: string, capital: boolean) => outcome(id, PRE, null, { indicatorId: "challenges", state: "recorded", codes: capital ? ["capital", "time"] : ["time"], unit: "CODES", referenceMonth: null, source: "self_reported" });
    source.outcomes = Array.from({ length: 9 }, (_, i) => [answer(`a${i}`, i < 8), answer(`b${i}`, i < 2)]).flat();
    const rows = (cohortId: string | null) => section(build(source, { filters: filters({ cohortId }) }).external, "outcomes")!.blocks.flatMap((b) => (b.type === "table" ? b.rows : []));
    expect(rows(null)).toEqual([["Capital", "10 (56%)"], ["Time", "18 (100%)"]]);
    expect(rows("cohort-a")).toEqual([["Capital", "Not shown"], ["Time", "9 (100%)"]]);
    expect(rows("cohort-b")).toEqual([["Capital", "Fewer than 5"], ["Time", "9 (100%)"]]);
  });
});

describe("a report without results", () => {
  it("says that nothing is matched and never shows a made-up number", () => {
    const { internal, external } = build(facts({ enrolments: [person("p1"), person("p2")], scores: [score("p1", PRE, 4)] }));
    for (const report of [internal, external]) {
      const text = canonical(report);
      expect(text).toContain("No matched assessments");
      expect(text).not.toMatch(/NaN|Infinity|null points/);
      expect(report.figures.gainMean).toBeNull();
      expect(blocks(report, "paired")).toHaveLength(0);
    }
  });

  it("works for a programme with nobody in it", () => {
    const { internal } = build(facts());
    expect(internal.figures).toMatchObject({ enrolled: 0, eligible: 0, matched: 0 });
    expect(canonical(internal)).not.toMatch(/NaN|Infinity/);
  });
});

describe("permissions", () => {
  const source = specifiedProgramme();
  source.enrolments = source.enrolments.map((e) => (e.enrolmentId === "p1" ? { ...e, permission: "withdrawn" } : e.enrolmentId === "p2" ? { ...e, permission: "declined" } : e));
  const { internal, external, members } = build(source);

  it("counts nobody without permission", () => {
    expect(internal.figures).toMatchObject({ enrolled: 24, eligible: 22, matched: 18 });
    expect(members.map((m) => m.enrolment_id)).not.toContain("p1");
  });

  it("explains the reasons to staff only", () => {
    expect(canonical(internal)).toContain("Reasons: 1 declined, 1 withdrew, 0 not asked or not recorded.");
    expect(canonical(external)).not.toContain("withdrew");
    expect(canonical(external)).toContain("Not eligible for analysis");
  });
});

describe("the manager's own words", () => {
  it("appear in both copies, next to the automatic lines", () => {
    const { internal, external } = build(specifiedProgramme(), { nextSteps: "Hold a photography class.", limitations: "Rain closed one session." });
    for (const report of [internal, external]) {
      expect(canonical(section(report, "next"))).toContain("Hold a photography class.");
      expect(canonical(section(report, "limits"))).toContain("Rain closed one session.");
      expect(canonical(section(report, "limits"))).toContain("4 of 24 eligible participants lack a score");
    }
  });
});

describe("canonical", () => {
  it("does not depend on the order of keys", () => {
    expect(canonical({ b: [1, { d: null, c: "x" }], a: undefined })).toBe(canonical({ b: [1, { c: "x", d: null }] }));
    expect(canonical({ a: 1 })).not.toBe(canonical({ a: 2 }));
    expect(canonical(JSON.parse(JSON.stringify({ a: 4.55, b: "é" })))).toBe(canonical({ b: "é", a: 4.55 }));
  });
});
