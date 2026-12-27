import { describe, expect, it } from "vitest";
import { differenceIsSafe, indexesToSuppress, publishBreakdown } from "@/domain/metrics";

const hidden = (sizes: number[], minimum = 5) => [...indexesToSuppress(sizes, minimum)].sort((a, b) => a - b);

describe("small group suppression", () => {
  it("leaves groups at or above the minimum alone", () => {
    expect(hidden([10, 10])).toEqual([]);
    expect(hidden([5, 6, 9])).toEqual([]);
  });

  it("hides a second group so a single small one cannot be worked out from the total", () => {
    // 20 people: 8, 6, 4 and 2. The 4 and 2 are hidden and together make 6.
    expect(hidden([8, 6, 4, 2])).toEqual([2, 3]);
    // Hiding only the 3 would give it away as 20 - 9 - 8.
    expect(hidden([9, 8, 3])).toEqual([1, 2]);
  });

  it("keeps hiding while the hidden people together are fewer than the minimum", () => {
    expect(hidden([10, 7, 2, 1])).toEqual([1, 2, 3]);
  });

  it("does not count an empty group as cover for a small one", () => {
    expect(hidden([10, 6, 4, 0])).toEqual([1, 2, 3]);
  });

  it("hides everything when nothing can cover a small group", () => {
    expect(hidden([16, 4])).toEqual([0, 1]);
    expect(hidden([4])).toEqual([0]);
  });

  it("treats every reachable total as protected for all small examples", () => {
    // Checks the promise directly: whatever is hidden is never one group, and never fewer people than the minimum.
    for (let a = 0; a <= 9; a++)
      for (let b = 0; b <= 9; b++)
        for (let c = 0; c <= 9; c++) {
          const sizes = [a, b, c];
          const set = indexesToSuppress(sizes, 5);
          const people = [...set].map((i) => sizes[i]!).filter((n) => n > 0);
          const total = people.reduce((x, y) => x + y, 0);
          const allHidden = sizes.every((n, i) => n === 0 || set.has(i));
          sizes.forEach((n, i) => expect(n >= 5 || set.has(i)).toBe(true));
          if (people.length > 0 && !allHidden) expect(people.length > 1 && total >= 5).toBe(true);
        }
  });

  it("removes the figures of hidden groups, not only their labels", () => {
    const group = (key: string, matched: number) => ({ key, enrolled: matched, eligible: matched, matched, preMean: 4, postMean: 9, gainMean: 5 });
    const published = publishBreakdown({ dimension: "district", groups: [group("alor_setar", 8), group("kulim", 6), group("baling", 4), group("yan", 2)] }, 5);
    expect(published.suppressedCount).toBe(2);
    expect(published.groups[2]).toEqual({ key: "baling", suppressed: true, matched: null, preMean: null, postMean: null, gainMean: null });
    expect(published.groups[0]!.gainMean).toBe(5);
  });

  it("allows a nested group only when the difference is nobody or a large enough group", () => {
    expect(differenceIsSafe(20, 20, 5)).toBe(true);
    expect(differenceIsSafe(20, 15, 5)).toBe(true);
    expect(differenceIsSafe(20, 18, 5)).toBe(false);
  });
});
