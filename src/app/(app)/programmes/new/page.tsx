import type { Metadata } from "next";
import { ProgrammeForm } from "@/components/programme-form";
import { PageHeader } from "@/components/ui";
import { createProgramme } from "@/server/actions/programmes";
import { getI18n } from "@/server/i18n";
import { requireRole } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("programmes.new") });

export default async function NewProgrammePage() {
  const session = await requireRole("org_admin");
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("programmes.new")} back={{ href: "/programmes", label: t("programmes.title") }} />
      <ProgrammeForm session={session} action={createProgramme} />
    </>
  );
}
