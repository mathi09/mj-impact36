import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProgrammeForm } from "@/components/programme-form";
import { PageHeader } from "@/components/ui";
import { loadProgrammePage } from "@/data/programmes";
import { updateProgramme } from "@/server/actions/programmes";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("programmes.editTitle") });

export default async function EditProgrammePage({ params }: PageProps<"/programmes/[id]/edit">) {
  const session = await requireManager();
  const data = await loadProgrammePage(session.db, session.orgId, asId((await params).id));
  if (!data || data.programme.archived_at) notFound();
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t("programmes.editTitle")} back={{ href: `/programmes/${data.programme.id}`, label: data.programme.name }} />
      <ProgrammeForm session={session} action={updateProgramme} values={data.programme} />
    </>
  );
}
