import "server-only";
import { DataError, maybe, must } from "@/data/client";
import { passwordMail } from "@/domain/mail";
import type { Language } from "@/domain/options";
import { attemptKey, newToken, sha256 } from "@/lib/tokens";
import { env } from "./env";
import { sendMail, tellOwner } from "./mail";
import { privilegedClient } from "./supabase";

const looksRight = (token: string): boolean => /^[\w-]{43}$/.test(token);

/** Sends a link for a new password, if somebody has this address. */
export async function sendPasswordLink(email: string): Promise<void> {
  const token = newToken();
  const [account] = must(await privilegedClient().rpc("start_password_link", { p_email: email, p_token_hash: sha256(token) }));
  if (account) await sendMail(account.email, passwordMail(account.language, new URL(`/reset/${token}`, env().APP_URL).href));
}

export async function passwordLinkIsOpen(token: string): Promise<boolean> {
  return looksRight(token) && must(await privilegedClient().rpc("password_link_is_open", { p_token_hash: sha256(token) }));
}

/** Writes a new password to the history and tells the owner. */
export async function passwordWasChanged(account: { id: string; email: string; language: Language }): Promise<void> {
  maybe(await privilegedClient().rpc("log_new_password", { p_user: account.id, p_by_person: true }));
  tellOwner(account, { what: "password" });
}

/** Uses a link once. The sign-in service ends every open session of the person. */
export async function replacePassword(token: string, password: string): Promise<"done" | "closed" | "weak"> {
  if (!looksRight(token)) return "closed";
  const db = privilegedClient();
  const hash = sha256(token);
  const userId = maybe(await db.rpc("claim_password_link", { p_token_hash: hash }));
  if (!userId) return "closed";

  const { data, error } = await db.auth.admin.updateUserById(userId, { password });
  maybe(await db.rpc("settle_password_link", { p_token_hash: hash, p_done: !error }));
  if (error?.code === "weak_password") return "weak";
  if (error) throw new DataError(error.code ?? "auth", error.code ?? "auth");

  const email = data.user.email ?? "";
  // Whoever locked themselves out by guessing can now sign in.
  maybe(await db.rpc("forget_attempts", { p_kind: "password", p_key_hash: attemptKey("password", email.toLowerCase(), env().SUPABASE_SECRET_KEY) }));
  const profile = must(await db.from("profiles").select("preferred_language").eq("user_id", userId).single());
  await passwordWasChanged({ id: userId, email, language: profile.preferred_language });
  return "done";
}
