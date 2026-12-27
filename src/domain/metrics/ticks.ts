const STEPS = [1, 2, 2.5, 5, 10];

/** Evenly spaced round numbers for an axis, always including both ends when they fall on a step. */
export function axisTicks(min: number, max: number, most = 6): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const size = 10 ** Math.floor(Math.log10(span / most));
  const step = STEPS.map((s) => s * size).find((s) => span / s <= most + 1e-9)!;
  const ticks: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + 1e-9; i++) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}
