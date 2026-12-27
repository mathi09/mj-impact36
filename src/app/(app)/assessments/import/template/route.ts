import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { currentVersion } from "@/data/facts";
import { loadUsableVersions } from "@/data/measurement";
import { answerFields } from "@/domain/answer-import";
import { toCsv } from "@/domain/csv";
import { getI18n } from "@/server/i18n";
import { programmeData, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

/** One row for each person whose answers may be used, with a code and no name. Headings are in the language of the screen. */
export async function GET(request: NextRequest): Promise<Response> {
  const { db, orgId } = await requireManager();
  const { t, pick, language } = await getI18n();
  const { selected } = await selectProgramme({ programme: request.nextUrl.searchParams.get("programme") ?? undefined });
  if (!selected) notFound();
  const data = await programmeData(selected.id);
  const versions = await loadUsableVersions(db, orgId, data.programme.instrument_id);
  const version = versions.find((v) => v.id === currentVersion(data)?.id) ?? versions[0] ?? null;

  const questions = new Map(version?.instrument_items.map((q) => [`question_${q.id}`, t("instruments.questionN", { n: q.position })]));
  const measures = new Map(data.indicators.map((m) => [`measure_${m.id}`, pick(m, "label")]));
  const headings = answerFields({ version, measures: data.indicators }).map((field) => questions.get(field) ?? measures.get(field) ?? t(`answerImport.fields.${field as "code"}`));

  const cohorts = new Map(data.cohorts.filter((c) => !c.archived_at).map((c) => [c.id, c.code]));
  const people = data.facts.enrolments
    .filter((e) => e.permission === "granted" && cohorts.has(e.cohortId))
    .map((e) => [data.people.get(e.enrolmentId)!.participantCode, cohorts.get(e.cohortId)!] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  // The cohort helps to sort the list in a spreadsheet. The import does not read it.
  const [code, ...rest] = headings;
  const rows = [[code!, t("participants.cohort"), ...rest], ...people.map(([person, cohort]) => [person, cohort, ...rest.map(() => "")])];
  return new Response(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${language === "ms" ? "templat-jawapan" : "answer-template"}-${data.programme.code}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
