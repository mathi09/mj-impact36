import { toCsv } from "@/domain/csv";
import { malaysianDate } from "@/domain/dates";
import { IMPORT_FIELDS, type ImportField } from "@/domain/import";
import { loadDistricts } from "@/data/participants";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

/** An empty list with one invented row, in the language of the screen. */
export async function GET(): Promise<Response> {
  const { db, orgId } = await requireManager();
  const { t, language } = await getI18n();
  const districts = await loadDistricts(db, orgId);
  const [yes, no] = [t("common.yes"), t("common.no")];
  const example: Record<ImportField, string> = {
    full_name: language === "ms" ? "Nama Contoh" : "Example Name",
    phone: "012-000 0000",
    registration_ref: "REG-0001",
    district: districts[0] ?? "",
    age_band: "35-44",
    business_sector: t("options.sector.food_beverage"),
    business_stage: t("options.stage.start_up"),
    preferred_language: "ms",
    consent_programme_monitoring: yes,
    consent_future_contact: yes,
    consent_research_use: yes,
    consent_identifiable_stories: no,
    consent_photographs: no,
    consent_date: malaysianDate(),
  };
  return new Response(toCsv([IMPORT_FIELDS.map((f) => t(`import.fields.${f}`)), IMPORT_FIELDS.map((f) => example[f])]), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${language === "ms" ? "templat-peserta" : "participant-template"}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
