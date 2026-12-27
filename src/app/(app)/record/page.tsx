import { CalendarCheck, ClipboardCheck, Handshake, NotebookPen, TrendingUp, UserPlus, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { Badge, PageHeader, Section } from "@/components/ui";
import { listSessions } from "@/data/sessions";
import { addDays, malaysianDate } from "@/domain/dates";
import type { MessageKey } from "@/i18n";
import { getI18n } from "@/server/i18n";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("record.title") });

const CHOICES: { href: string; icon: LucideIcon; title: MessageKey; body: MessageKey; managerOnly?: boolean }[] = [
  { href: "/sessions?when=past", icon: CalendarCheck, title: "record.attendance", body: "record.attendanceBody" },
  { href: "/assessments/record", icon: ClipboardCheck, title: "record.assessment", body: "record.assessmentBody" },
  { href: "/outcomes/record", icon: TrendingUp, title: "record.outcomes", body: "record.outcomesBody" },
  { href: "/sessions/new?kind=coaching", icon: NotebookPen, title: "record.coaching", body: "record.coachingBody" },
  { href: "/follow-ups/new", icon: Handshake, title: "record.action", body: "record.actionBody" },
  { href: "/participants/new", icon: UserPlus, title: "record.enrol", body: "record.enrolBody", managerOnly: true },
];

export default async function RecordPage() {
  const session = await requireStaff();
  const { t, n, date } = await getI18n();
  const today = malaysianDate();
  const recent = (await listSessions(session.db, session.orgId, { from: addDays(today, -45), to: today, newestFirst: true })).filter((s) => s.status !== "cancelled").slice(0, 5);
  return (
    <>
      <PageHeader title={t("record.title")} lead={t("record.lead")} />
      <ul className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHOICES.filter((c) => !c.managerOnly || session.role !== "coach").map(({ href, icon: Icon, title, body }) => (
          <li key={href} className="card relative flex gap-3 p-4 hover:border-brand">
            <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-brand" />
            <div>
              <AppLink href={href} className="font-bold text-navy after:absolute after:inset-0">
                {t(title)}
              </AppLink>
              <p className="text-sm text-muted">{t(body)}</p>
            </div>
          </li>
        ))}
      </ul>
      {recent.length > 0 && (
        <Section id="recent" title={t("record.recentSessions")}>
          <ul className="divide-y divide-line">
            {recent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <AppLink href={`/sessions/${s.id}#attendance`} className="link">
                    {s.title}
                  </AppLink>
                  <p className="text-sm text-muted">
                    {date(s.date)}, {s.cohortCode}
                  </p>
                </div>
                <Badge tone={s.marks.unmarked > 0 ? "warn" : "good"}>{s.marks.unmarked > 0 ? n("record.unmarked", s.marks.unmarked) : t("record.allMarked")}</Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
