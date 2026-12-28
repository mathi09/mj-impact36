import { z } from "zod";
import type { MessageKey } from "@/i18n";
import { isIsoDate } from "./dates";

/** Messages are text keys, so every form shows them in the language of the person using it. */
const key = (message: MessageKey) => message;

/** Drops characters that nobody can see but that come along when text is copied from some programs. The database refuses one of them. */
export const visible = (value: string): string => value.replace(/[^\P{Cc}\t\n\r]/gu, "");

const trimmed = z.preprocess((v) => (typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : v), z.string());

export const text = (max: number) => trimmed.pipe(z.string().min(1, key("errors.required")).max(max, key("errors.tooLong")));
/** Empty becomes null. */
export const optionalText = (max: number) => trimmed.pipe(z.string().max(max, key("errors.tooLong"))).transform((v) => (v === "" ? null : v));

export const uuid = z.uuid(key("errors.choose"));
export const optionalUuid = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid(key("errors.choose")).nullable());

export const isoDate = trimmed.pipe(z.string().min(1, key("errors.required")).refine((v) => v === "" || isIsoDate(v), key("errors.invalidDate")));
export const optionalIsoDate = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null),
  z.string().refine(isIsoDate, key("errors.invalidDate")).nullable(),
);

export const optionalTime = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/, key("errors.checkField")).nullable(),
);

export const oneOf = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values, key("errors.choose"));
export const optionalOneOf = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), z.enum(values, key("errors.choose")).nullable());

/** Accepts 1,250.50 and RM 1,250.50. Negative values are allowed unless a range says otherwise. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const compact = value.trim().replace(/^(-?)\s*RM\s*/i, "$1").replace(/,(?=\d{3}(\D|$))/g, "").replace(/\s/g, "").replace("−", "-");
  return /^-?\d+(\.\d+)?$/.test(compact) ? Number(compact) : null;
}

export const optionalCount = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : (parseNumber(v) ?? Number.NaN)),
  z.number(key("errors.wholeNumber")).int(key("errors.wholeNumber")).min(1, key("errors.wholeNumber")).max(100000, key("errors.wholeNumber")).nullable(),
);

export const email = trimmed.pipe(z.string().toLowerCase().pipe(z.email(key("errors.invalidEmail"))).pipe(z.string().max(200, key("errors.tooLong"))));

export const password = z
  .string()
  .min(10, key("errors.passwordRule"))
  .max(72, key("errors.passwordRule"))
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), key("errors.passwordRule"));

/** Six digits from an authenticator app. Most apps show them as two groups of three. */
export const signInCode = z.preprocess((v) => (typeof v === "string" ? v.replace(/\s/g, "") : ""), z.string().regex(/^\d{6}$/, key("twoStep.codeRule")));

export const projectCode = trimmed.pipe(z.string().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, key("errors.invalidCode")));

export const httpsLink = optionalText(500).refine((v) => v === null || /^https:\/\/[^\s]+$/.test(v), key("errors.invalidLink"));

export const checked = z.preprocess((v) => v === "yes" || v === "on" || v === true, z.boolean());

export const endAfterStart = <T extends { starts_on: string; ends_on: string }>(value: T): boolean => value.ends_on >= value.starts_on;
