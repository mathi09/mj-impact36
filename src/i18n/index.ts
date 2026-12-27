import type { Rate } from "@/domain/metrics/types";
import type { Language } from "@/domain/options";
import { formatDate, formatDateLong, formatDateTime, formatMoney, formatMonth, formatNumber, formatTime } from "./format";
import { en, ms } from "./messages";

type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Leaves<typeof en>;
/** Keys that come as a pair, such as people_one and people_other. */
export type CountKey = MessageKey extends infer K ? (K extends `${infer Base}_other` ? Base : never) : never;
export type Values = Record<string, string | number>;

function flatten(tree: object, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out[prefix + key] = value;
    else flatten(value, `${prefix}${key}.`, out);
  }
  return out;
}

export const MESSAGES: Record<Language, Record<string, string>> = { en: flatten(en), ms: flatten(ms) };

const fill = (template: string, values: Values = {}): string =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

export interface I18n {
  language: Language;
  t: (key: MessageKey, values?: Values) => string;
  /** Chooses the singular or plural form. {n} is filled with the formatted count. */
  n: (key: CountKey, count: number, values?: Values) => string;
  date: (iso: string) => string;
  dateLong: (iso: string) => string;
  dateTime: (timestamp: string) => string;
  month: (iso: string) => string;
  time: (time: string) => string;
  number: typeof formatNumber;
  money: typeof formatMoney;
  /** 83.33%, or a dash when there is nobody to divide by. */
  percent: (value: number | null, decimals?: number) => string;
  /** 20 of 24 (83.33%) */
  rate: (rate: Rate, decimals?: number) => string;
  /** Picks the English or Malay column of a bilingual record. */
  pick: <T extends string>(record: Record<`${T}_en` | `${T}_ms`, string>, field: T) => string;
  list: (items: string[]) => string;
}

const cache = new Map<Language, I18n>();

export function createI18n(language: Language): I18n {
  const existing = cache.get(language);
  if (existing) return existing;
  const messages = MESSAGES[language];
  const t: I18n["t"] = (key, values) => fill(messages[key] ?? key, values);
  const percent: I18n["percent"] = (value, decimals = 2) => (value === null ? "–" : `${formatNumber(value, decimals)}%`);
  const i18n: I18n = {
    language,
    t,
    n: (key, count, values) =>
      fill(messages[`${key}_${count === 1 && language === "en" ? "one" : "other"}`] ?? key, { n: formatNumber(count), ...values }),
    date: (iso) => formatDate(iso, language),
    dateLong: (iso) => formatDateLong(iso, language),
    dateTime: (timestamp) => formatDateTime(timestamp, language),
    month: (iso) => formatMonth(iso, language),
    time: (time) => formatTime(time, language),
    number: formatNumber,
    money: formatMoney,
    percent,
    rate: (rate, decimals) =>
      rate.percent === null
        ? t("common.ofNone", { n: rate.numerator, total: rate.denominator })
        : t("common.ofWithPercent", { n: formatNumber(rate.numerator), total: formatNumber(rate.denominator), percent: percent(rate.percent, decimals) }),
    pick: (record, field) => (record as Record<string, string>)[`${field}_${language}`] ?? "",
    list: (items) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${t("common.and")} ${items.at(-1)}`),
  };
  cache.set(language, i18n);
  return i18n;
}
