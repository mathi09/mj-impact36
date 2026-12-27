import { Phone } from "lucide-react";
import type { FollowUpRow } from "@/data/sessions";
import { daysBetween } from "@/domain/dates";
import { displayPhone } from "@/domain/person";
import { getI18n } from "@/server/i18n";
import { AppLink } from "./app-link";
import { Badge } from "./ui";

/** Cards that read well on a phone. The whole action and the call button are within reach of a thumb. */
export async function FollowUpList({ items, today, showAssignee = false }: { items: FollowUpRow[]; today: string; showAssignee?: boolean }) {
  const { t, n, date, dateTime } = await getI18n();
  return (
    <ul className="space-y-3">
      {items.map((f) => {
        const open = f.status === "open" || f.status === "in_progress";
        const late = open && f.dueOn < today;
        return (
          <li key={f.id} className={`card flex flex-wrap items-start justify-between gap-3 p-4 ${late ? "border-l-4 border-l-warn-line" : ""}`}>
            <div className="min-w-0 grow basis-60">
              <AppLink href={`/follow-ups/${f.id}`} className="link text-lg">
                {f.participantName}
              </AppLink>
              <p className="text-sm text-muted">
                {f.participantCode}, {f.cohortCode}
              </p>
              <p className="mt-1 font-semibold">{f.action}</p>
              <p className="text-muted">{f.challenge}</p>
              {f.result && <p className="mt-1">{f.result}</p>}
              {showAssignee && (
                <p className="mt-1 text-sm text-muted">
                  {t("followUps.assignedTo")}: {f.assigneeName}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
              <Badge tone={!open ? "good" : late ? "warn" : "neutral"}>
                {f.completedAt
                  ? t("followUps.completedOn", { date: dateTime(f.completedAt) })
                  : late
                    ? n("followUps.overdueDays", daysBetween(f.dueOn, today))
                    : t("followUps.due", { date: date(f.dueOn) })}
              </Badge>
              {open && f.phone && (
                <a href={`tel:${f.phone}`} className="btn btn-secondary btn-small" aria-label={`${t("participants.call", { phone: displayPhone(f.phone) })}, ${f.participantName}`}>
                  <Phone aria-hidden className="size-4" />
                  {displayPhone(f.phone)}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
