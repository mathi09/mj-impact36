import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Db } from "@/data/client";
import type { Database } from "@/lib/database.types";
import { sessionCookieOptions } from "./cookies";
import { env } from "./env";

/** Acts as the signed-in person. Row-level security decides what every query may touch. */
export async function requestClient(): Promise<Db> {
  const store = await cookies();
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env();
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // A page cannot write cookies while it renders. The proxy has already refreshed the session.
        }
      },
    },
  });
}

/** For checking a password once more. It keeps no session, so the one in the browser stays as it is. */
export function separateClient(): Db {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env();
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Bypasses row-level security. Only five places may use it: accepting an
 * invitation (the person has no account yet), approving a report (the server,
 * not the browser, calculates what is stored), counting sign-in attempts,
 * replacing a forgotten password, and the check whether everything works.
 */
export function privilegedClient(): Db {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env();
  return createClient<Database>(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
