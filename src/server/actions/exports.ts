"use server";

import { z } from "zod";
import { maybe } from "@/data/client";
import { loadResearchPermission, logExport } from "@/data/exports";
import { loadProgramme } from "@/data/facts";
import { toCsv } from "@/domain/csv";
import { malaysianDate } from "@/domain/dates";
import { EXPORT_LAYOUTS, EXPORT_PURPOSES, exportDictionary, exportScope, exportTable } from "@/domain/export";
import { FORMULA_VERSION } from "@/domain/metrics";
import { LANGUAGES } from "@/domain/options";
import { oneOf, optionalUuid, text, uuid } from "@/domain/validation";
import { createI18n } from "@/i18n";
import { sha256 } from "@/lib/tokens";
import { ADMINS, MANAGERS, memberAction, UserError } from "../action";

/** Returns the file to the browser. It is made from the records as they are now and never kept on the server. */
export const exportOutcomes = memberAction(
  "exports.create",
  MANAGERS,
  z.object({
    programme_id: uuid,
    cohort_id: optionalUuid,
    purpose: oneOf(EXPORT_PURPOSES),
    layout: oneOf(EXPORT_LAYOUTS),
    language: oneOf(LANGUAGES),
    file: oneOf(["data", "dictionary"]),
  }),
  async (input, { db, orgId }) => {
    const known = maybe(await db.from("programmes").select("id").eq("organisation_id", orgId).eq("id", input.programme_id).maybeSingle());
    if (!known) throw new UserError("errors.missingRecord");
    const data = await loadProgramme(db, orgId, input.programme_id);
    const cohort = input.cohort_id ? data.cohorts.find((c) => c.id === input.cohort_id) : null;
    if (cohort === undefined) throw new UserError("errors.missingRecord");
    const { facts } = exportScope(data.facts, await loadResearchPermission(db, orgId, data), input.purpose, input.cohort_id);
    const code = cohort ? `${data.programme.code}-${cohort.code}` : data.programme.code;

    if (input.file === "dictionary") {
      const i18n = createI18n(input.language);
      const name = i18n.t("exports.fileDictionary", { code, layout: input.layout, language: input.language });
      return { message: "exports.dictionaryDone", data: { name, text: toCsv(exportDictionary(i18n, data, facts, input.layout)) } };
    }

    if (facts.enrolments.length === 0) throw new UserError("exports.empty");
    const table = exportTable(data, facts, input.layout);
    const csv = toCsv(table);
    await logExport(db, {
      programmeId: data.programme.id,
      purpose: input.purpose,
      layout: input.layout,
      language: input.language,
      filters: { cohort: cohort?.code ?? null },
      formulaVersion: FORMULA_VERSION,
      rows: table.length - 1,
      fileHash: sha256(csv),
      enrolmentIds: facts.enrolments.map((e) => e.enrolmentId),
    });
    const name = createI18n(input.language).t("exports.fileData", { code, purpose: input.purpose, layout: input.layout, date: malaysianDate() });
    return { message: "exports.logged", data: { name, text: csv } };
  },
);

export const resolveExport = memberAction("exports.resolve", ADMINS, z.object({ id: uuid, note: text(1000) }), async ({ id, note }, { db, orgId }) => {
  if (!maybe(await db.from("export_log").select("id").eq("organisation_id", orgId).eq("id", id).maybeSingle())) throw new UserError("errors.missingRecord");
  maybe(await db.rpc("resolve_export_review", { p_export: id, p_note: note }));
  return { message: "exports.resolved" };
});
