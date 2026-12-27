import { ClipboardList, Handshake } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { FollowUpList } from "@/components/follow-up-list";
import { timeRange } from "@/components/session-table";
import { ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui";
import { listFollowUps, listSessions, type DueGroup } from "@/data/sessions";
import { addDays, malaysianDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { href, readParams } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("today.title") });

const TABS = [
  { group: "overdue", label: "followUps.overdue", none: "followUps.noneOverdue" },
  { group: "today", label: "followUps.dueToday", none: "followUps.noneToday" },
  { group: "week", label: "followUps.next7", none: "followUps.noneNext7" },
  { group: "completed", label: "followUps.completed", none: "followUps.noneCompleted" },
] as const satisfies { group: DueGroup; label: string; none: string }[];

export default async function TodayPage({ searchParams }: PageProps<"/today">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n, dateLong, date } = i18n;
  const params = await readParams(searchParams);
  const today = malaysianDate();
  const [open, completed, sessions, outstanding] = await Promise.all([
    listFollowUps(session.db, session.orgId, { assignedTo: session.userId, today }),
    listFollowUps(session.db, session.orgId, { assignedTo: session.userId, group: "completed", today }),
    listSessions(session.db, session.orgId, { from: today, to: today }),
    listSessions(session.db, session.orgId, { outstanding: true }),
  ]);
  const week = addDays(today, 7);
  const groups = {
    overdue: open.filter((f) => f.dueOn < today),
    today: open.filter((f) => f.dueOn === today),
    week: open.filter((f) => f.dueOn > today && f.dueOn <= week),
    completed,
  };
  // Opens on the most urgent list that has something in it.
  const fallback = groups.overdue.length ? "overdue" : groups.today.length ? "today" : "week";
  const tab = TABS.find((x) => x.group === params.show) ?? TABS.find((x) => x.group === fallback)!;
  const items = groups[tab.group];

  return (
    <>
      <PageHeader title={t("today.title")} lead={dateLong(today)} />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <section className="min-w-0 lg:col-span-2" aria-labelledby="mine">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="mine" className="text-xl font-bold">
              {t("followUps.mine")}
            </h2>
            <ButtonLink href="/follow-ups/new" icon={Handshake} small>
              {t("followUps.new")}
            </ButtonLink>
          </div>
          <TabLinks
            even
            label={t("followUps.mine")}
            tabs={TABS.map((x) => ({ href: href("/today", { show: x.group }), label: t(x.label), active: x.group === tab.group, count: groups[x.group].length }))}
          />
          {items.length === 0 ? (
            <div className="card">
              <EmptyState title={t(tab.none)} />
            </div>
          ) : (
            <FollowUpList items={items} today={today} />
          )}
        </section>
        <div className="min-w-0 space-y-6">
          <section className="card p-4 sm:p-5" aria-labelledby="sessions-today">
            <h2 id="sessions-today" className="text-lg font-bold">
              {t("today.sessions")}
            </h2>
            {sessions.length === 0 && <p className="mt-2 text-muted">{t("today.noSessions")}</p>}
            <ul className="mt-2 divide-y divide-line">
              {sessions.map((s) => (
                <li key={s.id} className="py-3 first:pt-0 last:pb-0">
                  <AppLink href={`/sessions/${s.id}`} className="link">
                    {s.title}
                  </AppLink>
                  <p className="text-sm text-muted">
                    {[timeRange(i18n, s.startsAt, s.endsAt), s.cohortCode, t(`options.sessionStatus.${s.status}`)].filter(Boolean).join(", ")}
                  </p>
                  {s.status !== "cancelled" && s.marks.unmarked > 0 && (
                    <div className="mt-2">
                      <ButtonLink href={`/sessions/${s.id}#attendance`} icon={ClipboardList} small>
                        {t("today.markAttendance")}
                      </ButtonLink>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-4 sm:p-5" aria-labelledby="reports-due">
            <h2 id="reports-due" className="text-lg font-bold">
              {outstanding.length ? n("today.reports", outstanding.length) : t("coaching.tabReports")}
            </h2>
            {outstanding.length === 0 && <p className="mt-2 text-muted">{t("coaching.outstandingNone")}.</p>}
            <ul className="mt-2 divide-y divide-line">
              {outstanding.map((s) => (
                <li key={s.id} className="py-3 first:pt-0 last:pb-0">
                  <AppLink href={`/sessions/${s.id}#summary`} className="link">
                    {s.title}
                  </AppLink>
                  <p className="text-sm text-muted">
                    {t("coaching.heldOn", { date: date(s.date) })}, {s.cohortCode}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
