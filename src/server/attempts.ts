import "server-only";
import { headers } from "next/headers";
import { maybe, must } from "@/data/client";
import type { I18n } from "@/i18n";
import { clientAddress } from "@/lib/address";
import { attemptKey } from "@/lib/tokens";
import { env } from "./env";
import { privilegedClient } from "./supabase";

/** "unknown" is for a check that could not be made, such as when the sign-in service does not answer. */
export type Verdict = "right" | "wrong" | "unknown";
export type Checked<T> = { verdict: "wait"; seconds: number } | T;

/**
 * Checks a password or a code, unless there were too many wrong ones. Attempts
 * are counted in the database, so the limit holds for every copy of the server
 * and survives a restart. They are written down before the check, so sending
 * many at the same moment does not help.
 */
export async function limited<T extends { verdict: Verdict }>(kind: "password" | "code" | "link", subject: string, check: () => Promise<T>): Promise<Checked<T>> {
  const { CLIENT_ADDRESS_HEADER, SUPABASE_SECRET_KEY } = env();
  const db = privilegedClient();
  const settle = async (attempt: number, right: boolean) => void maybe(await db.rpc("settle_attempt", { p_attempt: attempt, p_right: right }));
  const start = async (counter: string, key: string) =>
    must(await db.rpc("start_attempt", { p_kind: counter, p_key_hash: attemptKey(counter, key, SUPABASE_SECRET_KEY) }))[0]!;

  // Only known when the web server in front of this application passes it on.
  const address = CLIENT_ADDRESS_HEADER ? clientAddress((await headers()).get(CLIENT_ADDRESS_HEADER)) : null;
  const fromHere = address ? await start("client", address) : null;
  if (fromHere?.wait_seconds) return { verdict: "wait", seconds: fromHere.wait_seconds };
  const forAccount = await start(kind, subject);
  const takeBackAddress = async () => {
    if (fromHere) await settle(fromHere.attempt_id, false);
  };
  if (forAccount.wait_seconds) {
    await takeBackAddress();
    return { verdict: "wait", seconds: forAccount.wait_seconds };
  }

  let result: T;
  try {
    result = await check();
  } catch (error) {
    await Promise.all([settle(forAccount.attempt_id, false), takeBackAddress()]);
    throw error;
  }
  if (result.verdict !== "wrong") await Promise.all([settle(forAccount.attempt_id, result.verdict === "right"), takeBackAddress()]);
  return result;
}

/** For something that counts every time, such as asking for a link. Returns the seconds to wait, or 0 to go ahead. */
export async function counted(kind: "link", subject: string): Promise<number> {
  const result = await limited(kind, subject, async () => ({ verdict: "wrong" as const }));
  return result.verdict === "wait" ? result.seconds : 0;
}

/** 5 minutes, or 3 hours once the limit of the day is reached. */
export function waitingTime(seconds: number, { n }: I18n): string {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 90 ? n("common.minutes", minutes) : n("common.hours", Math.ceil(minutes / 60));
}
