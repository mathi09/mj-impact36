/**
 * CSV for people who open it in a spreadsheet.
 *
 * A spreadsheet runs a cell that starts with =, +, - or @ as a formula. Text
 * cells that start like one get an apostrophe in front. Numbers are written as
 * numbers, so a loss of -250 stays -250.
 */
export type CsvCell = string | number | null;

const RISKY = /^[\s\u0000-\u001f\u00a0\u200b\ufeff]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/;

export const safeText = (text: string): string => (RISKY.test(text) ? `'${text}` : text);

function cell(value: CsvCell): string {
  if (value === null) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Only finite numbers can be exported.");
    return String(value);
  }
  const text = safeText(value);
  return /[",;\r\n\t]/.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Starts with a byte order mark, so Excel reads Malay text and names correctly. */
export const toCsv = (rows: CsvCell[][]): string => `\ufeff${rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
