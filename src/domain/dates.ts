import type { IsoDate } from "./metrics/types";

/** All calendar logic uses Malaysian dates, whatever the server's own time zone. */
export const TIME_ZONE = "Asia/Kuala_Lumpur";

const isoParts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export const malaysianDate = (moment: Date = new Date()): IsoDate => isoParts.format(moment);

/** A real day from 1900 to 2199. Whoever types 27 as the year into a date box gets the year 0027, which is never meant. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export const daysBetween = (from: IsoDate, to: IsoDate): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** First day of the month, moved by a number of months. */
export function monthStart(date: IsoDate, offset = 0): IsoDate {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
}

/** Accepts 2027-01-12, 12/1/2027, 12-1-2027 and 12.1.2027. Day comes first, as in Malaysia. */
export function parseMalaysianDate(text: string): IsoDate | null {
  const value = text.trim();
  if (isIsoDate(value)) return value;
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]!.padStart(2, "0")}-${match[1]!.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

const MONTH_NAMES = [
  ["jan", "january", "januari"],
  ["feb", "february", "februari"],
  ["mar", "march", "mac"],
  ["apr", "april"],
  ["may", "mei"],
  ["jun", "june"],
  ["jul", "july", "julai"],
  ["aug", "august", "ogos"],
  ["sep", "sept", "september"],
  ["oct", "october", "okt", "oktober"],
  ["nov", "november"],
  ["dec", "december", "dis", "disember"],
];

/**
 * The first day of a month written as 2027-01, 01/2027, Jan 2027 or Januari 2027.
 * Excel turns all of these into Jan-27, so two digits after a name are a year.
 * A full date stands for its month.
 */
export function parseMonth(text: string): IsoDate | null {
  const value = text.trim().toLowerCase();
  const first = (year: string, month: number) => {
    const day = `${year}-${String(month).padStart(2, "0")}-01`;
    return isIsoDate(day) ? day : null;
  };
  let match = /^(\d{4})[-/.](\d{1,2})$/.exec(value);
  if (match) return first(match[1]!, Number(match[2]));
  match = /^(\d{1,2})[-/.](\d{4})$/.exec(value);
  if (match) return first(match[2]!, Number(match[1]));
  match = /^([a-z]+)[-/. ]*(\d{4}|\d{2})$/.exec(value);
  if (match) return first(match[2]!.length === 2 ? `20${match[2]}` : match[2]!, MONTH_NAMES.findIndex((names) => names.includes(match![1]!)) + 1);
  const date = parseMalaysianDate(value);
  return date && `${date.slice(0, 7)}-01`;
}
