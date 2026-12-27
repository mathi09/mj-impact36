import { useRef, useState } from "react";
import { ImportFileError, readCsv, type CsvTable } from "@/domain/import";
import { useI18n } from "./i18n-provider";

/**
 * Reads a chosen CSV file in the browser, so that its columns can be matched.
 * The server reads the whole file again. `onLayout` is called for a file with
 * other columns than the last one, so a corrected file keeps the choices.
 */
export function useCsvTable(onLayout: (table: CsvTable) => void) {
  const { t } = useI18n();
  const [table, setTable] = useState<CsvTable | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const known = useRef("");

  async function read(file: File | undefined) {
    setTable(null);
    setProblem(null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setProblem(t("import.notCsv"));
    try {
      const next = readCsv(new Uint8Array(await file.arrayBuffer()));
      const layout = JSON.stringify(next.header.map((name, i) => [name, next.rows.some((r) => r.cells[i])]));
      if (layout !== known.current) onLayout(next);
      known.current = layout;
      setTable(next);
    } catch (error) {
      // Anything else means that the browser could not read the file, because it was moved or saved again.
      setProblem(error instanceof ImportFileError ? t(`import.${error.problem}`, { row: error.row ?? 0 }) : t("errors.fileChanged"));
    }
  }

  return {
    table,
    problem,
    read,
    /** The header the columns are matched against, for the hidden field `matched`. */
    matched: JSON.stringify(table?.header ?? []),
    /** The columns of the file as choices. */
    columns: table?.header.map((name, i) => ({ value: String(i), label: name || `${i + 1}` })) ?? [],
    /** The first filled cell of a column. */
    example: (index: string | undefined) => (index ? table?.rows.find((r) => r.cells[Number(index)])?.cells[Number(index)]?.slice(0, 60) : undefined),
  };
}
