import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type Db = SupabaseClient<Database>;

const PAGE = 1000;

/**
 * Reads every row. The data API returns at most 1,000 rows at a time, and a
 * total calculated from the first page alone would be wrong without saying so.
 * The query must have a stable order.
 */
export async function fetchAll<Row>(page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message: string; code?: string } | null }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new DataError(error.code ?? "unknown", error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

/** Database failure with the code only. Messages can hold personal data, so they never reach a log. */
export class DataError extends Error {
  constructor(
    readonly code: string,
    readonly key: string,
  ) {
    super(`Data request failed (${code})`);
    this.name = "DataError";
  }
}

export function must<T>(result: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (result.error) throw new DataError(result.error.code ?? "unknown", result.error.message);
  if (result.data === null || result.data === undefined) throw new DataError("empty", "empty");
  return result.data as NonNullable<T>;
}

export function maybe<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw new DataError(result.error.code ?? "unknown", result.error.message);
  return result.data;
}

/**
 * Whether the sign-in service said no. After no answer, a fault of its own or
 * too many requests, nothing is known about a password or a session.
 */
export const refused = ({ status = 0 }: { status?: number }): boolean => status >= 400 && status < 500 && status !== 429;

export const authError = ({ code = "auth" }: { code?: string }): DataError => new DataError(code, code);

/** For direct updates. Row-level security skips rows without an error, so no row means it was not allowed. */
export function changed<Row>(result: { data: Row[] | null; error: { message: string; code?: string } | null }): Row[] {
  const rows = must(result);
  if (rows.length === 0) throw new DataError("42501", "not_allowed");
  return rows;
}
