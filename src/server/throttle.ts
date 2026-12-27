import "server-only";

const WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILURES = 8;
const failures = new Map<string, number[]>();

const recent = (key: string) => (failures.get(key) ?? []).filter((at) => Date.now() - at < WINDOW_MS);

/**
 * Slows down password guessing against one address. It lives in the memory of
 * one server process, on top of the limits of the auth service itself.
 */
export const isThrottled = (key: string): boolean => recent(key).length >= MAX_FAILURES;

export function recordFailure(key: string): void {
  if (failures.size > 5000) failures.clear();
  failures.set(key, [...recent(key), Date.now()]);
}

export const clearFailures = (key: string): void => void failures.delete(key);
