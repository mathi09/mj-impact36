import { CalendarCheck, ClipboardCheck, FileCheck2, Handshake, NotebookPen, Pencil, Shuffle, TrendingUp, UserPlus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { malaysianDate } from "@/domain/dates";
import type { ParticipantRecord } from "@/data/participants";
import type { I18n } from "@/i18n";
import { getI18n } from "@/server/i18n";
import { AppLink } from "./app-link";

interface TimelineEvent {
  id: string;
  on: string;
  /** Exact moment where there is one, so that events on the same day keep their order. */
  at: string;
  icon: LucideIcon;
  title: ReactNode;
  detail?: ReactNode;
}

type Assessment = ParticipantRecord["assessments"][number];

function scoreText(a: Assessment, i18n: I18n): string {
  if (a.state !== "recorded" || a.total_score === null) return i18n.t(`options.state.${a.state}`);
  return `${i18n.number(a.total_score, 2, { trim: true })} / ${i18n.number(a.version.score_max, 2, { trim: true })} ${i18n.pick(a.version, "unit")}`;
}

function buildTimeline(person: ParticipantRecord, i18n: I18n): TimelineEvent[] {
  const { t, n, pick } = i18n;
  const events: TimelineEvent[] = [];
  const add = (event: Omit<TimelineEvent, "at"> & { at?: string }) => events.push({ at: `${event.on}T00:00:00Z`, ...event });

  for (const e of person.enrolments) {
    const programme = e.cohort.programme.name;
    add({ id: e.id, on: e.enrolled_on, icon: UserPlus, title: t("participants.event.enrolled", { programme, cohort: e.cohort.code }) });
    if (e.ended_on && e.status !== "active") {
      add({ id: `${e.id}-end`, on: e.ended_on, icon: UserPlus, title: `${programme}: ${t(`options.enrolment.${e.status}`)}`, detail: e.end_reason });
    }
  }
  const byId = new Map(person.assessments.map((a) => [a.id, a]));
  for (const a of person.assessments) {
    const wave = pick(a.wave, "label");
    const before = a.supersedes_id ? byId.get(a.supersedes_id) : undefined;
    const finalised = a.finalised_at ?? `${a.assessed_on}T00:00:00Z`;
    if (a.supersedes_id) {
      add({
        id: a.id,
        on: malaysianDate(new Date(finalised)),
        at: finalised,
        icon: Pencil,
        title: t("participants.event.correction", {
          wave,
          from: before ? scoreText(before, i18n) : t("common.notRecorded"),
          to: scoreText(a, i18n),
          reason: a.correction_reason ?? "",
        }),
      });
    } else {
      add({
        id: a.id,
        on: a.assessed_on,
        icon: ClipboardCheck,
        title:
          a.state === "recorded"
            ? t("participants.event.assessment", { wave, score: scoreText(a, i18n) })
            : t("participants.event.assessmentState", { wave, state: t(`options.state.${a.state}`) }),
      });
    }
  }
  for (const a of person.attendance) {
    if (a.session.status === "cancelled") continue;
    add({
      id: a.id,
      on: a.session.session_date,
      icon: CalendarCheck,
      title: (
        <AppLink href={`/sessions/${a.session.id}`} className="link">
          {t("participants.event.attendance", { title: a.session.title, status: t(`options.attendance.${a.status}`) })}
        </AppLink>
      ),
      detail: t(`options.sessionKind.${a.session.kind}`),
    });
  }
  for (const note of person.notes) {
    add({
      id: note.id,
      on: note.session.session_date,
      at: note.updated_at,
      icon: NotebookPen,
      title: t("participants.event.note"),
      detail: (
        <>
          <span className="block whitespace-pre-line">{note.note}</span>
          <span className="block text-sm text-muted">{note.author.full_name}</span>
        </>
      ),
    });
  }
  for (const f of person.followUps) {
    const link = (text: string) => (
      <AppLink href={`/follow-ups/${f.id}`} className="link">
        {text}
      </AppLink>
    );
    add({ id: f.id, on: malaysianDate(new Date(f.created_at)), at: f.created_at, icon: Handshake, title: link(t("participants.event.action", { action: f.action_agreed })), detail: f.challenge });
    if (f.completed_at) {
      add({
        id: `${f.id}-done`,
        on: malaysianDate(new Date(f.completed_at)),
        at: f.completed_at,
        icon: Handshake,
        title: link(t("participants.event.actionDone", { action: f.action_agreed })),
        detail: f.result,
      });
    }
  }
  // One line for each measurement, on the latest day somebody was asked.
  const outcomes = new Map<string, { on: string; wave: ParticipantRecord["outcomes"][number]["wave"]; count: number }>();
  for (const o of person.outcomes) {
    const key = `${o.enrolment_id}-${o.wave_id}`;
    const on = o.asked_on ?? malaysianDate(new Date(o.recorded_at));
    const entry = outcomes.get(key) ?? { on, wave: o.wave, count: 0 };
    if (o.state === "recorded") entry.count += 1;
    if (on > entry.on) entry.on = on;
    outcomes.set(key, entry);
  }
  for (const [key, o] of outcomes) {
    if (o.count > 0) {
      add({ id: key, on: o.on, icon: TrendingUp, title: n("participants.event.outcomes", o.count, { wave: pick(o.wave, "label") }) });
    }
  }
  for (const x of person.transfers) {
    add({
      id: x.id,
      on: malaysianDate(new Date(x.transferred_on)),
      icon: Shuffle,
      title: t("participants.event.transfer", { from: x.from.code, to: x.to.code, reason: x.reason }),
    });
  }
  for (const c of person.consents) {
    add({
      id: c.id,
      on: c.recorded_on,
      icon: FileCheck2,
      title: t("participants.event.consent", { purpose: t(`options.purpose.${c.purpose}`), status: t(`options.permission.${c.status}`) }),
    });
  }
  return events.sort((a, b) => b.on.localeCompare(a.on) || b.at.localeCompare(a.at));
}

export async function Timeline({ person }: { person: ParticipantRecord }) {
  const i18n = await getI18n();
  const events = buildTimeline(person, i18n);
  if (events.length === 0) return <p className="text-muted">{i18n.t("participants.timelineEmpty")}</p>;
  return (
    <ol className="space-y-0">
      {events.map((event, index) => (
        <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
          {index < events.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px bg-line" />}
          <span className="z-10 grid size-8 shrink-0 place-items-center rounded-full border border-line bg-wash text-navy">
            <event.icon aria-hidden className="size-4" />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-sm text-muted">{i18n.date(event.on)}</p>
            <p className="font-semibold wrap-anywhere">{event.title}</p>
            {event.detail && <div className="wrap-anywhere">{event.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
