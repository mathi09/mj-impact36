import { CalendarPlus, Handshake } from "lucide-react";
import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { FollowUpList } from "@/components/follow-up-list";
import { NoProgramme } from "@/components/no-programme";
import { Pager, pageOf } from "@/components/pager";
import { SessionTable } from "@/components/session-table";
import { ButtonLink, DataTable, EmptyState, PageHeader, TabLinks } from "@/components/ui";
import { AppLink } from "@/components/app-link";
import { listFollowUps, listSessions, type DueGroup } from "@/data/sessions";
import { malaysianDate } from "@/domain/dates";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeCohorts, readParams, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("coaching.title") });

const TABS = ["follow-ups", "sessions", "reports"] as const;
const GROUPS = { open: "allOpen", overdue: "overdue", today: "dueToday", week: "next7", later: "later", completed: "completed" } as const satisfies Record<DueGroup, string>;

export default async function CoachingPage({ searchParams }: PageProps<"/coaching">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n, date } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  if (!selected) {
    return (
      <>
        <PageHeader title={t("coaching.title")} lead={t("coaching.lead")} />
        <NoProgramme />
      </>
    );
  }
  const { cohorts, cohort } = await programmeCohorts(selected.id, params.cohort);
  const tab = TABS.find((x) => x === params.tab) ?? "follow-ups";
  const group = (Object.keys(GROUPS) as DueGroup[]).find((g) => g === params.group) ?? "open";
  const scope = { programmeId: selected.id, cohortId: cohort?.id };
  const today = malaysianDate();
  const [followUps, sessions, outstanding] = await Promise.all([
    tab === "follow-ups" ? listFollowUps(session.db, session.orgId, { ...scope, group, today }) : [],
    tab === "sessions" ? listSessions(session.db, session.orgId, { ...scope, kind: "coaching", newestFirst: true }) : [],
    listSessions(session.db, session.orgId, { ...scope, outstanding: true }),
  ]);
  const kept = { programme: selected.id, cohort: cohort?.id };
  const link = (to: string, extra: Record<string, string | undefined> = {}) => href("/coaching", { ...kept, tab: to, ...extra });
  const items = pageOf(followUps, params.page);
  const held = pageOf(sessions, params.page);

  return (
    <>
      <PageHeader
        title={t("coaching.title")}
        lead={t("coaching.lead")}
        actions={
          !selected.archived && (
            <>
              <ButtonLink href={href("/follow-ups/new", kept)} tone="primary" icon={Handshake}>
                {t("followUps.new")}
              </ButtonLink>
              <ButtonLink href={href("/sessions/new", { ...kept, kind: "coaching" })} icon={CalendarPlus}>
                {t("sessions.newCoaching")}
              </ButtonLink>
            </>
          )
        }
      />
      <TabLinks
        even
        label={t("coaching.title")}
        tabs={[
          { href: link("follow-ups"), label: t("coaching.tabFollowUps"), active: tab === "follow-ups" },
          { href: link("sessions"), label: t("coaching.tabSessions"), active: tab === "sessions" },
          { href: link("reports"), label: t("coaching.tabReports"), active: tab === "reports", count: outstanding.length },
        ]}
      />
      <FilterBar
        label={t("filters.label")}
        fields={[
          programmeField(i18n, options, selected.id),
          cohortField(i18n, { cohorts }, cohort?.id),
          ...(tab === "follow-ups"
            ? [
                {
                  name: "group",
                  label: t("filters.status"),
                  value: group === "open" ? "" : group,
                  options: (Object.keys(GROUPS) as DueGroup[]).map((g) => ({ value: g === "open" ? "" : g, label: t(`followUps.${GROUPS[g]}`) })),
                },
              ]
            : []),
        ]}
      />
      {tab === "follow-ups" && (
        <section aria-label={t("coaching.tabFollowUps")}>
          <p role="status" className="mb-3 font-semibold">
            {n("followUps.count", followUps.length)}
          </p>
          {followUps.length === 0 ? (
            <div className="card">
              <EmptyState title={t(group === "completed" ? "followUps.noneCompleted" : group === "overdue" ? "followUps.noneOverdue" : "followUps.noneOpen")} />
            </div>
          ) : (
            <>
              <FollowUpList items={items.rows} today={today} showAssignee />
              <Pager path="/coaching" params={{ ...kept, tab, group: group === "open" ? undefined : group }} page={items.page} pages={items.pages} />
            </>
          )}
        </section>
      )}
      {tab === "sessions" && (
        <section className="card" aria-label={t("coaching.tabSessions")}>
          {sessions.length === 0 ? <EmptyState title={t("sessions.none")} body={t("sessions.noneBody")} /> : <SessionTable sessions={held.rows} caption={t("coaching.tabSessions")} />}
          <Pager path="/coaching" params={{ ...kept, tab }} page={held.page} pages={held.pages} />
        </section>
      )}
      {tab === "reports" && (
        <section className="card" aria-label={t("coaching.tabReports")}>
          {outstanding.length === 0 ? (
            <EmptyState title={t("coaching.outstandingNone")} body={t("coaching.outstandingNoneBody")} />
          ) : (
            <>
              <p className="px-4 pt-4 text-muted sm:px-5">{t("coaching.outstandingLead")}</p>
              <DataTable
                caption={t("coaching.tabReports")}
                rows={outstanding}
                rowKey={(s) => s.id}
                columns={[
                  {
                    label: t("sessions.session"),
                    isHeading: true,
                    cell: (s) => (
                      <AppLink href={`/sessions/${s.id}#summary`} className="link">
                        {s.title}
                      </AppLink>
                    ),
                  },
                  { label: t("sessions.date"), nowrap: true, cell: (s) => date(s.date) },
                  { label: t("participants.cohort"), nowrap: true, cell: (s) => s.cohortCode },
                  { label: t("sessions.facilitator"), cell: (s) => s.facilitator },
                ]}
              />
            </>
          )}
        </section>
      )}
    </>
  );
}
