import type { I18n } from "@/i18n";
import { axisTicks } from "../metrics/ticks";
import { groupPairs, type ChangeKind, type MatchedResults, type ParticipantComparison, type Scale } from "../metrics";

/**
 * Charts as plain data with the words already chosen. The dashboard, a draft
 * report and a stored report all draw the same object.
 */
export interface PairedChart {
  /** Rows of people with like scores, or rows of named groups with their means. */
  kind: "people" | "groups";
  labels: { people: string; score: string; gain: string; before: string; after: string; flat: string; down: string };
  /** What a row stands for. */
  note: string;
  min: number;
  max: number;
  ticks: { at: number; label: string }[];
  rows: { people: string; start: string | null; pre: number; post: number; from: string; to: string; spoken: string; gain: string; change: ChangeKind }[];
}

const sharedLabels = ({ t }: I18n) => ({
  gain: t("overview.gainShort"),
  before: t("overview.before"),
  after: t("overview.after"),
  flat: t("overview.afterFlat"),
  down: t("overview.afterDown"),
});

export function pairedChart(i18n: I18n, people: ParticipantComparison[], scale: Scale): PairedChart {
  const { t, number } = i18n;
  const { kind, groups } = groupPairs(people, scale);
  const plain = (value: number) => number(value, 2, { trim: true });
  return {
    kind: "people",
    labels: { people: t("overview.chartPeople"), score: t("overview.score"), ...sharedLabels(i18n) },
    note: t(kind === "exact" ? "overview.chartExact" : "overview.chartBand"),
    min: scale.min,
    max: scale.max,
    ticks: axisTicks(scale.min, scale.max).map((at) => ({ at, label: plain(at) })),
    rows: groups.map((g) => ({
      people: number(g.n),
      start: kind === "band" ? t("overview.chartStart", { from: plain(g.from), to: plain(g.to) }) : null,
      pre: g.pre,
      post: g.post,
      from: plain(g.pre),
      to: plain(g.post),
      spoken: t("overview.fromTo", { pre: plain(g.pre), post: plain(g.post) }),
      gain: number(g.post - g.pre, 2, { sign: true, trim: true }),
      change: g.change,
    })),
  };
}

/** Means before and after for named groups. Used where rows of a few people must not appear. */
export function meansChart(i18n: I18n, rows: { label: string; n: number; pre: number; post: number; gain: number }[], scale: Scale): PairedChart {
  const { t, n, number } = i18n;
  const better = scale.direction === "higher_is_better" ? 1 : -1;
  return {
    kind: "groups",
    labels: { people: t("overview.group"), score: t("assessments.meanScore"), ...sharedLabels(i18n) },
    note: t("overview.chartMeans"),
    min: scale.min,
    max: scale.max,
    ticks: axisTicks(scale.min, scale.max).map((at) => ({ at, label: number(at, 2, { trim: true }) })),
    rows: rows.map((row) => ({
      people: row.label,
      start: n("common.people", row.n),
      pre: row.pre,
      post: row.post,
      from: number(row.pre, 2),
      to: number(row.post, 2),
      spoken: t("overview.fromTo", { pre: number(row.pre, 2), post: number(row.post, 2) }),
      gain: number(row.gain, 2, { sign: true }),
      change: row.gain === 0 ? "unchanged" : row.gain * better > 0 ? "improved" : "declined",
    })),
  };
}

export interface ChangeBar {
  label: string;
  items: { key: "up" | "flat" | "down"; label: string; count: number; text: string }[];
}

const share = ({ t, number, percent }: I18n, count: number, total: number): string =>
  t("common.ofWithPercent", { n: number(count), total: number(total), percent: percent(total === 0 ? null : (100 * count) / total) });

/** `together` counts unchanged and went down as one, for a copy that must not single out a few people. */
export function scoreChangeBar(i18n: I18n, results: MatchedResults, together = false): ChangeBar {
  const total = results.improved + results.unchanged + results.declined;
  const item = (key: "up" | "flat" | "down", label: string, count: number) => ({ key, label, count, text: share(i18n, count, total) });
  return {
    label: i18n.t("overview.changeTitle"),
    items: [
      item("up", i18n.t("options.change.improved"), results.improved),
      ...(together
        ? [item("flat", i18n.t("report.notImproved"), results.unchanged + results.declined)]
        : [item("flat", i18n.t("options.change.unchanged"), results.unchanged), item("down", i18n.t("options.change.declined"), results.declined)]),
    ],
  };
}

export function outcomeChangeBar(i18n: I18n, label: string, results: { increased: number; unchanged: number; decreased: number }): ChangeBar {
  const total = results.increased + results.unchanged + results.decreased;
  const item = (key: "up" | "flat" | "down", name: string, count: number) => ({ key, label: name, count, text: share(i18n, count, total) });
  return {
    label,
    items: [
      item("up", i18n.t("outcomes.increased"), results.increased),
      item("flat", i18n.t("outcomes.unchanged"), results.unchanged),
      item("down", i18n.t("outcomes.decreased"), results.decreased),
    ],
  };
}
