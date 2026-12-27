import "server-only";
import { DataError, type Db } from "@/data/client";
import type { I18n } from "@/i18n";
import { UserError } from "./action";
import { limited, waitingTime, type Verdict } from "./attempts";
import type { Device, Session } from "./session";
import { separateClient } from "./supabase";

/** What stays closed to this person until two-step sign-in is set up, by name. */
export const closedNames = ({ waiting }: Session, { t, list }: I18n): string =>
  list([...waiting.organisations.map((o) => o.name), ...(waiting.platform ? [t("nav.platform")] : [])]);

/** Checks a password without touching the session in the browser. */
async function checkPassword(email: string, password: string): Promise<{ verdict: Verdict }> {
  const db = separateClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (!error) {
    await db.auth.signOut({ scope: "local" });
    return { verdict: "right" };
  }
  return { verdict: error.code === "invalid_credentials" ? "wrong" : "unknown" };
}

/**
 * Asks for the password once more before something that decides who can sign
 * in, so that an unlocked phone on a table is not enough.
 */
export async function confirmPassword(session: Session, password: string, i18n: I18n): Promise<void> {
  const result = await limited("password", session.email, () => checkPassword(session.email, password));
  if (result.verdict === "wait") throw new UserError("auth.tooMany", undefined, { time: waitingTime(result.seconds, i18n) });
  if (result.verdict === "unknown") throw new UserError("auth.unavailable");
  if (result.verdict === "wrong") throw new UserError("account.wrongPassword", "current");
}

/** Tries the code against each device of this person. The session has passed the second step when it is right. */
export async function tryCode(db: Db, devices: Pick<Device, "id">[], code: string): Promise<{ verdict: Verdict }> {
  for (const { id } of devices) {
    const { error } = await db.auth.mfa.challengeAndVerify({ factorId: id, code });
    if (!error) return { verdict: "right" };
    if (error.code !== "mfa_verification_failed") return { verdict: "unknown" };
  }
  return { verdict: "wrong" };
}

export async function deviceName(db: Db, id: string): Promise<string> {
  const { data } = await db.auth.mfa.listFactors();
  return data?.all.find((factor) => factor.id === id)?.friendly_name ?? "";
}

export interface NewDevice {
  id: string;
  /** Picture to scan, for somebody who signs in on another screen. */
  picture: string;
  /** The same as text, for typing it in. */
  key: string;
  /** Opens the app straight away on a phone. */
  link: string;
}

/** Begins a device. It counts only once a first code was right. */
export async function startDevice(db: Db, name: string): Promise<NewDevice> {
  // Left over from a set-up that was not finished.
  const { data: known, error: unknown } = await db.auth.mfa.listFactors();
  if (unknown) throw new DataError(unknown.code ?? "auth", unknown.code ?? "auth");
  for (const factor of known.all.filter((f) => f.status !== "verified")) await db.auth.mfa.unenroll({ factorId: factor.id });

  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: name, issuer: "MJ Impact360" });
  if (error) {
    if (error.code === "mfa_factor_name_conflict") throw new UserError("twoStep.nameTaken", "name");
    if (error.code === "too_many_enrolled_mfa_factors") throw new UserError("twoStep.full");
    throw new DataError(error.code ?? "auth", error.code ?? "auth");
  }
  const svg = data.totp.qr_code.slice(data.totp.qr_code.indexOf("<"));
  return { id: data.id, picture: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, key: data.totp.secret, link: data.totp.uri };
}
