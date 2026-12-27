import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { exportTable } from "@/domain/export";
import { IMPORT_FIELDS } from "@/domain/import";
import { AGE_BANDS, BUSINESS_SECTORS, BUSINESS_STAGES } from "@/domain/options";
import { facts, programmeData } from "../helpers/facts";

const text = readFileSync("docs/DATA_DICTIONARY.md", "utf8");
const source = ts.createSourceFile("database.types.ts", readFileSync("src/lib/database.types.ts", "utf8"), ts.ScriptTarget.Latest, true);

type Node = ts.TypeNode | undefined;
const members = (node: Node) => (node && ts.isTypeLiteralNode(node) ? node.members.filter(ts.isPropertySignature) : []);
const child = (node: Node, name: string): Node => members(node).find((m) => nameOf(m) === name)?.type;
const nameOf = (member: ts.PropertySignature) => (member.name as ts.Identifier | ts.StringLiteral).text;

const database = source.statements.filter(ts.isTypeAliasDeclaration).find((s) => s.name.text === "Database")!.type;
const schema = child(database, "public");
const tables = new Map(members(child(schema, "Tables")).map((t) => [nameOf(t), members(child(t.type, "Row")).map(nameOf)]));
const enums = new Map(
  members(child(schema, "Enums")).map((e) => {
    const values: string[] = [];
    e.type?.forEachChild(function visit(node) {
      if (ts.isStringLiteral(node)) values.push(node.text);
      node.forEachChild(visit);
    });
    if (e.type && ts.isLiteralTypeNode(e.type) && ts.isStringLiteral(e.type.literal)) values.push(e.type.literal.text);
    return [nameOf(e), values];
  }),
);

/** The part of the document about one table: from its heading to the next one. */
const sections = new Map([...text.matchAll(/^#### `(\w+)`\n([\s\S]*?)(?=^#{3,4} )/gm)].map((m) => [m[1]!, m[2]!]));
const named = (part: string, name: string) => part.includes(`\`${name}\``);

describe("docs/DATA_DICTIONARY.md", () => {
  it("describes every table, and no table that is gone", () => {
    expect(tables.size).toBeGreaterThan(30);
    expect([...sections.keys()].sort()).toEqual([...tables.keys()].sort());
    expect(text).toContain(`The database has ${tables.size} tables`);
  });

  it("names every column in the section of its table, and no column that is gone", () => {
    for (const [table, columns] of tables) {
      const part = sections.get(table)!;
      expect(columns.filter((c) => !named(part, c)), table).toEqual([]);
      const listed = [...part.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]!);
      expect(listed.filter((c) => !columns.includes(c)), table).toEqual([]);
    }
  });

  it("names every coded value", () => {
    const lists = text.slice(text.indexOf("## 4. Coded lists"), text.indexOf("## 5. Database tables"));
    expect(enums.size).toBeGreaterThan(20);
    for (const [name, values] of enums) {
      expect(values.length, name).toBeGreaterThan(1);
      expect(values.filter((v) => !named(lists, v)), name).toEqual([]);
    }
    for (const value of [...AGE_BANDS, ...BUSINESS_SECTORS, ...BUSINESS_STAGES]) expect(named(lists, value), value).toBe(true);
  });

  it("names every column of the data file and every field of the import", () => {
    const files = text.slice(text.indexOf("## 2. Data files"), text.indexOf("## 3. Participant list"));
    const data = facts();
    for (const column of exportTable(programmeData(data), data, "long")[0]!) expect(named(files, String(column)), String(column)).toBe(true);
    const list = text.slice(text.indexOf("## 3. Participant list"), text.indexOf("## 4. Coded lists"));
    for (const field of IMPORT_FIELDS) expect(named(list, field), field).toBe(true);
  });
});
