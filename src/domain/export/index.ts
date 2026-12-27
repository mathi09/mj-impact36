/**
 * The CSV of outcomes and its data dictionary.
 *
 * People appear under a random code that exists only inside their programme.
 * Names, contact details, notes and database identifiers never reach this file:
 * the facts it reads do not hold them.
 */
import type { IndicatorInfo, ProgrammeData, VersionInfo, WaveInfo } from "@/data/facts";
import { currentVersion } from "@/data/facts";
import type { I18n, MessageKey } from "@/i18n";
import { unitText } from "@/i18n/values";
import type { CsvCell } from "../csv";
import { scopeToCohort, scopeToPeople, type EnrolmentFact, type Id, type OutcomeFact, type ProgrammeFacts, type ScoreFact } from "../metrics";
import { AGE_BANDS, BUSINESS_SECTORS, BUSINESS_STAGES } from "../options";

export const EXPORT_PURPOSES = ["monitoring", "research"] as const;
export const EXPORT_LAYOUTS = ["long", "wide"] as const;
export type ExportPurpose = (typeof EXPORT_PURPOSES)[number];
export type ExportLayout = (typeof EXPORT_LAYOUTS)[number];

export interface ExportScope {
  /** Everyone enrolled in the selection, allowed or not. */
  enrolled: number;
  leftMonitoring: number;
  leftResearch: number;
  /** The people in the file and their records. */
  facts: ProgrammeFacts;
}

/** Decides who may be in the file, from the permissions as they are now. */
export function exportScope(all: ProgrammeFacts, research: ReadonlySet<Id>, purpose: ExportPurpose, cohortId: Id | null): ExportScope {
  const selection = scopeToCohort(all, cohortId);
  const monitored = scopeToPeople(selection, (e) => e.permission === "granted");
  const facts = purpose === "research" ? scopeToPeople(monitored, (e) => research.has(e.enrolmentId)) : monitored;
  return {
    enrolled: selection.enrolments.length,
    leftMonitoring: selection.enrolments.length - monitored.enrolments.length,
    leftResearch: monitored.enrolments.length - facts.enrolments.length,
    facts,
  };
}

const PERSON_COLUMNS = ["participant_id", "cohort", "enrolment_status", "district", "age_band", "business_sector", "business_stage"] as const;
const LONG_COLUMNS = [...PERSON_COLUMNS, "wave", "variable", "status", "value", "codes", "unit", "recorded_on", "reference_month", "source", "version"] as const;

type Labels = Pick<ProgrammeData, "cohorts" | "waves" | "versions" | "indicators" | "people" | "programme">;

interface Plan {
  people: { fact: EnrolmentFact; cells: CsvCell[] }[];
  /** Points in time with at least one answer. The first one is always there. */
  waves: WaveInfo[];
  instruments: { code: string; versions: VersionInfo[] }[];
  indicators: IndicatorInfo[];
  score: (enrolmentId: Id, waveId: Id, versionId: Id) => ScoreFact | undefined;
  outcome: (enrolmentId: Id, waveId: Id, indicatorId: Id) => OutcomeFact | undefined;
}

function plan(data: Labels, facts: ProgrammeFacts): Plan {
  const scores = new Map(facts.scores.map((s) => [`${s.enrolmentId} ${s.waveId} ${s.instrumentVersionId}`, s]));
  const outcomes = new Map(facts.outcomes.map((o) => [`${o.enrolmentId} ${o.waveId} ${o.indicatorId}`, o]));
  const answered = new Set([...facts.scores, ...facts.outcomes].map((x) => x.waveId));
  const used = new Set(facts.scores.map((s) => s.instrumentVersionId));
  const current = currentVersion(data);
  const versions = used.size > 0 ? data.versions.filter((v) => used.has(v.id)) : current ? [current] : [];
  const cohort = new Map(data.cohorts.map((c) => [c.id, c.code]));
  const taken = new Set(data.indicators.map((i) => i.code));
  const instruments = [...new Set(versions.map((v) => v.instrument.code))].sort().map((code) => {
    const name = `score_${code.toLowerCase()}`;
    return { code: taken.has(name) ? `${name}_test` : name, versions: versions.filter((v) => v.instrument.code === code).sort((a, b) => a.version - b.version) };
  });
  return {
    // Sorted by the random code, so the order says nothing about who enrolled first.
    people: facts.enrolments
      .map((fact) => ({ fact, code: data.people.get(fact.enrolmentId)!.exportCode }))
      .sort((a, b) => (a.code < b.code ? -1 : 1))
      .map(({ fact, code }) => ({
        fact,
        cells: [code, cohort.get(fact.cohortId) ?? null, fact.status, fact.groups.district, fact.groups.ageBand, fact.groups.businessSector, fact.groups.businessStage],
      })),
    waves: data.waves.filter((w) => w.kind === "baseline" || answered.has(w.id)).sort((a, b) => a.position - b.position),
    instruments,
    indicators: data.indicators,
    score: (e, w, v) => scores.get(`${e} ${w} ${v}`),
    outcome: (e, w, i) => outcomes.get(`${e} ${w} ${i}`),
  };
}

const month = (date: string | null | undefined) => date?.slice(0, 7) ?? null;
/** Values stay empty unless they were recorded, so a refusal never looks like a zero. */
const recorded = <T>(record: { state: string } | undefined, value: T): T | null => (record?.state === "recorded" ? value : null);
const joined = (codes: string[] | null | undefined) => (codes?.length ? codes.join("|") : null);

/** One row for each participant, measurement point and variable. */
function longRows(p: Plan): CsvCell[][] {
  const rows: CsvCell[][] = [];
  for (const { fact, cells } of p.people) {
    for (const wave of p.waves) {
      for (const instrument of p.instruments) {
        const answers = instrument.versions.flatMap((version) => {
          const answer = p.score(fact.enrolmentId, wave.id, version.id);
          return answer ? [{ version, answer }] : [];
        });
        const unit = instrument.versions[0]!.unit_en;
        if (answers.length === 0) rows.push([...cells, wave.code, instrument.code, "missing", null, null, unit, null, null, null, null]);
        for (const { version, answer: a } of answers) {
          rows.push([...cells, wave.code, instrument.code, a.state, recorded(a, a.score), null, version.unit_en, recorded(a, a.assessedOn), null, null, recorded(a, version.version)]);
        }
      }
      for (const indicator of p.indicators) {
        const o = p.outcome(fact.enrolmentId, wave.id, indicator.id);
        const value = indicator.value_type === "codes" ? null : recorded(o, o?.value ?? null);
        const codes = indicator.value_type === "codes" ? recorded(o, joined(o?.codes)) : null;
        rows.push([...cells, wave.code, indicator.code, o?.state ?? "missing", value, codes, o?.unit ?? indicator.unit, recorded(o, o?.askedOn ?? null), recorded(o, month(o?.referenceMonth)), recorded(o, o?.source ?? null), null]);
      }
    }
  }
  return rows;
}

interface WideColumn {
  name: string;
  read: (enrolmentId: Id) => CsvCell;
  about: { part: "value" | "status" | "date" | "month" | "source"; wave: WaveInfo; status: string } & ({ version: VersionInfo } | { indicator: IndicatorInfo });
}

/** One row for each participant. Every answer has its own columns. */
function wideColumns(p: Plan): WideColumn[] {
  const columns: WideColumn[] = [];
  for (const instrument of p.instruments) {
    for (const version of instrument.versions) {
      for (const wave of p.waves) {
        const name = `${instrument.code}_v${version.version}_${wave.code}`;
        const about = { wave, version, status: `${name}_status` };
        const at = (id: Id) => p.score(id, wave.id, version.id);
        columns.push(
          { name, read: (id) => recorded(at(id), at(id)?.score ?? null), about: { ...about, part: "value" } },
          { name: about.status, read: (id) => at(id)?.state ?? "missing", about: { ...about, part: "status" } },
          { name: `${name}_date`, read: (id) => recorded(at(id), at(id)?.assessedOn ?? null), about: { ...about, part: "date" } },
        );
      }
    }
  }
  for (const indicator of p.indicators) {
    for (const wave of p.waves) {
      const name = `${indicator.code}_${wave.code}`;
      const about = { wave, indicator, status: `${name}_status` };
      const at = (id: Id) => p.outcome(id, wave.id, indicator.id);
      const isList = indicator.value_type === "codes";
      columns.push(
        { name, read: (id) => recorded(at(id), isList ? joined(at(id)?.codes) : (at(id)?.value ?? null)), about: { ...about, part: "value" } },
        { name: about.status, read: (id) => at(id)?.state ?? "missing", about: { ...about, part: "status" } },
      );
      columns.push({ name: `${name}_date`, read: (id) => recorded(at(id), at(id)?.askedOn ?? null), about: { ...about, part: "date" } });
      if (indicator.needs_month) columns.push({ name: `${name}_month`, read: (id) => recorded(at(id), month(at(id)?.referenceMonth)), about: { ...about, part: "month" } });
      columns.push({ name: `${name}_source`, read: (id) => recorded(at(id), at(id)?.source ?? null), about: { ...about, part: "source" } });
    }
  }
  return columns;
}

/** The whole file, header first. */
export function exportTable(data: Labels, facts: ProgrammeFacts, layout: ExportLayout): CsvCell[][] {
  const p = plan(data, facts);
  if (layout === "long") return [[...LONG_COLUMNS], ...longRows(p)];
  const columns = wideColumns(p);
  return [[...PERSON_COLUMNS, ...columns.map((c) => c.name)], ...p.people.map(({ fact, cells }) => [...cells, ...columns.map((c) => c.read(fact.enrolmentId))])];
}

/** Describes every column of the file with the same layout and selection. */
export function exportDictionary(i18n: I18n, data: Labels, facts: ProgrammeFacts, layout: ExportLayout): CsvCell[][] {
  const { t, pick, number } = i18n;
  const p = plan(data, facts);
  const list = (entries: (readonly [string, string])[]) => entries.map(([code, label]) => `${code} = ${label}`).join(" | ");
  const plain = (value: number) => number(value, 2, { trim: true });
  const never = t("dictionary.never");
  const optional = t("dictionary.emptyNotRecorded");
  const unless = (column: string) => t("dictionary.emptyByStatus", { column });
  const undated = (column: string) => t("dictionary.emptyOrUndated", { column });

  const about = (column: string, more: { type?: MessageKey; unit?: string; values?: string; missing?: string; label?: string; text?: string }): CsvCell[] => [
    column,
    more.label ?? t(`dictionary.${column}` as MessageKey),
    more.text ?? t(`dictionary.${column}Text` as MessageKey),
    t(more.type ?? "dictionary.codeType"),
    more.unit ?? null,
    more.values ?? null,
    more.missing ?? never,
  ];
  const group = t("dictionary.groupText");
  const header: CsvCell[] = (["column", "label", "description", "type", "unit", "values", "missing"] as const).map((key) => t(`dictionary.${key}`));
  const person: CsvCell[][] = [
    about("participant_id", { type: "dictionary.text" }),
    about("cohort", { values: list(data.cohorts.filter((c) => facts.cohorts.some((f) => f.id === c.id)).map((c) => [c.code, c.name])) }),
    about("enrolment_status", { values: list((["active", "completed", "withdrawn"] as const).map((v) => [v, t(`options.enrolment.${v}`)])) }),
    about("district", { type: "dictionary.text", missing: optional, text: group }),
    about("age_band", { values: AGE_BANDS.join(" | "), missing: optional, text: group }),
    about("business_sector", { values: list(BUSINESS_SECTORS.map((v) => [v, t(`options.sector.${v}`)])), missing: optional, text: group }),
    about("business_stage", { values: list(BUSINESS_STAGES.map((v) => [v, t(`options.stage.${v}`)])), missing: optional, text: group }),
  ];

  const scoreText = (v: VersionInfo) =>
    t("dictionary.scoreText", { min: plain(v.score_min), max: plain(v.score_max), direction: t(`options.direction.${v.direction}`) });
  const range = (min: number | null, max: number | null) =>
    min !== null && max !== null
      ? t("dictionary.range", { min: plain(min), max: plain(max) })
      : min !== null
        ? t("dictionary.rangeFrom", { min: plain(min) })
        : max !== null
          ? t("dictionary.rangeTo", { max: plain(max) })
          : t("dictionary.rangeAny");
  const choices = (i: IndicatorInfo) => list(i.options.map((o) => [o.code, o[i18n.language]]));
  const typeOf = (i: IndicatorInfo): MessageKey => (i.value_type === "codes" ? "dictionary.codesType" : i.value_type === "count" ? "dictionary.whole" : "dictionary.number");
  const valuesOf = (i: IndicatorInfo) => (i.value_type === "codes" ? choices(i) : range(i.value_min, i.value_max));
  const waveList = list(p.waves.map((w) => [w.code, pick(w, "label")]));

  if (layout === "long") {
    const variables: CsvCell[][] = [
      ...p.instruments.flatMap((instrument) =>
        instrument.versions.map((v): CsvCell[] => [
          `variable = ${instrument.code}${instrument.versions.length > 1 ? `, version = ${v.version}` : ""}`,
          pick(v.instrument, "name"),
          scoreText(v),
          t("dictionary.number"),
          pick(v, "unit"),
          range(v.score_min, v.score_max),
          unless("status"),
        ]),
      ),
      ...p.indicators.map((i): CsvCell[] => [`variable = ${i.code}`, pick(i, "label"), t("dictionary.indicatorText"), t(typeOf(i)), unitText(i18n, i.unit), valuesOf(i), unless("status")]),
    ];
    const units = [
      ...new Map([
        ...p.instruments.flatMap((x) => x.versions.map((v) => [v.unit_en, pick(v, "unit")] as const)),
        ...p.indicators.map((i) => [i.unit, unitText(i18n, i.unit)] as const),
      ]),
    ];
    // A long row fills only the columns that suit its variable. A score has no reference month, for example.
    const unlessUsed = t("dictionary.emptyOrUnused", { column: "status" });
    return [
      header,
      ...person,
      about("wave", { values: waveList }),
      about("variable", { values: list([...p.instruments.map((x) => [x.code, pick(x.versions[0]!.instrument, "name")] as const), ...p.indicators.map((i) => [i.code, pick(i, "label")] as const)]) }),
      about("status", { values: t("dictionary.statusValues") }),
      about("value", { type: "dictionary.number", missing: unlessUsed }),
      about("codes", { type: "dictionary.codesType", missing: unlessUsed }),
      about("unit", { label: t("dictionary.unitLabel"), values: list(units) }),
      about("recorded_on", { type: "dictionary.dateType", missing: undated("status") }),
      about("reference_month", { type: "dictionary.monthType", missing: unlessUsed }),
      about("source", { values: t("dictionary.sourceValues"), missing: unlessUsed }),
      about("version", { type: "dictionary.whole", missing: unlessUsed }),
      ...variables,
    ];
  }

  return [
    header,
    ...person,
    ...wideColumns(p).map(({ name, about: a }): CsvCell[] => {
      const isScore = "version" in a;
      const label = isScore ? pick(a.version.instrument, "name") : pick(a.indicator, "label");
      const at = { measure: isScore ? t("assessments.versionName", { name: label, version: a.version.version }) : label, wave: pick(a.wave, "label") };
      const row = (text: MessageKey, type: MessageKey, values: string | null, missing: string, unit: string | null = null): CsvCell[] => [name, label, t(text, at), t(type), unit, values, missing];
      switch (a.part) {
        case "status":
          return row("dictionary.wideStatus", "dictionary.codeType", t("dictionary.statusValues"), never);
        case "date":
          return isScore ? row("dictionary.wideDate", "dictionary.dateType", null, unless(a.status)) : row("dictionary.wideAsked", "dictionary.dateType", null, undated(a.status));
        case "month":
          return row("dictionary.wideMonth", "dictionary.monthType", null, unless(a.status));
        case "source":
          return row("dictionary.wideSource", "dictionary.codeType", t("dictionary.sourceValues"), unless(a.status));
        case "value":
          return isScore
            ? row("dictionary.wideText", "dictionary.number", range(a.version.score_min, a.version.score_max), unless(a.status), pick(a.version, "unit"))
            : row("dictionary.wideText", typeOf(a.indicator), valuesOf(a.indicator), unless(a.status), unitText(i18n, a.indicator.unit));
      }
    }),
  ];
}
