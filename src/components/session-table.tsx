import type { SessionRow } from "@/data/sessions";
import type { I18n } from "@/i18n";
import { getI18n } from "@/server/i18n";
import { AppLink } from "./app-link";
import { Badge, DataTable, type Tone } from "./ui";

const STATUS: Record<SessionRow["status"], Tone> = { scheduled: "neutral", delivered: "good", cancelled: "neutral" };

export function timeRange({ t, time }: I18n, startsAt: string | null, endsAt: string | null): string {
  if (startsAt && endsAt) return t("common.fromTo", { from: time(startsAt), to: time(endsAt) });
  return startsAt || endsAt ? time((startsAt ?? endsAt)!) : "";
}

export async function SessionTable({ sessions, caption }: { sessions: SessionRow[]; caption: string }) {
  const i18n = await getI18n();
  const { t, n, date } = i18n;
  return (
    <DataTable
      caption={caption}
      rows={sessions}
      rowKey={(s) => s.id}
      columns={[
        {
          label: t("sessions.session"),
          isHeading: true,
          cell: (s) => (
            <>
              <AppLink href={`/sessions/${s.id}`} className="link">
                {s.title}
              </AppLink>
              <span className="block text-sm text-muted">
                {t(`options.sessionKind.${s.kind}`)}
                {s.kind === "coaching" && `, ${t(`options.sessionFormat.${s.format}`).toLowerCase()}`}
              </span>
            </>
          ),
        },
        {
          label: t("sessions.date"),
          cell: (s) => (
            <>
              <span className="whitespace-nowrap">{date(s.date)}</span>
              {s.startsAt && <span className="block text-sm text-muted">{timeRange(i18n, s.startsAt, s.endsAt)}</span>}
            </>
          ),
        },
        { label: t("participants.cohort"), nowrap: true, cell: (s) => s.cohortCode },
        { label: t("sessions.facilitator"), cell: (s) => s.facilitator },
        {
          label: t("sessions.attendance"),
          cell: (s) => {
            const marked = s.marks.present + s.marks.absent + s.marks.excused;
            if (s.status === "cancelled") return "–";
            return (
              <>
                {marked > 0 && <span className="block">{i18n.t("common.ofNone", { n: t("sessions.present", { n: s.marks.present }), total: marked })}</span>}
                {s.marks.unmarked > 0 && <span className="block text-sm text-muted">{n("record.unmarked", s.marks.unmarked)}</span>}
              </>
            );
          },
        },
        { label: t("common.status"), cell: (s) => <Badge tone={STATUS[s.status]}>{t(`options.sessionStatus.${s.status}`)}</Badge> },
      ]}
    />
  );
}
