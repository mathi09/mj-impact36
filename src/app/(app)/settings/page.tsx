import { Building2, ClipboardList, Download, FileCheck2, History, Hourglass, Ruler, Users, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { Badge, Facts, PageHeader, Section } from "@/components/ui";
import { listExports } from "@/data/exports";
import { loadOrganisation, loadRetention } from "@/data/settings";
import type { en } from "@/i18n/messages/settings";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.title") });

type Area = keyof typeof en.settings.section;
const AREAS: { area: Area; href: string; icon: LucideIcon; adminOnly?: boolean }[] = [
  { area: "organisation", href: "/settings/organisation", icon: Building2, adminOnly: true },
  { area: "members", href: "/settings/members", icon: Users, adminOnly: true },
  { area: "notices", href: "/settings/notices", icon: FileCheck2 },
  { area: "measures", href: "/settings/measures", icon: Ruler },
  { area: "templates", href: "/assessments/templates", icon: ClipboardList },
  { area: "exports", href: "/settings/exports", icon: Download },
  { area: "audit", href: "/settings/audit", icon: History, adminOnly: true },
  { area: "retention", href: "/settings/retention", icon: Hourglass, adminOnly: true },
];

export default async function SettingsPage() {
  const { db, orgId, role, active } = await requireManager();
  const admin = role === "org_admin";
  const [{ t, n, number }, organisation, exports, retention] = await Promise.all([
    getI18n(),
    loadOrganisation(db, orgId),
    listExports(db, orgId),
    admin ? loadRetention(db, orgId) : null,
  ]);
  const waiting: Partial<Record<Area, number>> = {
    exports: exports.filter((e) => e.needs_review).length,
    retention: retention ? retention.due.length + retention.imports.length : 0,
  };
  return (
    <>
      <PageHeader title={t("settings.title")} lead={t("settings.lead", { organisation: active.organisationName })} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {AREAS.filter((a) => admin || !a.adminOnly).map(({ area, href, icon: Icon }) => (
          <li key={area}>
            <AppLink href={href} className="card group flex h-full items-start gap-4 p-5 hover:border-brand">
              <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-brand" />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2 font-bold text-navy group-hover:underline">
                  {t(`settings.section.${area}`)}
                  {Boolean(waiting[area]) && <Badge tone="warn">{t("settings.toReview", { n: number(waiting[area]!) })}</Badge>}
                </span>
                <span className="mt-1 block text-sm text-muted">{t(`settings.about.${area}`)}</span>
              </span>
            </AppLink>
          </li>
        ))}
      </ul>
      {!admin && (
        <div className="mt-6">
          <Section title={t("settings.current")} lead={t("settings.managerNote")}>
            <Facts
              items={[
                { label: t("settings.defaultLanguage"), value: t(`options.language.${organisation.default_language}`) },
                { label: t("settings.minGroup"), value: n("common.people", organisation.min_group_size) },
                { label: t("settings.retention"), value: n("settings.months", organisation.retention_months) },
              ]}
            />
          </Section>
        </div>
      )}
    </>
  );
}
