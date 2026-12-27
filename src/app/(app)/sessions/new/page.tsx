import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { SessionForm } from "@/components/session-form";
import { ButtonLink, EmptyState, Notice, PageHeader } from "@/components/ui";
import { loadRoster } from "@/data/sessions";
import { loadStaff } from "@/data/staff";
import { malaysianDate } from "@/domain/dates";
import { createSession } from "@/server/actions/delivery";
import { programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeCohorts, readParams, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("sessions.new") });

export default async function NewSessionPage({ searchParams }: PageProps<"/sessions/new">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const back = href("/sessions", { programme: selected?.id });
  const header = <PageHeader title={t(session.role === "coach" ? "sessions.newCoaching" : "sessions.new")} back={{ href: back, label: t("sessions.title") }} />;
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }
  const [{ cohorts, cohort }, staff, people] = await Promise.all([
    programmeCohorts(selected.id, params.cohort),
    loadStaff(session.db, session.orgId),
    loadRoster(session.db, session.orgId, selected.id),
  ]);
  const open = cohorts.filter((c) => !c.archived_at);
  return (
    <>
      {header}
      <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id)]} />
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : open.length === 0 ? (
        <div className="card">
          <EmptyState
            title={t("programmes.noCohorts")}
            action={session.role !== "coach" && <ButtonLink href={`/programmes/${selected.id}`}>{selected.name}</ButtonLink>}
          />
        </div>
      ) : (
        <SessionForm
          key={selected.id}
          action={createSession}
          cohorts={open.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))}
          cohortId={cohort?.id}
          kind={params.kind === "coaching" ? "coaching" : "training"}
          canTrain={session.role !== "coach"}
          staff={staff.filter((s) => s.active && s.role !== "viewer").map((s) => ({ value: s.userId, label: s.name }))}
          self={session.userId}
          people={people}
          today={malaysianDate()}
          cancelHref={back}
        />
      )}
    </>
  );
}
