import type { Metadata } from "next";
import { ExportHistory } from "@/components/export-history";
import { ButtonLink, PageHeader, Section } from "@/components/ui";
import { listExports } from "@/data/exports";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.exports") });

export default async function ExportsPage() {
  const { db, orgId, role } = await requireManager();
  const [i18n, records] = await Promise.all([getI18n(), listExports(db, orgId)]);
  const { t } = i18n;
  return (
    <>
      <PageHeader
        title={t("settings.section.exports")}
        lead={t("settings.about.exports")}
        back={{ href: "/settings", label: t("settings.title") }}
        actions={<ButtonLink href="/outcomes/export">{t("exports.title")}</ButtonLink>}
      />
      <Section title={t("exports.history")} flush>
        <ExportHistory i18n={i18n} records={records} canResolve={role === "org_admin"} showProgramme />
      </Section>
    </>
  );
}
