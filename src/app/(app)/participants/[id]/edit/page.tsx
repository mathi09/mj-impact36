import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonFields } from "@/components/enrol-form";
import { ActionForm, SubmitButton } from "@/components/form";
import { ButtonLink, PageHeader } from "@/components/ui";
import { loadDistricts, loadParticipant } from "@/data/participants";
import { displayPhone } from "@/domain/person";
import { updateParticipant } from "@/server/actions/participants";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("participants.editTitle") });

export default async function EditParticipantPage({ params }: PageProps<"/participants/[id]/edit">) {
  const session = await requireManager();
  const [person, districts, { t }] = await Promise.all([
    loadParticipant(session.db, session.orgId, asId((await params).id)),
    loadDistricts(session.db, session.orgId),
    getI18n(),
  ]);
  if (!person || person.anonymisedAt) notFound();
  await noteReading(session, person.id);
  return (
    <>
      <PageHeader title={t("participants.editTitle")} back={{ href: `/participants/${person.id}`, label: person.name ?? person.code }} />
      <ActionForm action={updateParticipant} className="space-y-6">
        <input type="hidden" name="id" value={person.id} />
        <PersonFields
          editing
          districts={districts}
          values={{
            full_name: person.name ?? "",
            phone: person.phone ? displayPhone(person.phone) : "",
            registration_ref: person.registrationRef ?? "",
            district: person.district,
            age_band: person.ageBand,
            business_sector: person.businessSector,
            business_stage: person.businessStage,
            preferred_language: person.preferredLanguage,
          }}
        />
        <div className="flex flex-wrap gap-3">
          <SubmitButton>{t("common.save")}</SubmitButton>
          <ButtonLink href={`/participants/${person.id}`}>{t("common.cancel")}</ButtonLink>
        </div>
      </ActionForm>
    </>
  );
}
