import { env } from "@/server/env";
import { privilegedClient } from "@/server/supabase";

const REMEMBER_MS = 5_000;
const PATIENCE_MS = 3_000;
let last: { at: number; result: Promise<boolean> } | undefined;

/**
 * Whether the application, the database and the sign-in service answer. For the
 * program that watches a server. It says nothing else, because anybody can open it.
 */
async function works(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env();
    const [table, accounts] = await Promise.all([
      // With the secret key, because signing in needs it too. A visitor's question would be refused, and each refusal fills a line of the database log.
      privilegedClient().from("organisations").select("id").limit(1).abortSignal(signal),
      fetch(new URL("/auth/v1/health", SUPABASE_URL), { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, signal, cache: "no-store" }),
    ]);
    return !table.error && accounts.ok;
  } catch {
    return false;
  }
}

export async function GET(): Promise<Response> {
  if (!last || Date.now() - last.at > REMEMBER_MS) last = { at: Date.now(), result: works() };
  const ok = await last.result;
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
