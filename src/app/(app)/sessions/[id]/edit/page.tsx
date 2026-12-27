import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { SessionForm } from "@/components/session-form";
import { PageHeader } from "@/components/ui";
import { loadSession } from "@/data/sessions";
import { loadStaff } from "@/data/staff";
import { malaysianDate } from "@/domain/dates";
import { updateSession } from "@/server/actions/delivery";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("sessions.edit") });

export default async function EditSessionPage({ params }: PageProps<"/sessions/[id]/edit">) {
  const session = await requireStaff();
  const [data, staff, { t }] = await Promise.all([loadSession(session.db, session.orgId, asId((await params).id)), loadStaff(session.db, session.orgId), getI18n()]);
  if (!data || data.status === "cancelled" || data.cohort.archived_at || data.programme.archived_at) notFound();
  if (session.role === "coach" && data.kind === "training") forbidden();
  return (
    <>
      <PageHeader title={t("sessions.edit")} back={{ href: `/sessions/${data.id}`, label: data.title }} />
      <SessionForm
        action={updateSession}
        values={{ ...data, facilitator_name: data.outsideName }}
        canTrain={session.role !== "coach"}
        staff={staff.filter((s) => (s.active && s.role !== "viewer") || s.userId === data.facilitator_id).map((s) => ({ value: s.userId, label: s.name }))}
        self={session.userId}
        today={malaysianDate()}
        cancelHref={`/sessions/${data.id}`}
      />
    </>
  );
}
