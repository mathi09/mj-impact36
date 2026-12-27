"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { acceptWithNewAccount } from "@/data/accounts";
import { DataError, maybe, must } from "@/data/client";
import { LANGUAGES } from "@/domain/options";
import { email, oneOf, password, text, uuid } from "@/domain/validation";
import { sha256 } from "@/lib/tokens";
import { invalid, personalAction, readForm, toFailure, UserError, type ActionResult } from "../action";
import { LANGUAGE_COOKIE, ORG_COOKIE, preferenceCookieOptions, PROGRAMME_COOKIE } from "../cookies";
import { getI18n } from "../i18n";
import { findInvitation } from "../invitations";
import { getSession } from "../session";
import { privilegedClient, requestClient } from "../supabase";
import { clearFailures, isThrottled, recordFailure } from "../throttle";

export async function signIn(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  const parsed = z.object({ email, password: z.string().min(1, "errors.required") }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  const key = sha256(parsed.data.email);
  if (isThrottled(key)) return { ok: false, formError: i18n.t("auth.tooMany") };

  const db = await requestClient();
  const { data, error } = await db.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.status === 429) return { ok: false, formError: i18n.t("auth.tooMany") };
    if (!error.status || error.status >= 500) return { ok: false, formError: i18n.t("auth.unavailable") };
    recordFailure(key);
    return { ok: false, formError: i18n.t("auth.wrong") };
  }
  clearFailures(key);
  const store = await cookies();
  const profile = await db.from("profiles").select("preferred_language").eq("user_id", data.user.id).maybeSingle();
  if (profile.data) store.set(LANGUAGE_COOKIE, profile.data.preferred_language, preferenceCookieOptions());
  store.delete(PROGRAMME_COOKIE);
  return { ok: true, redirectTo: "/" };
}

export async function signOut(): Promise<void> {
  const db = await requestClient();
  await db.auth.signOut({ scope: "local" });
  const store = await cookies();
  store.delete(ORG_COOKIE);
  store.delete(PROGRAMME_COOKIE);
  redirect("/sign-in");
}

export async function setLanguage(form: FormData): Promise<ActionResult> {
  const parsed = z.object({ language: oneOf(LANGUAGES) }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, await getI18n());
  (await cookies()).set(LANGUAGE_COOKIE, parsed.data.language, preferenceCookieOptions());
  const session = await getSession();
  if (session) {
    await session.db.from("profiles").update({ preferred_language: parsed.data.language }).eq("user_id", session.userId);
  }
  return { ok: true };
}

export const switchOrganisation = personalAction("organisation.switch", z.object({ organisation: uuid }), async (input, session) => {
  const target = session.memberships.find((m) => m.organisationId === input.organisation);
  if (!target) throw new UserError("errors.db.not_allowed");
  const store = await cookies();
  store.set(ORG_COOKIE, target.organisationId, preferenceCookieOptions());
  store.delete(PROGRAMME_COOKIE);
  return { message: "account.switched", values: { name: target.organisationName }, redirectTo: "/" };
});

const newAccount = z
  .object({ token: z.string(), full_name: text(120), password, repeat: z.string(), language: oneOf(LANGUAGES) })
  .refine((v) => v.password === v.repeat, { path: ["repeat"], message: "auth.passwordsDiffer" });

export async function acceptInvitation(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  const parsed = newAccount.safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  const { token, full_name, language } = parsed.data;
  const invitation = await findInvitation(token);
  if (!invitation) return { ok: false, formError: i18n.t("errors.db.invitation_not_valid") };
  try {
    const { organisationId } = await acceptWithNewAccount(privilegedClient(), {
      tokenHash: sha256(token),
      email: invitation.email,
      password: parsed.data.password,
      fullName: full_name,
      language,
    });
    const db = await requestClient();
    const { error } = await db.auth.signInWithPassword({ email: invitation.email, password: parsed.data.password });
    const store = await cookies();
    store.set(LANGUAGE_COOKIE, language, preferenceCookieOptions());
    store.set(ORG_COOKIE, organisationId, preferenceCookieOptions());
    return { ok: true, message: i18n.t("auth.welcome", { organisation: invitation.organisation }), redirectTo: error ? "/sign-in" : "/" };
  } catch (error) {
    if (error instanceof DataError && error.code === "email_exists") return { ok: false, formError: i18n.t("auth.haveAccount") };
    if (error instanceof DataError && error.code === "weak_password") return { ok: false, fieldErrors: { password: i18n.t("errors.passwordRule") } };
    return toFailure("invitation.accept", error, i18n);
  }
}

export const joinOrganisation = personalAction("invitation.join", z.object({ token: z.string() }), async (input, session) => {
  const invitation = await findInvitation(input.token);
  if (!invitation) throw new UserError("errors.db.invitation_not_valid");
  // The database compares the address of this account with the invited address.
  const organisationId = must(
    await privilegedClient().rpc("accept_invitation", {
      p_token_hash: sha256(input.token),
      p_user: session.userId,
      p_full_name: session.fullName,
      p_language: session.language,
    }),
  );
  (await cookies()).set(ORG_COOKIE, organisationId, preferenceCookieOptions());
  return { message: "auth.welcome", values: { organisation: invitation.organisation }, redirectTo: "/" };
});

export const saveProfile = personalAction("account.profile", z.object({ full_name: text(120), language: oneOf(LANGUAGES) }), async (input, session) => {
  maybe(await session.db.from("profiles").update({ full_name: input.full_name, preferred_language: input.language }).eq("user_id", session.userId));
  (await cookies()).set(LANGUAGE_COOKIE, input.language, preferenceCookieOptions());
  return { message: "form.saved" };
});

export const changePassword = personalAction(
  "account.password",
  z
    .object({ current: z.string().min(1, "errors.required"), password, repeat: z.string() })
    .refine((v) => v.password === v.repeat, { path: ["repeat"], message: "auth.passwordsDiffer" }),
  async (input, session) => {
    const key = sha256(session.email);
    if (isThrottled(key)) throw new UserError("auth.tooMany");
    const check = await session.db.auth.signInWithPassword({ email: session.email, password: input.current });
    if (check.error) {
      recordFailure(key);
      throw new UserError("account.wrongPassword", "current");
    }
    const { error } = await session.db.auth.updateUser({ password: input.password });
    if (error) throw new UserError("errors.passwordRule", "password");
    return { message: "account.passwordChanged" };
  },
);
