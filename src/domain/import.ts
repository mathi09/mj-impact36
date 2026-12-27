/**
 * Reads a participant list from a CSV file. The browser uses it to match
 * columns, the server uses it again on the same bytes and decides alone.
 */
import Papa from "papaparse";
import { parseMalaysianDate } from "./dates";
import { AGE_BANDS, BUSINESS_SECTORS, BUSINESS_STAGES, CONSENT_PURPOSES, type ConsentPurpose, type Language } from "./options";
import { looksLikeIdentityNumber, normalisePhone } from "./person";

/** The database refuses longer lists as well. */
const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export const IMPORT_FIELDS = [
  "full_name",
  "phone",
  "registration_ref",
  "district",
  "age_band",
  "business_sector",
  "business_stage",
  "preferred_language",
  "consent_programme_monitoring",
  "consent_future_contact",
  "consent_research_use",
  "consent_identifiable_stories",
  "consent_photographs",
  "consent_date",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Position of the chosen column for each field. */
export type ColumnMapping = Partial<Record<ImportField, number>>;

export type FileProblem = "tooBig" | "tooLong" | "notUtf8" | "noRows" | "broken";
export class ImportFileError extends Error {
  constructor(
    readonly problem: FileProblem,
    readonly row?: number,
  ) {
    super(problem);
    this.name = "ImportFileError";
  }
}

export interface CsvTable {
  header: string[];
  /** `number` is the row as numbered in a spreadsheet, where the header is row 1. */
  rows: { number: number; cells: string[] }[];
}

/** Excel writes semicolons on some computers. The header line shows which separator the file uses. */
function separatorOf(text: string): string {
  const width = (delimiter: string) => Papa.parse<string[]>(text, { delimiter, preview: 1, skipEmptyLines: "greedy" }).data[0]?.length ?? 0;
  return [",", ";", "\t"].reduce((best, next) => (width(next) > width(best) ? next : best));
}

export function readCsv(bytes: Uint8Array, maxRows = MAX_IMPORT_ROWS): CsvTable {
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new ImportFileError("tooBig");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ImportFileError("notUtf8");
  }
  if (text.includes("\u0000")) throw new ImportFileError("notUtf8");
  const { data, errors } = Papa.parse<string[]>(text, { delimiter: separatorOf(text) });
  const quote = errors.find((e) => e.type === "Quotes");
  if (quote) throw new ImportFileError("broken", (quote.row ?? 0) + 1);

  const isEmpty = (cells: string[]) => cells.every((c) => c.trim() === "");
  const start = data.findIndex((cells) => !isEmpty(cells));
  if (start < 0) throw new ImportFileError("noRows");
  const header = data[start]!.map((c) => c.trim());
  while (header.length > 1 && header.at(-1) === "") header.pop();
  const rows: CsvTable["rows"] = [];
  data.forEach((cells, index) => {
    if (index <= start || isEmpty(cells)) return;
    if (cells.slice(header.length).some((c) => c.trim() !== "")) throw new ImportFileError("broken", index + 1);
    // Excel leaves out empty cells at the end of a row, so a shorter row is complete.
    rows.push({ number: index + 1, cells: header.map((_, i) => (cells[i] ?? "").trim()) });
  });
  if (rows.length === 0) throw new ImportFileError("noRows");
  if (rows.length > maxRows) throw new ImportFileError("tooLong");
  return { header, rows };
}

/** Lower case letters and digits only, to compare what people write with the words of the application. */
export const plain = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Other headings people use. The labels of both languages are added by the caller. */
const HEADINGS: Record<ImportField, string[]> = {
  full_name: ["name", "nama", "participant name", "nama peserta"],
  phone: ["phone", "phone number", "mobile", "telephone", "hp", "tel", "telefon", "no telefon", "nombor telefon", "whatsapp"],
  registration_ref: ["reference", "registration number", "registration no", "ref", "rujukan", "no pendaftaran", "nombor pendaftaran"],
  district: ["daerah"],
  age_band: ["age", "age group", "umur", "kumpulan umur"],
  business_sector: ["sector", "sektor", "business type", "jenis perniagaan"],
  business_stage: ["stage", "peringkat"],
  preferred_language: ["language", "bahasa"],
  consent_programme_monitoring: ["monitoring permission"],
  consent_future_contact: ["contact permission"],
  consent_research_use: ["research permission"],
  consent_identifiable_stories: ["stories permission"],
  consent_photographs: ["photo permission"],
  consent_date: ["permission date", "consent date", "tarikh kebenaran"],
};

export function guessMapping(header: string[], labels: Record<ImportField, string[]>): ColumnMapping {
  const mapping: ColumnMapping = {};
  const names = header.map(plain);
  for (const field of IMPORT_FIELDS) {
    const wanted = new Set([field, ...labels[field], ...HEADINGS[field]].map(plain));
    const index = names.findIndex((name, i) => wanted.has(name) && !Object.values(mapping).includes(i));
    if (index >= 0) mapping[field] = index;
  }
  return mapping;
}

export type RowProblem =
  | "nameMissing"
  | "nameTooShort"
  | "nameTooLong"
  | "nameIdentity"
  | "phone"
  | "identity"
  | "referenceTooLong"
  | "district"
  | "ageBand"
  | "sector"
  | "stage"
  | "language"
  | "consent"
  | "consentDate"
  | "consentDateFuture";

export interface ImportPerson {
  full_name: string;
  phone: string | null;
  registration_ref: string | null;
  district: string | null;
  age_band: string | null;
  business_sector: string | null;
  business_stage: string | null;
  preferred_language: Language | null;
  consents: Partial<Record<ConsentPurpose, "granted" | "declined">>;
  consent_date: string | null;
}

/** What a list may contain. Codes and the labels of both languages are accepted. */
export interface ImportOptions {
  districts: string[];
  today: string;
  sectors: Record<string, string[]>;
  stages: Record<string, string[]>;
}

const YES = new Set(["yes", "y", "ya", "true", "1", "setuju", "agree", "agrees"]);
const NO = new Set(["no", "n", "tidak", "false", "0", "tidak setuju", "disagree", "does not agree"]);
const LANGUAGE_NAMES: Record<Language, string[]> = { en: ["en", "english", "bahasa inggeris", "inggeris"], ms: ["ms", "bm", "malay", "melayu", "bahasa melayu", "bahasa malaysia"] };

function pickCode(value: string, codes: readonly string[], labels: Record<string, string[]>): string | undefined {
  const wanted = plain(value);
  return codes.find((code) => [code, ...(labels[code] ?? [])].some((name) => plain(name) === wanted));
}

export function readPerson(cells: string[], mapping: ColumnMapping, options: ImportOptions): { data: ImportPerson; errors: RowProblem[] } {
  const errors: RowProblem[] = [];
  const cell = (field: ImportField): string => {
    const index = mapping[field];
    return index === undefined ? "" : (cells[index] ?? "").trim();
  };
  /** Empty stays empty. Text that is not on the list is an error, never a guess. */
  const coded = (field: ImportField, problem: RowProblem, find: (text: string) => string | undefined): string | null => {
    const text = cell(field);
    if (!text) return null;
    const code = find(text);
    if (!code) errors.push(problem);
    return code ?? null;
  };

  const full_name = cell("full_name").replace(/\s+/g, " ");
  if (!full_name) errors.push("nameMissing");
  else if (full_name.length < 2) errors.push("nameTooShort");
  if (full_name.length > 120) errors.push("nameTooLong");
  if (looksLikeIdentityNumber(full_name)) errors.push("nameIdentity");
  const phone = coded("phone", "phone", (text) => normalisePhone(text) ?? undefined);
  const registration_ref = cell("registration_ref") || null;
  if (looksLikeIdentityNumber(registration_ref)) errors.push("identity");
  if (registration_ref && registration_ref.length > 40) errors.push("referenceTooLong");
  const district = coded("district", "district", (text) => options.districts.find((d) => plain(d) === plain(text)));
  const age_band = coded("age_band", "ageBand", (text) => AGE_BANDS.find((b) => plain(b) === plain(text) && b.endsWith("+") === text.includes("+")));
  const business_sector = coded("business_sector", "sector", (text) => pickCode(text, BUSINESS_SECTORS, options.sectors));
  const business_stage = coded("business_stage", "stage", (text) => pickCode(text, BUSINESS_STAGES, options.stages));
  const preferred_language = coded("preferred_language", "language", (text) => pickCode(text, ["en", "ms"], LANGUAGE_NAMES)) as Language | null;

  const consents: ImportPerson["consents"] = {};
  let unclear = false;
  for (const purpose of CONSENT_PURPOSES) {
    const text = plain(cell(`consent_${purpose}`));
    if (!text) continue;
    if (YES.has(text)) consents[purpose] = "granted";
    else if (NO.has(text)) consents[purpose] = "declined";
    else unclear = true;
  }
  if (unclear) errors.push("consent");

  const dateText = cell("consent_date");
  const consent_date = dateText ? parseMalaysianDate(dateText) : null;
  if ((dateText && !consent_date) || (!dateText && Object.keys(consents).length > 0)) errors.push("consentDate");
  if (consent_date && consent_date > options.today) errors.push("consentDateFuture");

  return {
    data: { full_name, phone, registration_ref, district, age_band, business_sector, business_stage, preferred_language, consents, consent_date },
    errors,
  };
}

/** The same person's row gives the same text, whatever the file name, column order or spacing. The server hashes it. */
export const rowIdentity = (person: ImportPerson): string =>
  JSON.stringify([
    plain(person.full_name),
    person.phone,
    person.registration_ref?.toLowerCase() ?? null,
    person.district,
    person.age_band,
    person.business_sector,
    person.business_stage,
    person.preferred_language,
    CONSENT_PURPOSES.map((p) => person.consents[p] ?? null),
    person.consent_date,
  ]);
