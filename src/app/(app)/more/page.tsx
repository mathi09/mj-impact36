import type { Metadata } from "next";
import { NavLink } from "@/components/nav-link";
import { LanguageSwitch, SignOutButton } from "@/components/preferences";
import { PageHeader } from "@/components/ui";
import { getI18n } from "@/server/i18n";
import { navigation } from "@/server/navigation";
import { requireSession } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("nav.more") });

export default async function MorePage() {
  const session = await requireSession();
  const i18n = await getI18n();
  return (
    <>
      <PageHeader title={i18n.t("nav.more")} />
      <ul className="card divide-y divide-line overflow-hidden">
        {navigation(session, i18n).more.map((item) => (
          <li key={item.href}>
            <NavLink item={item} variant="list" />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <LanguageSwitch />
        <SignOutButton />
      </div>
    </>
  );
}
