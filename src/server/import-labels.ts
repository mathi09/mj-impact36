import "server-only";
import { BUSINESS_SECTORS, BUSINESS_STAGES } from "@/domain/options";
import { IMPORT_FIELDS, type ImportField } from "@/domain/import";
import { MESSAGES } from "@/i18n";

const both = (key: string): string[] => [MESSAGES.en[key]!, MESSAGES.ms[key]!];
const table = <K extends string>(keys: readonly K[], group: string) => Object.fromEntries(keys.map((k) => [k, both(`${group}.${k}`)])) as Record<K, string[]>;

/** A file may use the words of either language, whichever one the screen is in. */
export const FIELD_LABELS: Record<ImportField, string[]> = table(IMPORT_FIELDS, "import.fields");
export const SECTOR_LABELS = table(BUSINESS_SECTORS, "options.sector");
export const STAGE_LABELS = table(BUSINESS_STAGES, "options.stage");
