import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIT_GROUPS } from "@/data/audit";
import { MESSAGES } from "@/i18n";

/** Reads the migrations, so a table or column added to the audit trail cannot appear without words. */
const directory = "supabase/migrations";
const sql = readdirSync(directory).sort().map((file) => readFileSync(`${directory}/${file}`, "utf8")).join("\n");
// A later migration can replace a trigger of an earlier one. The last one counts.
const audited = [
  ...new Map([...sql.matchAll(/create trigger \w+_audit after [\w\s]+ on public\.(\w+)\s+for each row execute function app\.audit\('([^']*)'/g)].map((m) => [m[1], m])).values(),
];

describe("change history", () => {
  it("finds the audit triggers", () => {
    expect(audited.length).toBeGreaterThan(20);
  });
  it("puts every audited table in one filter group and gives it a name", () => {
    const grouped = Object.values(AUDIT_GROUPS).flat() as string[];
    expect([...grouped].sort()).toEqual(audited.map((m) => m[1]!).sort());
    for (const table of grouped) expect(MESSAGES.en, table).toHaveProperty([`audit.entity.${table}`]);
  });
  it("has words for every value it stores", () => {
    const columns = new Set(audited.flatMap((m) => m[2]!.split(",").filter(Boolean)));
    const missing = [...columns].filter((c) => !(`audit.field.${c}` in MESSAGES.en) && c !== "review_reason");
    expect(missing).toEqual([]);
  });
});
