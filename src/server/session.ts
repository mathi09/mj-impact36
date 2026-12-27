import "server-only";
import { cookies } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { must, type Db } from "@/data/client";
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
}

/** Session with an active organisation. Every query still states that organisation. */
export interface MemberSession extends Session {
  active: Membership;
  orgId: string;
  role: Role;
}

const ROLE_ORDER: Role[] = ["org_admin", "programme_manager", "coach", "viewer"];

/** Asks the auth server on every request, so a closed account stops working at once. */
export const getSession = cache(async (): Promise<Session | null> => {
  const db = await requestClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  const userId = data.user.id;

  const [profile, memberships, platform, store] = await Promise.all([
    db.from("profiles").select("full_name, preferred_language").eq("user_id", userId).maybeSingle(),
    db
      .from("memberships")
      .select("organisation_id, role, organisations!inner(name, is_synthetic, min_group_size, default_language, archived_at)")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("organisations.archived_at", null),
    db.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    cookies(),
  ]);
  if (!profile.data) return null;

  const list = must(memberships)
    .map((m): Membership => ({
      organisationId: m.organisation_id,
      organisationName: m.organisations.name,
      role: m.role,
      isSynthetic: m.organisations.is_synthetic,
      minGroupSize: m.organisations.min_group_size,
      defaultLanguage: m.organisations.default_language,
    }))
    .sort((a, b) => a.organisationName.localeCompare(b.organisationName));
  // The cookie is only a preference. It counts when it names a current membership.
  // Without one, start where the person carries the most responsibility.
  const chosen = store.get(ORG_COOKIE)?.value;
  const first = [...list].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))[0];

  return {
    db,
    userId,
    email: data.user.email ?? "",
    fullName: profile.data.full_name,
    language: profile.data.preferred_language,
    isPlatformAdmin: Boolean(platform.data),
    memberships: list,
    active: list.find((m) => m.organisationId === chosen) ?? first ?? null,
  };
});

export async function requireSession(): Promise<Session> {
  return (await getSession()) ?? redirect("/sign-in");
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
