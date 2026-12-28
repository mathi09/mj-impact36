import "server-only";
import { cookies } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { authError, maybe, must, refused, type Db } from "@/data/client";
import type { Language, Role } from "@/domain/options";
import { ORG_COOKIE } from "./cookies";
import { requestClient } from "./supabase";

export interface Membership {
  organisationId: string;
  organisationName: string;
  role: Role;
  isSynthetic: boolean;
  minGroupSize: number;
  defaultLanguage: Language;
  /** Whoever sent a report for review cannot approve it. */
  secondApprover: boolean;
  /** Pages about one participant leave a line in the record of who opened them. */
  recordReading: boolean;
}

/** A phone or tablet with an app that shows the codes for two-step sign-in. */
export interface Device {
  id: string;
  name: string;
  since: string;
}

export interface Session {
  db: Db;
  userId: string;
  email: string;
  fullName: string;
  language: Language;
  isPlatformAdmin: boolean;
  memberships: Membership[];
  active: Membership | null;
  devices: Device[];
  /** What stays closed until this person has set up two-step sign-in. */
  waiting: { organisations: { id: string; name: string }[]; platform: boolean };
}

export type SignIn =
  | { state: "none" }
  /** The password was right and the code is still missing. The database shows this person nothing yet. */
  | { state: "code"; db: Db; userId: string; email: string; devices: Device[] }
  | { state: "ready"; session: Session };

/** Session with an active organisation. Every query still states that organisation. */
export interface MemberSession extends Session {
  active: Membership;
  orgId: string;
  role: Role;
}

const waitingList = z.array(z.object({ id: z.string(), name: z.string() }));
const ROLE_ORDER: Role[] = ["org_admin", "programme_manager", "coach", "viewer"];

/** Asks the auth server on every request, so a closed account stops working at once. */
export const getSignIn = cache(async (): Promise<SignIn> => {
  const db = await requestClient();
  const { data, error } = await db.auth.getUser();
  // When the service does not answer, the page fails and can be tried again. Nobody is signed out for that.
  if (error && !refused(error)) throw authError(error);
  if (error) return { state: "none" };
  const userId = data.user.id;
  const email = data.user.email ?? "";
  const devices = (data.user.factors ?? [])
    .filter((f) => f.factor_type === "totp" && f.status === "verified")
    .map((f): Device => ({ id: f.id, name: f.friendly_name ?? "", since: f.created_at }))
    .sort((a, b) => a.since.localeCompare(b.since));

  const [progress, person, memberships, platform, store] = await Promise.all([
    db.rpc("my_sign_in").single().then(must),
    db.from("profiles").select("full_name, preferred_language").eq("user_id", userId).maybeSingle().then(maybe),
    db
      .from("memberships")
      .select("organisation_id, role, organisations!inner(name, is_synthetic, min_group_size, default_language, second_approver, record_reading, archived_at)")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("organisations.archived_at", null),
    db.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle().then(maybe),
    cookies(),
  ]);
  if (progress.has_device && !progress.step_done) return { state: "code", db, userId, email, devices };
  if (!person) return { state: "none" };

  const list = must(memberships)
    .map((m): Membership => ({
      organisationId: m.organisation_id,
      organisationName: m.organisations.name,
      role: m.role,
      isSynthetic: m.organisations.is_synthetic,
      minGroupSize: m.organisations.min_group_size,
      defaultLanguage: m.organisations.default_language,
      secondApprover: m.organisations.second_approver,
      recordReading: m.organisations.record_reading,
    }))
    .sort((a, b) => a.organisationName.localeCompare(b.organisationName));
  // The cookie is only a preference. It counts when it names a current membership.
  // Without one, start where the person carries the most responsibility.
  const chosen = store.get(ORG_COOKIE)?.value;
  const first = [...list].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))[0];

  const session: Session = {
    db,
    userId,
    email,
    fullName: person.full_name,
    language: person.preferred_language,
    isPlatformAdmin: Boolean(platform),
    memberships: list,
    active: list.find((m) => m.organisationId === chosen) ?? first ?? null,
    devices,
    waiting: { organisations: waitingList.parse(progress.waiting), platform: progress.platform_waiting },
  };
  return { state: "ready", session };
});

/** Somebody who has signed in completely, the code included. */
export async function getSession(): Promise<Session | null> {
  const signIn = await getSignIn();
  return signIn.state === "ready" ? signIn.session : null;
}

export const mustSetUpTwoStep = ({ waiting }: Session): boolean => waiting.platform || waiting.organisations.length > 0;

export async function requireSession(): Promise<Session> {
  const signIn = await getSignIn();
  if (signIn.state === "none") redirect("/sign-in");
  if (signIn.state === "code") redirect("/sign-in/code");
  const { session } = signIn;
  if (!session.active && !session.isPlatformAdmin && mustSetUpTwoStep(session)) redirect("/two-step");
  return session;
}

/** Stops with a 403 unless the person holds one of the roles in the active organisation. */
export async function requireRole(...roles: Role[]): Promise<MemberSession> {
  const session = await requireSession();
  if (!session.active || !roles.includes(session.active.role)) forbidden();
  return { ...session, active: session.active, orgId: session.active.organisationId, role: session.active.role };
}

export const requireStaff = () => requireRole("org_admin", "programme_manager", "coach");
export const requireManager = () => requireRole("org_admin", "programme_manager");
export const requireAdmin = () => requireRole("org_admin");

export async function requirePlatformAdmin(): Promise<Session> {
  const session = await requireSession();
  if (!session.isPlatformAdmin) forbidden();
  return session;
}

export function homePath(session: Session): string {
  switch (session.active?.role) {
    case "org_admin":
    case "programme_manager":
      return "/overview";
    case "coach":
      return "/today";
    case "viewer":
      return "/shared-reports";
    default:
      return session.isPlatformAdmin ? "/platform" : "/account";
  }
}
