"use server";

import { z } from "zod";
import { maybe, must } from "@/data/client";
import { loadDistricts } from "@/data/participants";
import { malaysianDate } from "@/domain/dates";
import { IMPORT_FIELDS, readPerson, rowIdentity } from "@/domain/import";
import { oneOf, uuid } from "@/domain/validation";
import { sha256 } from "@/lib/tokens";
import { MANAGERS, memberAction, UserError } from "../action";
import { csvUpload, readColumns, readUpload } from "../csv-upload";
import { SECTOR_LABELS, STAGE_LABELS } from "../import-labels";

export const previewImport = memberAction(
  "import.preview",
  MANAGERS,
  z.object({
    cohort_id: uuid,
    ...csvUpload,
    mapping: z.partialRecord(z.enum(IMPORT_FIELDS), z.string().regex(/^\d{0,3}$/)).default({}),
  }),
  async ({ cohort_id, file, matched, mapping: chosen }, session) => {
    const { table, name, hash } = await readUpload(file, matched);
    const mapping = readColumns(table, IMPORT_FIELDS, chosen, "mapping");
    if (mapping.full_name === undefined) throw new UserError("import.needName", "mapping.full_name");

    const options = { districts: await loadDistricts(session.db, session.orgId), today: malaysianDate(), sectors: SECTOR_LABELS, stages: STAGE_LABELS };
    const rows = table.rows.map(({ number, cells }) => {
      const { data, errors } = readPerson(cells, mapping, options);
      return { row_number: number, fingerprint: sha256(`${session.orgId}\n${rowIdentity(data)}`), data, errors };
    });
    const id = must(
      await session.db.rpc("stage_import", {
        p_cohort: cohort_id,
        p_file_name: name,
        p_file_hash: hash,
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
