import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** A new page about one participant must not forget to leave its line in the record of who opened them. */
describe("the record of who opened a participant", () => {
  const pages = globSync("src/app/**/page.tsx").map((path) => ({ path, code: readFileSync(path, "utf8") }));

  it("is kept by every page that loads one person", () => {
    const personal = pages.filter((p) => /\b(loadParticipant|loadEnrolment|loadFollowUp|loadResponse)\(/.test(p.code));
    expect(personal.length).toBeGreaterThanOrEqual(6);
    expect(personal.filter((p) => !p.code.includes("noteReading(session, ")).map((p) => p.path)).toEqual([]);
  });
});
