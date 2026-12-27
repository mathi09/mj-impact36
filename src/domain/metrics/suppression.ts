import type { Breakdown, GroupResult } from "./breakdown";

/**
 * Protects small groups in anything that leaves the organisation.
 *
 * First, a group below the minimum is hidden. Then the module asks whether the
 * hidden part could be worked out from the total: if only one group is hidden,
 * or the hidden groups together are still below the minimum, the next smallest
 * group is hidden as well, and so on.
 */

export interface PublishedGroup {
  key: string | null;
  suppressed: boolean;
  matched: number | null;
  preMean: number | null;
  postMean: number | null;
  gainMean: number | null;
}

export interface PublishedBreakdown {
  dimension: Breakdown["dimension"];
  groups: PublishedGroup[];
  suppressedCount: number;
}

export function indexesToSuppress(sizes: number[], minimum: number): Set<number> {
  const hidden = new Set<number>();
  sizes.forEach((size, index) => {
    if (size < minimum) hidden.add(index);
  });
  if (hidden.size === 0) return hidden;

  const visibleBySize = sizes
    .map((size, index) => ({ size, index }))
    .filter(({ index }) => !hidden.has(index))
    .sort((a, b) => a.size - b.size || a.index - b.index);
  // Groups of nobody hide nothing, so they do not count as cover for another group.
  const cover = () => {
    const people = [...hidden].map((index) => sizes[index]!).filter((size) => size > 0);
    return { groups: people.length, total: people.reduce((a, b) => a + b, 0) };
  };
  while (visibleBySize.length > 0) {
    const { groups, total } = cover();
    if (groups === 0 || (groups > 1 && total >= minimum)) break;
    hidden.add(visibleBySize.shift()!.index);
  }
  return hidden;
}

export function publishBreakdown(breakdown: Breakdown, minimum: number): PublishedBreakdown {
  const hidden = indexesToSuppress(breakdown.groups.map((g) => g.matched), minimum);
  return {
    dimension: breakdown.dimension,
    suppressedCount: hidden.size,
    groups: breakdown.groups.map((group: GroupResult, index): PublishedGroup =>
      hidden.has(index)
        ? { key: group.key, suppressed: true, matched: null, preMean: null, postMean: null, gainMean: null }
        : { key: group.key, suppressed: false, matched: group.matched, preMean: group.preMean, postMean: group.postMean, gainMean: group.gainMean },
    ),
  };
}

/**
 * Two published groups, one inside the other, reveal the people in between.
 * That is safe only if nobody is in between or at least the minimum are.
 */
export const differenceIsSafe = (larger: number, smaller: number, minimum: number): boolean =>
  larger === smaller || Math.abs(larger - smaller) >= minimum;
