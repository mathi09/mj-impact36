import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FilterBar } from "@/components/filter-bar";
import { NewFollowUpForm } from "@/components/new-follow-up-form";
import { NoProgramme } from "@/components/no-programme";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { loadRoster, loadSession } from "@/data/sessions";
import { loadAssignees } from "@/data/staff";
import { addDays, malaysianDate } from "@/domain/dates";
import { createFollowUp } from "@/server/actions/delivery";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { asId, href, programmeCohorts, programmeOfEnrolment, readParams, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("followUps.new") });

export default async function NewFollowUpPage({ searchParams }: PageProps<"/follow-ups/new">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t } = i18n;
  const params = await readParams(searchParams);

  const from = params.session ? ((await loadSession(session.db, session.orgId, asId(params.session), { withNotes: false })) ?? notFound()) : null;
  const enrolment = params.enrolment ? await programmeOfEnrolment(asId(params.enrolment)) : null;
  const { options, selected } = await selectProgramme({ programme: from?.programme_id ?? enrolment?.programmeId ?? params.programme });
  const back = from
    ? { href: `/sessions/${from.id}`, label: from.title }
    : enrolment
      ? { href: `/participants/${enrolment.participantId}`, label: t("participants.participant") }
      : { href: href("/coaching", { programme: selected?.id }), label: t("coaching.title") };
  const header = <PageHeader title={t("followUps.new")} back={back} />;
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }

  const [{ cohorts, cohort }, roster, assignees] = await Promise.all([
    programmeCohorts(selected.id, params.cohort),
    loadRoster(session.db, session.orgId, selected.id),
    loadAssignees(session.db, session.orgId, selected.id),
  ]);
  const inSession = from && new Set(from.roster.map((p) => p.enrolmentId));
  const people = roster.filter((p) => (inSession ? inSession.has(p.enrolmentId) : !cohort || p.cohortId === cohort.id));
  const today = malaysianDate();
  return (
    <>
      {header}
      {!from && !enrolment && <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id), cohortField(i18n, { cohorts }, cohort?.id)]} />}
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : people.length === 0 ? (
        <div className="card">
          <EmptyState title={t("participants.noneYet")} />
        </div>
      ) : (
        <NewFollowUpForm
          key={`${selected.id}-${cohort?.id}`}
          action={createFollowUp}
          people={people}
          enrolmentId={enrolment?.id}
          sessionId={from?.id}
          assignees={assignees}
          self={session.userId}
          today={today}
          dueOn={addDays(today, 7)}
          cancelHref={back.href}
        />
      )}
    </>
  );
}
