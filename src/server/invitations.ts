import "server-only";
import { maybe, must } from "@/data/client";
import { invitationMail } from "@/domain/mail";
import type { Role } from "@/domain/options";
import { newToken, sha256 } from "@/lib/tokens";
import { env } from "./env";
import { mailIsOn, sendMail } from "./mail";
import type { Session } from "./session";
import { privilegedClient } from "./supabase";

export interface NewInvitation {
  email: string;
  link: string;
  /** "off" when this installation sends no email. */
  sent: "yes" | "no" | "off";
}

/** The link is returned once, for passing it on by hand. Only its hash is stored. */
export async function invite(session: Session, input: { orgId: string; email: string; role: Role }): Promise<NewInvitation> {
  const { db } = session;
  const token = newToken();
  must(await db.rpc("create_invitation", { p_org: input.orgId, p_email: input.email, p_role: input.role, p_token_hash: sha256(token) }));
  const link = new URL(`/invite/${token}`, env().APP_URL).href;
  if (!mailIsOn()) return { email: input.email, link, sent: "off" };
  const organisation = must(await db.from("organisations").select("name, default_language").eq("id", input.orgId).single());
  const mail = invitationMail({ organisation: organisation.name, language: organisation.default_language, role: input.role, inviter: session.fullName, link });
  return { email: input.email, link, sent: (await sendMail(input.email, mail)) ? "yes" : "no" };
}

export interface OpenInvitation {
  organisation: string;
  email: string;
  role: Role;
  expiresAt: string;
}

/** The token itself is the proof of permission here, because the person has no account yet. */
export async function findInvitation(token: string): Promise<OpenInvitation | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const found = maybe(
    await privilegedClient()
      .from("invitations")
      .select("email, role, expires_at, accepted_at, revoked_at, organisations!inner(name, archived_at)")
      .eq("token_hash", sha256(token))
      .maybeSingle(),
  );
  if (!found || found.accepted_at || found.revoked_at || found.organisations.archived_at || Date.parse(found.expires_at) < Date.now()) return null;
  return { organisation: found.organisations.name, email: found.email, role: found.role, expiresAt: found.expires_at };
}
