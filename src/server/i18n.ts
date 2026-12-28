import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import type { Language } from "@/domain/options";
import { createI18n } from "@/i18n";
import { LANGUAGE_COOKIE } from "./cookies";
import { getSession } from "./session";

/** The cookie copies the saved preference. Before sign-in the browser's own language is a fair guess. */
const getLanguage = cache(async (): Promise<Language> => {
  const saved = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  if (saved === "en" || saved === "ms") return saved;
  // A message about a failure needs a language too.
  const session = await getSession().catch(() => null);
  if (session) return session.language;
  const accepted = (await headers()).get("accept-language") ?? "";
  return /^ms\b/i.test(accepted.trim()) ? "ms" : "en";
});

export const getI18n = cache(async () => createI18n(await getLanguage()));
