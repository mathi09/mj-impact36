import { describe, expect, it } from "vitest";
import { guessMapping, IMPORT_FIELDS, ImportFileError, readCsv, readPerson, rowIdentity, type ColumnMapping, type ImportField } from "@/domain/import";

const bytes = (text: string) => new TextEncoder().encode(text);
const labels = Object.fromEntries(IMPORT_FIELDS.map((f) => [f, [] as string[]])) as Record<ImportField, string[]>;
const options = {
  districts: ["Kota Setar", "Kuala Muda"],
  today: "2027-01-12",
  sectors: { food_beverage: ["Food and drinks", "Makanan dan minuman"] },
  stages: { start_up: ["New business", "Perniagaan baharu"] },
};
const problem = (text: string | Uint8Array): [string, number | undefined] => {
  try {
    readCsv(typeof text === "string" ? bytes(text) : text);
  } catch (error) {
    if (error instanceof ImportFileError) return [error.problem, error.row];
    throw error;
  }
  throw new Error("The file was accepted.");
};

describe("reading the file", () => {
  it("keeps spreadsheet row numbers, commas in quotation marks and Malay letters", () => {
    const table = readCsv(bytes('\ufeffNama,Catatan\r\n"Siti, binti Contoh",baik\r\n\r\nNor’aini,"dua\nbaris"\r\n'));
    expect(table.header).toEqual(["Nama", "Catatan"]);
    expect(table.rows).toEqual([
      { number: 2, cells: ["Siti, binti Contoh", "baik"] },
      { number: 4, cells: ["Nor’aini", "dua\nbaris"] },
    ]);
  });
  it("reads files that use semicolons", () => expect(readCsv(bytes("nama;telefon\nAmina;0123456789\n")).rows[0]!.cells).toEqual(["Amina", "0123456789"]));
  it("refuses other encodings, so names are not damaged", () => {
    expect(problem(new Uint8Array([0x6e, 0x61, 0x6d, 0x65, 0x0a, 0x4a, 0x6f, 0x73, 0xe9]))[0]).toBe("notUtf8");
    expect(problem(new Uint8Array([0xff, 0xfe, 0x6e, 0x00]))[0]).toBe("notUtf8");
  });
  it("refuses an empty file and a header without rows", () => {
    expect(problem("\n\n")[0]).toBe("noRows");
    expect(problem("nama,telefon\n")[0]).toBe("noRows");
  });
  it("takes 2,000 people and not one more", () => {
    const list = (people: number) => `nama,telefon\n${"Amina,\n".repeat(people)}`;
    expect(readCsv(bytes(list(2000))).rows).toHaveLength(2000);
    expect(problem(list(2001))[0]).toBe("tooLong");
  });
  it("names the row that has more columns than the header", () => {
    expect(problem("nama,telefon\nBetty,0123456780\nAmina,0123456789,Kota Setar\n")).toEqual(["broken", 3]);
    expect(problem('nama,telefon\n"Amina,0123456789\n')[0]).toBe("broken");
  });
});

describe("rows from a spreadsheet", () => {
  it("may end early, because Excel leaves out the last empty cells of some rows", () => {
    expect(readCsv(bytes("nama,telefon,daerah\nAmina,0123456789,Kota Setar\nBetty\n")).rows[1]!.cells).toEqual(["Betty", "", ""]);
  });
  it("may have empty cells after the last heading", () => {
    expect(readCsv(bytes("nama,telefon,,\nAmina,0123456789,,\n"))).toEqual({ header: ["nama", "telefon"], rows: [{ number: 2, cells: ["Amina", "0123456789"] }] });
  });
});

describe("matching columns", () => {
  it("recognises headings in both languages and never uses a column twice", () => {
    expect(guessMapping(["No.", "Nama Peserta", "No. Telefon", "Daerah", "Name"], labels)).toEqual({ full_name: 1, phone: 2, district: 3 });
    expect(guessMapping(["full_name", "phone", "consent_research_use"], labels)).toEqual({ full_name: 0, phone: 1, consent_research_use: 2 });
  });
});

describe("reading one person", () => {
  const mapping: ColumnMapping = Object.fromEntries(IMPORT_FIELDS.map((f, i) => [f, i]));
  const row = (values: Partial<Record<ImportField, string>>) => readPerson(IMPORT_FIELDS.map((f) => values[f] ?? ""), mapping, options);

  it("turns labels of either language into codes", () => {
    const { data, errors } = row({
      full_name: "  Siti   binti Contoh ",
      phone: "012-345 6789",
      district: "kota setar",
      age_band: "35-44",
      business_sector: "Makanan dan minuman",
      business_stage: "start_up",
      preferred_language: "Bahasa Melayu",
      consent_programme_monitoring: "Ya",
      consent_research_use: "TIDAK",
      consent_date: "3/1/2027",
    });
    expect(errors).toEqual([]);
    expect(data).toEqual({
      full_name: "Siti binti Contoh",
      phone: "+60123456789",
      registration_ref: null,
      district: "Kota Setar",
      age_band: "35-44",
      business_sector: "food_beverage",
      business_stage: "start_up",
      preferred_language: "ms",
      consents: { programme_monitoring: "granted", research_use: "declined" },
      consent_date: "2027-01-03",
    });
  });
  it("reports every problem in the row and guesses nothing", () => {
    expect(
      row({ phone: "04-123", registration_ref: "900101-02-5678", district: "Klang", age_band: "20", business_sector: "zoo", business_stage: "?", preferred_language: "fr", consent_photographs: "maybe", consent_date: "31/2/2027" }).errors,
    ).toEqual(["nameMissing", "phone", "identity", "district", "ageBand", "sector", "stage", "language", "consent", "consentDate"]);
  });
  it("refuses the names that the database refuses, so a confirmed list cannot fail on them", () => {
    expect(row({ full_name: "S" }).errors).toEqual(["nameTooShort"]);
    expect(row({ full_name: "Siti 900101-02-5678" }).errors).toEqual(["nameIdentity"]);
    expect(row({ full_name: "S".repeat(121) }).errors).toEqual(["nameTooLong"]);
    expect(row({ full_name: "Siti 2" }).errors).toEqual([]);
  });
  it("needs a date when a permission is given, and not in the future", () => {
    expect(row({ full_name: "Siti", consent_research_use: "yes" }).errors).toEqual(["consentDate"]);
    expect(row({ full_name: "Siti", consent_research_use: "yes", consent_date: "13/1/2027" }).errors).toEqual(["consentDateFuture"]);
  });
  it("does not confuse 65+ with 65", () => {
    expect(row({ full_name: "Siti", age_band: "65+" }).data.age_band).toBe("65+");
    expect(row({ full_name: "Siti", age_band: "65" }).errors).toEqual(["ageBand"]);
  });
  it("leaves an empty permission as not asked", () => expect(row({ full_name: "Siti" }).data.consents).toEqual({}));
  it("gives the same identity to the same row, whatever the spacing or capital letters", () => {
    const one = row({ full_name: "Siti Contoh", phone: "012-345 6789" }).data;
    const two = row({ full_name: " SITI  CONTOH", phone: "+60 12 345 6789" }).data;
    const other = row({ full_name: "Siti Contoh", phone: "012-345 6780" }).data;
    expect(rowIdentity(one)).toBe(rowIdentity(two));
    expect(rowIdentity(one)).not.toBe(rowIdentity(other));
  });
});
