import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/i18n";

const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("texts in English and Bahasa Melayu", () => {
  const keys = Object.keys(MESSAGES.en);

  it("has the same texts in both languages", () => {
    expect(Object.keys(MESSAGES.ms).sort()).toEqual([...keys].sort());
  });

  it("uses the same values in both languages", () => {
    const wrong = keys.filter((key) => names(MESSAGES.en[key]!).join() !== names(MESSAGES.ms[key]!).join());
    expect(wrong).toEqual([]);
  });

  it("leaves no text empty and none with a long dash", () => {
    for (const language of ["en", "ms"] as const) {
      expect(keys.filter((key) => MESSAGES[language][key]!.trim() === "" || MESSAGES[language][key]!.includes("\u2014"))).toEqual([]);
    }
  });

  it("has both forms of every counted text", () => {
    const ones = keys.filter((key) => key.endsWith("_one")).map((key) => key.slice(0, -4));
    const others = keys.filter((key) => key.endsWith("_other")).map((key) => key.slice(0, -6));
    expect(ones.sort()).toEqual(others.sort());
  });

  it("has words for every rule with which the database refuses a change", () => {
    const folder = "supabase/migrations";
    const sql = readdirSync(folder).map((file) => readFileSync(`${folder}/${file}`, "utf8")).join("\n");
    const refusals = new Set([...sql.matchAll(/app\.fail\('([a-z_]+)'/g)].map((m) => m[1]!));
    expect(refusals.size).toBeGreaterThan(50);
    expect([...refusals].filter((key) => !(`errors.db.${key}` in MESSAGES.en))).toEqual([]);
  });
});
