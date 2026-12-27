import { malaysianDate, TIME_ZONE } from "@/domain/dates";
import { roundForDisplay } from "@/domain/metrics/exact";
import type { Language } from "@/domain/options";

/**
 * Written out here so that a date or an amount looks the same on every server
 * and in every browser, in print and in a stored report.
 */
const MONTHS: Record<Language, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ms: ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"],
};
const WEEKDAYS: Record<Language, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ms: ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"],
};

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** A stored time belongs to the day it was in Malaysia. In the early morning that is a day later than in UTC. */
const dayOf = (iso: string) => (iso.length > 10 ? malaysianDate(new Date(iso)) : iso);

/** 12 Jan 2027. The month is always a word, so day and month cannot be confused. */
export function formatDate(iso: string, language: Language): string {
  const [year, month, day] = dayOf(iso).split("-").map(Number) as [number, number, number];
  return `${day} ${MONTHS[language][month - 1]} ${year}`;
}

export function formatDateLong(iso: string, language: Language): string {
  const weekday = new Date(`${dayOf(iso)}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[language][weekday]}, ${formatDate(iso, language)}`;
}

export function formatMonth(iso: string, language: Language): string {
  const [year, month] = iso.split("-").map(Number) as [number, number];
  return `${MONTHS[language][month - 1]} ${year}`;
}

/** 12 Jan 2027, 14:05 in Malaysian time. */
export function formatDateTime(timestamp: string, language: Language): string {
  const parts = Object.fromEntries(clock.formatToParts(new Date(timestamp)).map((p) => [p.type, p.value]));
  return `${formatDate(`${parts.year}-${parts.month}-${parts.day}`, language)}, ${parts.hour}:${parts.minute}`;
}

/** 14:05:00 becomes 2.05 pm. */
export function formatTime(time: string, language: Language): string {
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const suffix = language === "en" ? (hour < 12 ? "am" : "pm") : hour < 12 ? "pagi" : hour < 14 ? "tengah hari" : hour < 19 ? "petang" : "malam";
  return `${hour % 12 === 0 ? 12 : hour % 12}.${String(minute).padStart(2, "0")} ${suffix}`;
}

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export function formatNumber(value: number, decimals = 0, options: { trim?: boolean; sign?: boolean } = {}): string {
  const rounded = roundForDisplay(value, decimals);
  const [whole, digits = ""] = Math.abs(rounded).toFixed(decimals).split(".") as [string, string?];
  const fraction = options.trim ? digits.replace(/0+$/, "") : digits;
  const text = fraction ? `${group(whole)}.${fraction}` : group(whole);
  if (rounded < 0) return `-${text}`;
  return options.sign && rounded > 0 ? `+${text}` : text;
}

/** RM 1,250.00 and -RM 200.00. The space never breaks a line. */
export function formatMoney(value: number, options: { sign?: boolean; decimals?: number } = {}): string {
  const rounded = roundForDisplay(value, options.decimals ?? 2);
  const amount = `RM\u00a0${formatNumber(Math.abs(rounded), options.decimals ?? 2)}`;
  return rounded < 0 ? `-${amount}` : options.sign && rounded > 0 ? `+${amount}` : amount;
}
