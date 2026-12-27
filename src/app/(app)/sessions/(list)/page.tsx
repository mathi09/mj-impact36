import { CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { Pager, pageOf } from "@/components/pager";
import { SessionTable } from "@/components/session-table";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { listSessions } from "@/data/sessions";
import { addDays, malaysianDate } from "@/domain/dates";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeCohorts, readParams, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("sessions.title") });

export default async function SessionsPage({ searchParams }: PageProps<"/sessions">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  if (!selected) {
    return (
      <>
        <PageHeader title={t("sessions.title")} lead={t("sessions.lead")} />
        <NoProgramme />
      </>
    );
  }
  const { cohorts, cohort } = await programmeCohorts(selected.id, params.cohort);
  const kind = params.kind === "training" || params.kind === "coaching" ? params.kind : undefined;
  const today = malaysianDate();
  const when = params.when === "upcoming" || params.when === "past" ? params.when : undefined;
  const sessions = await listSessions(session.db, session.orgId, {
    programmeId: selected.id,
    cohortId: cohort?.id,
    kind,
    from: when === "upcoming" ? today : undefined,
    to: when === "past" ? addDays(today, -1) : undefined,
    newestFirst: when !== "upcoming",
  });
  const { rows, page, pages } = pageOf(sessions, params.page);
  const kept = { programme: selected.id, cohort: cohort?.id, kind, when };
  return (
    <>
      <PageHeader
        title={t("sessions.title")}
        lead={t("sessions.lead")}
        actions={
          !selected.archived && (
            <ButtonLink href={href("/sessions/new", { programme: selected.id, cohort: cohort?.id, kind })} tone="primary" icon={CalendarPlus}>
              {t(session.role === "coach" ? "sessions.newCoaching" : "sessions.new")}
            </ButtonLink>
          )
        }
      />
      <FilterBar
        label={t("filters.label")}
        fields={[
          programmeField(i18n, options, selected.id),
          cohortField(i18n, { cohorts }, cohort?.id),
          {
            name: "kind",
            label: t("filters.kind"),
            value: kind ?? "",
            options: [{ value: "", label: t("sessions.allKinds") }, ...(["training", "coaching"] as const).map((v) => ({ value: v, label: t(`options.sessionKind.${v}`) }))],
          },
          {
            name: "when",
            label: t("filters.month"),
            value: when ?? "",
            options: [
              { value: "", label: t("sessions.allDates") },
              { value: "upcoming", label: t("sessions.upcoming") },
              { value: "past", label: t("sessions.past") },
            ],
          },
        ]}
      />
      <section className="card" aria-label={t("sessions.title")}>
        <p role="status" className="px-4 pt-4 font-semibold sm:px-5">
          {n("sessions.count", sessions.length)}
        </p>
        {sessions.length === 0 ? <EmptyState title={t("sessions.none")} body={t("sessions.noneBody")} /> : <SessionTable sessions={rows} caption={t("sessions.title")} />}
        <Pager path="/sessions" params={kept} page={page} pages={pages} />
      </section>
    </>
  );
}
