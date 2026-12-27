import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Papa from "papaparse";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MESSAGES } from "@/i18n";
import { COLUMNS, readCorrections, textsAsCsv, writeCorrections } from "../../scripts/lib/texts";

const FOLDER = "src/i18n/messages";
const KEY = "common.ofWithPercent";
let folder: string;

/** The file as it comes back from the reviewer, with some cells filled in. */
function filledIn(cells: Record<string, Partial<Record<"to" | "from" | "remark" | "key", string>>>, delimiter = ","): Uint8Array {
  const { data } = Papa.parse<string[]>(textsAsCsv(folder).slice(1), { skipEmptyLines: true });
  for (const row of data) {
    const change = cells[row[0]!];
    if (!change) continue;
    row[4] = change.to ?? "";
    if (change.from !== undefined) row[3] = change.from;
    if (change.remark) row[5] = change.remark;
    if (change.key !== undefined) row[0] = change.key;
  }
  return new TextEncoder().encode(Papa.unparse(data, { delimiter }));
}
const sources = (at: string) => readdirSync(at).map((name) => readFileSync(join(at, name), "utf8"));

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "texts-"));
  cpSync(FOLDER, folder, { recursive: true });
});
afterEach(() => rmSync(folder, { recursive: true }));

describe("the spreadsheet with the texts of the screens", () => {
  it("holds every text in both languages, with the page where it appears", () => {
    const { data } = Papa.parse<string[]>(textsAsCsv(folder).slice(1), { skipEmptyLines: true });
    expect(data[0]).toEqual(COLUMNS);
    expect(Object.fromEntries(data.slice(1).map((row) => [row[0], row[2]]))).toEqual(MESSAGES.en);
    expect(Object.fromEntries(data.slice(1).map((row) => [row[0], row[3]]))).toEqual(MESSAGES.ms);
    expect(data.filter((row) => row[1] === "").map((row) => row[0])).toEqual([]);
  });

  it("changes nothing when it comes back as it was", () => {
    const { changes, problems } = readCorrections(filledIn({}), folder);
    expect({ changes, problems }).toEqual({ changes: [], problems: [] });
  });

  it("puts a correction into the right place and leaves everything else as it was", () => {
    const to = 'Baharu "{n}" daripada {total}: {percent}';
    const { changes, problems, remarks } = readCorrections(filledIn({ [KEY]: { to }, "common.save": { to: "Simpan sekarang", remark: "Shorter?" }, "mail.newPassword": {} }, ";"), folder);
    expect(problems).toEqual([]);
    expect(changes).toEqual([
      { key: KEY, from: MESSAGES.ms[KEY], to },
      { key: "common.save", from: MESSAGES.ms["common.save"], to: "Simpan sekarang" },
    ]);
    expect(remarks).toMatchObject([{ key: "common.save", remark: "Shorter?" }]);

    writeCorrections(changes, folder);
    const { data } = Papa.parse<string[]>(textsAsCsv(folder).slice(1), { skipEmptyLines: true });
    expect(Object.fromEntries(data.slice(1).map((row) => [row[0], row[2]]))).toEqual(MESSAGES.en);
    expect(Object.fromEntries(data.slice(1).map((row) => [row[0], row[3]]))).toEqual({ ...MESSAGES.ms, [KEY]: to, "common.save": "Simpan sekarang" });

    // The way back gives the same files, down to the last space.
    writeCorrections(changes.map(({ key, from, to }) => ({ key, from: to, to: from })), folder);
    expect(sources(folder)).toEqual(sources(FOLDER));
  });

  it("names every correction that does not fit", () => {
    const { changes, problems } = readCorrections(
      filledIn({
        [KEY]: { to: "{n} daripada semua" },
        "common.save": { to: "Simpan", from: "Something older" },
        "common.cancel": { to: "Batal \u2014 sekarang" },
        "common.copy": { to: "Salin teks", key: "common.unknown" },
        "common.date": { to: "Hari" },
      }),
      folder,
    );
    expect(changes.map((c) => c.key)).toEqual(["common.date"]);
    expect(problems.map((p) => p.replace(/^Row \d+ /, ""))).toEqual([
      "(common.cancel): use a comma, a colon or a full stop instead of a long dash.",
      "(common.unknown): there is no text with this key.",
      `(${KEY}): the parts in curly brackets must stay as they are: {n} {percent} {total}.`,
    ]);
  });

  it("refuses a correction of a text that somebody changed in the meantime", () => {
    const { problems } = readCorrections(filledIn({ "common.save": { to: "Simpan sekarang", from: "Simpan data" } }), folder);
    expect(problems).toEqual([expect.stringContaining(`It now reads: ${MESSAGES.ms["common.save"]}`)]);
  });

  it("says in plain words when it is not that file", () => {
    expect(() => readCorrections(new TextEncoder().encode("a,b\n1,2\n"), folder)).toThrow('The file has no column "Key", "Bahasa Melayu", "Better wording"');
    expect(() => readCorrections(new Uint8Array([0x4b, 0xe9, 0x0a, 0x31]), folder)).toThrow("Save it again as CSV UTF-8");
  });
});
