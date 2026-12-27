/**
 * Exact arithmetic for stored decimals.
 *
 * Scores hold three decimals and money holds two. Both are counted here in
 * whole thousandths, so a target such as "at least 50%" is decided without
 * floating point error. Rounding happens only when a value is displayed.
 */

import type { Rate } from "./types";

const UNITS = 1000;

export const toUnits = (value: number): number => Math.round(value * UNITS);
const fromUnits = (units: number): number => units / UNITS;

export const sum = (values: number[]): number => fromUnits(values.reduce((total, value) => total + toUnits(value), 0));

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + toUnits(value), 0) / (values.length * UNITS);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.map(toUnits).sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const units = sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return fromUnits(units);
}

/** For derived values such as percentages, which must not be rounded to thousandths first. */
export function meanOfDerived(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;
}

export function medianOfDerived(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export const difference = (after: number, before: number): number => fromUnits(toUnits(after) - toUnits(before));

export function rate(numerator: number, denominator: number): Rate {
  return { numerator, denominator, percent: denominator > 0 ? (numerator / denominator) * 100 : null };
}

/** Rounds half away from zero, so 0.125 and -0.125 round to the same size. For display only. */
export function roundForDisplay(value: number, decimals: number): number {
  const rounded = Number(`${Math.round(Number(`${Math.abs(value).toFixed(10)}e${decimals}`))}e-${decimals}`);
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}
