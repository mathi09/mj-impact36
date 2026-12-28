import "server-only";
import { z } from "zod";
import { ImportFileError, MAX_IMPORT_BYTES, readCsv, type CsvTable } from "@/domain/import";
import { visible } from "@/domain/validation";
import { sha256 } from "@/lib/tokens";
import { UserError } from "./action";

/** For a form with one CSV file and the header of the columns that were matched. */
export const csvUpload = {
  file: z.file("import.notCsv").refine((f) => f.size > 0 && /\.csv$/i.test(f.name), "import.notCsv"),
  matched: z.string().default(""),
};

/**
 * `matched` is the header the person saw while matching the columns. A browser
 * sends the file as it is now, so a file that was edited in the meantime could
 * put values in the wrong place.
 */
export async function readUpload(file: File, matched: string): Promise<{ table: CsvTable; name: string; hash: string }> {
  if (file.size > MAX_IMPORT_BYTES) throw new UserError("import.tooBig", "file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let table: CsvTable;
  try {
    table = readCsv(bytes);
  } catch (error) {
    if (error instanceof ImportFileError) throw new UserError(`import.${error.problem}`, "file", { row: error.row ?? 0 });
    throw error;
  }
  if (JSON.stringify(table.header) !== matched) throw new UserError("errors.fileChanged", "file");
  return { table, name: visible(file.name).slice(0, 200), hash: sha256(bytes) };
}

/** Which column of the file holds which field. `chosen` comes from the form as text. */
export function readColumns<Field extends string>(table: CsvTable, fields: readonly Field[], chosen: Partial<Record<string, string>>, formName: string): Partial<Record<Field, number>> {
  const columns: Partial<Record<Field, number>> = {};
  const used = new Set<number>();
  for (const field of fields) {
    const text = chosen[field];
    if (!text || !/^\d{1,3}$/.test(text)) continue;
    const index = Number(text);
    if (index >= table.header.length) throw new UserError("errors.choose", `${formName}.${field}`);
    if (used.has(index)) throw new UserError("import.sameColumn", `${formName}.${field}`);
    used.add(index);
    columns[field] = index;
  }
  return columns;
}
