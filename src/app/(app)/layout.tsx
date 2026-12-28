import type { ReactNode } from "react";
import { AppLink } from "@/components/app-link";
import { Brand } from "@/components/brand";
import { NavLink } from "@/components/nav-link";
import { LanguageSwitch, OrganisationSwitch, SignOutButton } from "@/components/preferences";
import { getI18n } from "@/server/i18n";
import { navigation } from "@/server/navigation";
import { mustSetUpTwoStep, requireSession } from "@/server/session";
import { closedNames } from "@/server/two-step";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const i18n = await getI18n();
  const { t } = i18n;
  const nav = navigation(session, i18n);
  const choices = session.memberships.map((m) => ({
    id: m.organisationId,
    name: m.organisationName,
    role: t(`options.role.${m.role}`),
    active: m.organisationId === session.active?.organisationId,
  }));

  return (
    <div className="print-flow lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:font-semibold">
        {t("nav.skip")}
      </a>
      <aside className="on-navy no-print sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-navy p-4 lg:flex">
        <div className="px-1 pb-5">
          <Brand subtitle={t("app.subtitle")} />
        </div>
        <nav aria-label={t("nav.main")} className="grow">
          <ul className="space-y-0.5">
            {nav.side.map((item) => (
              <li key={item.href}>
                <NavLink item={item} variant="side" />
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-4 truncate px-1 text-sm text-navy-text">{session.fullName}</p>
      </aside>

      <div className="min-w-0">
        <div className="on-navy no-print flex items-center justify-between gap-3 bg-navy px-4 py-2.5 lg:hidden">
          <Brand subtitle={t("app.subtitle")} compact />
          <span className="truncate text-sm text-navy-text">{session.fullName}</span>
        </div>
        <header className="no-print flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2 sm:px-6">
          <OrganisationSwitch choices={choices} />
          <div className="hidden items-center gap-3 lg:flex">
            <LanguageSwitch />
            <SignOutButton />
          </div>
        </header>
        {session.active?.isSynthetic && (
          <p className="no-print border-b border-warn-line bg-warn-wash px-4 py-1.5 text-sm font-semibold text-warn sm:px-6">{t("app.synthetic")}</p>
        )}
        {mustSetUpTwoStep(session) && (
          <p className="no-print border-b border-warn-line bg-warn-wash px-4 py-1.5 text-sm font-semibold text-warn sm:px-6">
            {t("twoStep.waiting", { names: closedNames(session, i18n) })}{" "}
            <AppLink href="/two-step" className="link">
              {t("twoStep.setUp")}
            </AppLink>
          </p>
        )}
        <main id="main" tabIndex={-1} className="print-plain mx-auto max-w-7xl px-4 pt-5 pb-28 outline-none sm:px-6 lg:pb-12">
          {children}
        </main>
      </div>

      <nav aria-label={t("nav.mobile")} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${nav.bottom.length}, minmax(0, 1fr))` }}>
          {nav.bottom.map((item) => (
            <li key={item.href}>
              <NavLink item={item} variant="bottom" />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
