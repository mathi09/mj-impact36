"use server";

import { z } from "zod";
import { maybe, must } from "@/data/client";
import { loadDistricts } from "@/data/participants";
import { malaysianDate } from "@/domain/dates";
import { IMPORT_FIELDS, ImportFileError, MAX_IMPORT_BYTES, readCsv, readPerson, rowIdentity, type ColumnMapping, type CsvTable } from "@/domain/import";
import { oneOf, uuid } from "@/domain/validation";
import { sha256 } from "@/lib/tokens";
import { MANAGERS, memberAction, UserError } from "../action";
import { SECTOR_LABELS, STAGE_LABELS } from "../import-labels";

export const previewImport = memberAction(
  "import.preview",
  MANAGERS,
  z.object({
    cohort_id: uuid,
    file: z.file("import.notCsv").refine((f) => f.size > 0 && /\.csv$/i.test(f.name), "import.notCsv"),
    mapping: z.partialRecord(z.enum(IMPORT_FIELDS), z.string().regex(/^\d{0,3}$/)).default({}),
  }),
  async ({ cohort_id, file, mapping: chosen }, session) => {
    if (file.size > MAX_IMPORT_BYTES) throw new UserError("import.tooBig", "file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let table: CsvTable;
    try {
      table = readCsv(bytes);
    } catch (error) {
      if (error instanceof ImportFileError) throw new UserError(`import.${error.problem}`, "file", { row: error.row ?? 0 });
      throw error;
    }

    const mapping: ColumnMapping = {};
    for (const field of IMPORT_FIELDS) {
      const text = chosen[field];
      if (!text) continue;
      const index = Number(text);
      if (index >= table.header.length) throw new UserError("errors.choose", `mapping.${field}`);
      if (Object.values(mapping).includes(index)) throw new UserError("import.sameColumn", `mapping.${field}`);
      mapping[field] = index;
    }
    if (mapping.full_name === undefined) throw new UserError("import.needName", "mapping.full_name");

    const options = { districts: await loadDistricts(session.db, session.orgId), today: malaysianDate(), sectors: SECTOR_LABELS, stages: STAGE_LABELS };
    const rows = table.rows.map(({ number, cells }) => {
      const { data, errors } = readPerson(cells, mapping, options);
      return { row_number: number, fingerprint: sha256(`${session.orgId}\n${rowIdentity(data)}`), data, errors };
    });
    const id = must(
      await session.db.rpc("stage_import", {
        p_cohort: cohort_id,
        p_file_name: file.name.slice(0, 200),
        p_file_hash: sha256(bytes),
        p_mapping: mapping,
        p_rows: JSON.parse(JSON.stringify(rows)),
      }),
    );
    return { redirectTo: `/participants/import/${id}` };
  },
);

export const decideRow = memberAction("import.decide", MANAGERS, z.object({ id: uuid, decision: oneOf(["create", "link", "skip"]) }), async ({ id, decision }, session) => {
  maybe(await session.db.rpc("decide_import_row", { p_row: id, p_decision: decision }));
  return { message: "import.decisionSaved" };
});

export const commitImport = memberAction("import.commit", MANAGERS, z.object({ id: uuid }), async ({ id }, session) => {
  const { changed, ...counts } = must(await session.db.rpc("commit_import", { p_batch: id })) as { created: number; linked: number; skipped: number; errors: number; changed: number };
  if (changed > 0) return { redirectTo: `/participants/import/${id}?changed=${changed}` };
  return { message: "import.done", values: counts, redirectTo: `/participants/import/${id}` };
});

export const discardImport = memberAction("import.discard", MANAGERS, z.object({ id: uuid }), async ({ id }, session) => {
  maybe(await session.db.rpc("discard_import", { p_batch: id }));
  return { message: "import.discarded" };
});
