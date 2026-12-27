/**
 * The texts of the screens as a spreadsheet, so that somebody who does not
 * program can correct the Malay ones, and their corrections back into
 * src/i18n/messages. Nothing is written unless every correction fits.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { safeText, toCsv } from "../../src/domain/csv";
import { ImportFileError, readCsv, type FileProblem } from "../../src/domain/import";

export const COLUMNS = ["Key", "Page", "English", "Bahasa Melayu", "Better wording", "Remark"];

/** Groups of texts without a page title of their own. */
const PAGES: Record<string, string> = {
  app: "Every page",
  common: "Words used on many pages",
  form: "Forms",
  errors: "Error messages",
  nav: "Menu",
  auth: "Signing in",
  options: "Lists to choose from",
  filters: "Filters",
  report: "Inside a report",
  dictionary: "Inside the data dictionary",
  members: "People and access",
  notices: "Permission notices",
  measures: "Measures",
  audit: "Change history",
  retention: "Retention review",
  mail: "Email messages",
};

interface Place {
  file: string;
  start: number;
  end: number;
  text: string;
}

/** Every text of one language with its place in the source files. */
function placesOf(folder: string, language: "en" | "ms"): Map<string, Place> {
  const places = new Map<string, Place>();
  for (const name of readdirSync(folder).filter((name) => name !== "index.ts").sort()) {
    const file = `${folder}/${name}`;
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
    const walk = (value: ts.Expression, key: string): void => {
      if (ts.isStringLiteralLike(value)) {
        places.set(key, { file, start: value.getStart(source), end: value.getEnd(), text: value.text });
      } else if (ts.isObjectLiteralExpression(value)) {
        for (const property of value.properties) {
          if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) throw new Error(`${file}: ${key} holds something other than texts.`);
          walk(property.initializer, key ? `${key}.${property.name.text}` : property.name.text);
        }
      } else throw new Error(`${file}: ${key} is not a plain text.`);
    };
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const { name: variable, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(variable) && variable.text === language && initializer) walk(initializer, "");
      }
    }
  }
  return places;
}

export function textsAsCsv(folder: string): string {
  const [en, ms] = [placesOf(folder, "en"), placesOf(folder, "ms")];
  const pageOf = (key: string) => PAGES[key.split(".")[0]!] ?? en.get(`${key.split(".")[0]}.title`)?.text ?? "";
  return toCsv([COLUMNS, ...[...en].map(([key, { text }]) => [key, pageOf(key), text, ms.get(key)?.text ?? "", "", ""])]);
}

export interface Corrections {
  /** Key and new text, only where something changes. */
  changes: { key: string; from: string; to: string }[];
  remarks: { row: number; key: string; remark: string }[];
  /** One sentence for each row that does not fit. */
  problems: string[];
}

const FILE_PROBLEMS: Record<FileProblem, string> = {
  tooBig: "The file is too big.",
  tooLong: "The file has too many rows.",
  notUtf8: "The special letters of this file cannot be read. Save it again as CSV UTF-8.",
  noRows: "The file has no rows.",
  broken: "A quotation mark or a column is out of place. Save the file again from the spreadsheet",
};

function open(bytes: Uint8Array): ReturnType<typeof readCsv> {
  try {
    return readCsv(bytes, 10_000);
  } catch (error) {
    if (!(error instanceof ImportFileError)) throw error;
    throw new Error(error.row ? `${FILE_PROBLEMS[error.problem]} (row ${error.row}).` : FILE_PROBLEMS[error.problem]);
  }
}

const values = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

export function readCorrections(bytes: Uint8Array, folder: string): Corrections {
  const { header, rows } = open(bytes);
  const missing = ["Key", "Bahasa Melayu", "Better wording"].filter((name) => !header.includes(name));
  if (missing.length > 0) throw new Error(`The file has no column "${missing.join('", "')}". Use the file that "npm run texts:export" made.`);
  const ms = placesOf(folder, "ms");
  const result: Corrections = { changes: [], remarks: [], problems: [] };
  const seen = new Set<string>();
  for (const { number, cells } of rows) {
    const cell = (name: string) => cells[header.indexOf(name)] ?? "";
    const [key, from, to, remark] = [cell("Key"), cell("Bahasa Melayu"), cell("Better wording").replace(/\s+/g, " "), cell("Remark")];
    if (remark) result.remarks.push({ row: number, key, remark });
    if (!to) continue;
    const now = ms.get(key)?.text;
    const problem = (text: string) => result.problems.push(`Row ${number} (${key || "no key"}): ${text}`);
    if (now === undefined) problem("there is no text with this key.");
    else if (seen.has(key)) problem("this key has a correction in another row as well.");
    else if (to === now) seen.add(key);
    else if (from !== safeText(now)) problem(`this text was changed after the file was made. It now reads: ${now}`);
    else if (values(to).join() !== values(now).join()) problem(`the parts in curly brackets must stay as they are: ${values(now).join(" ") || "this text has none"}.`);
    else if (to.includes("\u2014")) problem("use a comma, a colon or a full stop instead of a long dash.");
    else {
      seen.add(key);
      result.changes.push({ key, from: now, to });
    }
  }
  return result;
}

export function writeCorrections(changes: Corrections["changes"], folder: string): void {
  const ms = placesOf(folder, "ms");
  const files = new Map<string, (Place & { to: string })[]>();
  for (const { key, to } of changes) {
    const place = ms.get(key)!;
    files.set(place.file, [...(files.get(place.file) ?? []), { ...place, to }]);
  }
  for (const [file, places] of files) {
    // From the end to the start, so that the places before stay where they are.
    const text = places.sort((a, b) => b.start - a.start).reduce((all, { start, end, to }) => all.slice(0, start) + JSON.stringify(to) + all.slice(end), readFileSync(file, "utf8"));
    writeFileSync(file, text);
  }
}
