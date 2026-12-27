import type { Language } from "../options";
import type { IsoDate } from "../metrics";
import type { ChangeBar, PairedChart } from "./charts";

/**
 * A finished report as plain data. Every word and number is already written
 * out, so an approved report looks the same years later, whatever happens to
 * the records, the texts or the formulas.
 */
export type Block =
  | { type: "text"; text: string; muted?: boolean }
  | { type: "notice"; tone: "info" | "warn"; text: string }
  | { type: "stats"; items: { label: string; value: string; detail: string }[] }
  | { type: "facts"; items: { label: string; value: string }[]; columns: 2 | 3 }
  | { type: "table"; caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] }
  | { type: "paired"; caption: string; chart: PairedChart }
  | { type: "change"; chart: ChangeBar }
  | { type: "list"; items: string[] };

export interface ReportSection {
  id: string;
  title: string;
  blocks: Block[];
}

/** The numbers behind the words, for checking and for spotting later changes. Hidden results are null or left out. */
export interface ReportFigures {
  enrolled: number;
  eligible: number;
  matched: number;
  preMean: number | null;
  postMean: number | null;
  gainMean: number | null;
  gainMedian: number | null;
  improved: number | null;
  unchanged: number | null;
  declined: number | null;
  targets: { label: string; met: number; of: number }[];
  cohorts: { code: string; matched: number; gainMean: number | null }[];
  attendance: { training: number; coaching: number; present: number; marked: number; cameToTraining: number };
  waves: { code: string; recorded: number }[];
  outcomes: { code: string; wave: string; paired: number; medianChange: number; totalBefore: number; totalAfter: number }[];
}

export interface ReportDocument {
  layout: 1;
  /** The external copy is the only one a funder can ever read. */
  audience: "internal" | "external";
  language: Language;
  title: string;
  version: number;
  organisation: string;
  programme: string;
  synthetic: boolean;
  preparedOn: IsoDate;
  formulaVersion: string;
  minGroupSize: number;
  sections: ReportSection[];
  figures: ReportFigures;
}

/** The same value always gives the same text, whatever order a database returns the keys in. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return `{${entries
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
