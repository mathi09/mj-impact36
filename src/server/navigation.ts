import "server-only";
import type { I18n } from "@/i18n";
import type { Session } from "./session";

export interface NavItem {
  href: string;
  label: string;
  icon:
    | "overview"
    | "programmes"
    | "participants"
    | "sessions"
    | "coaching"
    | "assessments"
    | "outcomes"
    | "reports"
    | "settings"
    | "today"
    | "record"
    | "more"
    | "platform"
    | "account";
}

/** Lists only what the active role may open. The pages check the role again. */
export function navigation(session: Session, { t }: I18n): { side: NavItem[]; bottom: NavItem[]; more: NavItem[] } {
  const role = session.active?.role;
  const item = (icon: NavItem["icon"], href = `/${icon}`): NavItem => ({ href, icon, label: t(`nav.${icon}`) });
  const account = item("account");
  const platform = session.isPlatformAdmin ? [item("platform")] : [];

  if (role === "org_admin" || role === "programme_manager") {
    const side = (["overview", "programmes", "participants", "sessions", "coaching", "assessments", "outcomes", "reports", "settings"] as const).map((n) => item(n));
    return {
      side: [...side, ...platform, account],
      bottom: [item("today"), item("participants"), item("record"), item("more")],
      more: [...side.filter((n) => n.icon !== "participants"), ...platform, account],
    };
  }
  if (role === "coach") {
    const side = (["today", "participants", "sessions", "coaching", "assessments", "outcomes"] as const).map((n) => item(n));
    return {
      side: [...side, ...platform, account],
      bottom: [item("today"), item("participants"), item("record"), item("more")],
      more: [...side.slice(2), ...platform, account],
    };
  }
  const shared: NavItem[] = role === "viewer" ? [{ href: "/shared-reports", icon: "reports", label: t("nav.sharedReports") }] : [];
  const all = [...shared, ...platform, account];
  return { side: all, bottom: all, more: all };
}
