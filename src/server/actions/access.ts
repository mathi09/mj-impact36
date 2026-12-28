"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { acceptWithNewAccount } from "@/data/accounts";
import { authError, DataError, maybe, must, refused } from "@/data/client";
import { LANGUAGES } from "@/domain/options";
import { email, oneOf, password, signInCode, text, uuid } from "@/domain/validation";
import { sha256 } from "@/lib/tokens";
import { invalid, personalAction, readForm, report, toFailure, UserError, type ActionResult } from "../action";
import { counted, limited, waitingTime } from "../attempts";
import { LANGUAGE_COOKIE, ORG_COOKIE, preferenceCookieOptions, PROGRAMME_COOKIE } from "../cookies";
import { getI18n } from "../i18n";
import { findInvitation } from "../invitations";
import { mailIsOn, tellOwner } from "../mail";
import { passwordWasChanged, replacePassword, sendPasswordLink } from "../passwords";
import { getSession, getSignIn } from "../session";
import { privilegedClient, requestClient } from "../supabase";
import { confirmPassword, deviceName, startDevice, tryCode } from "../two-step";

export async function signIn(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  const parsed = z.object({ email, password: z.string().min(1, "errors.required") }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  try {
    const db = await requestClient();
    const result = await limited("password", parsed.data.email, async () => {
      const { data, error } = await db.auth.signInWithPassword(parsed.data);
      if (!error) return { verdict: "right" as const, userId: data.user.id };
      return { verdict: refused(error) ? ("wrong" as const) : ("unknown" as const) };
    });
    if (result.verdict === "wait") return { ok: false, formError: i18n.t("auth.tooMany", { time: waitingTime(result.seconds, i18n) }) };
    if (result.verdict !== "right") return { ok: false, formError: i18n.t(result.verdict === "wrong" ? "auth.wrong" : "auth.unavailable") };

    const store = await cookies();
    const profile = await db.from("profiles").select("preferred_language").eq("user_id", result.userId).maybeSingle();
    if (profile.data) store.set(LANGUAGE_COOKIE, profile.data.preferred_language, preferenceCookieOptions());
    store.delete(PROGRAMME_COOKIE);
    // The start page asks for the code when this person uses two-step sign-in.
    return { ok: true, redirectTo: "/" };
  } catch (error) {
    report("sign-in", error);
    return { ok: false, formError: i18n.t("auth.unavailable") };
  }
}

/** The second step: six digits from the app on the person's phone. */
export async function enterCode(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  const parsed = z.object({ code: signInCode }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  try {
    const waiting = await getSignIn();
    if (waiting.state === "none") return { ok: false, formError: i18n.t("errors.signedOut") };
    if (waiting.state === "code") {
      const result = await limited("code", waiting.userId, () => tryCode(waiting.db, waiting.devices, parsed.data.code));
      if (result.verdict === "wait") return { ok: false, formError: i18n.t("twoStep.tooMany", { time: waitingTime(result.seconds, i18n) }) };
      if (result.verdict === "unknown") return { ok: false, formError: i18n.t("auth.unavailable") };
      if (result.verdict === "wrong") return { ok: false, fieldErrors: { code: i18n.t("twoStep.codeWrong") }, formError: i18n.t("twoStep.codeNotAccepted") };
    }
    return { ok: true, redirectTo: "/" };
  } catch (error) {
    report("sign-in.code", error);
    return { ok: false, formError: i18n.t("auth.unavailable") };
  }
}

/** The answer is the same, and takes as long, whether or not somebody has this address. */
export async function askForLink(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  if (!mailIsOn()) return { ok: false, formError: i18n.t("auth.help") };
  const parsed = z.object({ email }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  try {
    const seconds = await counted("link", parsed.data.email);
    if (seconds) return { ok: false, formError: i18n.t("auth.tooMany", { time: waitingTime(seconds, i18n) }) };
    after(() => sendPasswordLink(parsed.data.email).catch((error) => report("password.link", error)));
    return { ok: true, data: parsed.data.email };
  } catch (error) {
    return toFailure("password.ask", error, i18n);
  }
}

/** With the link from the email. Two-step sign-in is still asked for afterwards. */
export async function chooseNewPassword(form: FormData): Promise<ActionResult> {
  const i18n = await getI18n();
  const parsed = z
    .object({ token: z.string(), password, repeat: z.string() })
    .refine((v) => v.password === v.repeat, { path: ["repeat"], message: "auth.passwordsDiffer" })
    .safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, i18n);
  try {
    const result = await replacePassword(parsed.data.token, parsed.data.password);
    if (result === "closed") return { ok: false, formError: i18n.t("auth.resetClosed") };
    if (result === "weak") return { ok: false, fieldErrors: { password: i18n.t("errors.passwordRule") } };
    // Whoever was signed in here is signed out, so the next page asks for the new password.
    await endSession();
    return { ok: true, message: i18n.t("auth.resetDone"), redirectTo: "/sign-in" };
  } catch (error) {
    return toFailure("password.choose", error, i18n);
  }
}

export const startTwoStep = personalAction("two-step.start", z.object({ name: text(40), current: z.string().min(1, "errors.required") }), async (input, session, i18n) => {
  await confirmPassword(session, input.current, i18n);
  return { data: await startDevice(session.db, input.name) };
});

export const confirmTwoStep = personalAction("two-step.confirm", z.object({ factor: uuid, code: signInCode }), async (input, session) => {
  const { verdict } = await tryCode(session.db, [{ id: input.factor }], input.code);
  if (verdict === "unknown") throw new UserError("twoStep.startAgain");
  if (verdict === "wrong") throw new UserError("twoStep.codeWrong", "code");
  tellOwner(session, { what: "deviceAdded", device: await deviceName(session.db, input.factor) });
  const [first] = session.waiting.organisations;
  if (first) (await cookies()).set(ORG_COOKIE, first.id, preferenceCookieOptions());
  return { message: "twoStep.isOn", redirectTo: first || session.waiting.platform ? "/" : "/account" };
});

export const removeDevice = personalAction("two-step.remove", z.object({ factor: uuid, current: z.string().min(1, "errors.required") }), async (input, session, i18n) => {
  await confirmPassword(session, input.current, i18n);
  const { error } = await session.db.auth.mfa.unenroll({ factorId: input.factor });
  if (error) throw authError(error);
  // Without a device left, this session goes back to one step at once and not when it is next renewed.
  await session.db.auth.refreshSession();
  tellOwner(session, { what: "deviceRemoved", device: session.devices.find((d) => d.id === input.factor)?.name ?? "" });
  return { message: "twoStep.deviceRemoved" };
});

async function endSession(): Promise<void> {
  const db = await requestClient();
  await db.auth.signOut({ scope: "local" });
  const store = await cookies();
  store.delete(ORG_COOKIE);
  store.delete(PROGRAMME_COOKIE);
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/sign-in");
}

export async function setLanguage(form: FormData): Promise<ActionResult> {
  const parsed = z.object({ language: oneOf(LANGUAGES) }).safeParse(readForm(form));
  if (!parsed.success) return invalid(parsed.error, await getI18n());
  (await cookies()).set(LANGUAGE_COOKIE, parsed.data.language, preferenceCookieOptions());
  // Without an answer the choice holds on this device only.
  const session = await getSession().catch(() => null);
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
  try {
    const invitation = await findInvitation(token);
    if (!invitation) return { ok: false, formError: i18n.t("errors.db.invitation_not_valid") };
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
  async (input, session, i18n) => {
    await confirmPassword(session, input.current, i18n);
    // Every other session of this person ends with the change.
    const { error } = await session.db.auth.updateUser({ password: input.password });
    if (error?.code === "same_password") throw new UserError("account.samePassword", "password");
    if (error?.code === "weak_password") throw new UserError("errors.passwordRule", "password");
    if (error) throw authError(error);
    await passwordWasChanged({ id: session.userId, email: session.email, language: session.language });
    return { message: "account.passwordChanged" };
  },
);
