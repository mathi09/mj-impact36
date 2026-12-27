import type { Metadata } from "next";
import { MeasureForm } from "@/components/measure-form";
import { PageHeader, Section } from "@/components/ui";
import { createMeasure } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { requireAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("measures.add") });

export default async function NewMeasurePage() {
  await requireAdmin();
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("measures.add")} lead={t("measures.addLead")} back={{ href: "/settings/measures", label: t("settings.section.measures") }} />
      <Section className="max-w-3xl">
        <MeasureForm action={createMeasure} />
      </Section>
    </>
  );
}
