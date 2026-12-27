import type { GroupDimension } from "@/domain/metrics";
import type { I18n, MessageKey } from "./index";

export interface Measured {
  valueType: "currency" | "count" | "scale" | "codes";
  unit: string;
}

/** The name of a unit, or its code when an organisation has added one of its own. */
export function unitText({ t }: Pick<I18n, "t">, unit: string): string {
  const range = /^SCORE_(-?[\d.]+)_(-?[\d.]+)$/.exec(unit);
  if (range) return t("options.unit.SCORE", { min: range[1]!, max: range[2]! });
  const key = `options.unit.${unit}` as MessageKey;
  const text = t(key);
  return text === key ? unit : text;
}

/** RM 1,250.00 for money. A number with its unit for everything else. */
export function measureText(i18n: I18n, { valueType, unit }: Measured, value: number, sign = false): string {
  if (valueType === "currency") return i18n.money(value, { sign });
  return `${i18n.number(value, 2, { sign, trim: true })} ${unitText(i18n, unit)}`;
}

/** The name of one group in a breakdown. Districts are the organisation's own words, so they are shown as they are. */
export function groupLabel({ t }: Pick<I18n, "t">, dimension: GroupDimension, key: string | null, cohorts: Map<string, { code: string; name: string }>): string {
  if (key === null) return t("common.notRecorded");
  if (dimension === "cohort") {
    const cohort = cohorts.get(key);
    return cohort ? `${cohort.code} ${cohort.name}` : key;
  }
  if (dimension === "businessSector") return t(`options.sector.${key}` as MessageKey);
  if (dimension === "businessStage") return t(`options.stage.${key}` as MessageKey);
  return key;
}
