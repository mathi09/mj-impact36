import type { ChangeKind, ParticipantComparison } from "./comparison";
import { mean } from "./exact";
import type { Scale } from "./types";

export interface PairGroup {
  /** People this row stands for. */
  n: number;
  pre: number;
  post: number;
  /** Range of starting scores. The two are equal when everyone in the row has the same scores. */
  from: number;
  to: number;
  change: ChangeKind;
}

export interface PairedGroups {
  /** exact: everyone in a row has the same two scores. band: a row holds a range of starting scores and shows means. */
  kind: "exact" | "band";
  groups: PairGroup[];
}

const BANDS = 10;

/**
 * Rows for the before and after chart. Up to `maxRows` different pairs are
 * shown as they are. With more, people are grouped by where they started.
 */
export function groupPairs(people: ParticipantComparison[], scale: Scale, maxRows = 12): PairedGroups {
  const matched = people.filter((p) => p.match === "matched");
  const change = (pre: number, post: number): ChangeKind =>
    pre === post ? "unchanged" : post > pre === (scale.direction === "higher_is_better") ? "improved" : "declined";

  const exact = new Map<string, PairGroup>();
  for (const p of matched) {
    const key = `${p.pre}|${p.post}`;
    const group = exact.get(key);
    if (group) group.n += 1;
    else exact.set(key, { n: 1, pre: p.pre!, post: p.post!, from: p.pre!, to: p.pre!, change: p.change! });
  }
  if (exact.size <= maxRows) {
    return { kind: "exact", groups: [...exact.values()].sort((a, b) => a.pre - b.pre || a.post - b.post) };
  }

  const size = (scale.max - scale.min) / BANDS;
  const bands = new Map<number, ParticipantComparison[]>();
  for (const p of matched) {
    // The highest score belongs to the last band, not to one of its own.
    const index = Math.min(BANDS - 1, Math.floor((p.pre! - scale.min) / size + 1e-9));
    bands.set(index, [...(bands.get(index) ?? []), p]);
  }
  return {
    kind: "band",
    groups: [...bands]
      .sort(([a], [b]) => a - b)
      .map(([index, members]) => {
        const pre = mean(members.map((p) => p.pre!))!;
        const post = mean(members.map((p) => p.post!))!;
        return { n: members.length, pre, post, from: scale.min + index * size, to: scale.min + (index + 1) * size, change: change(pre, post) };
      }),
  };
}
