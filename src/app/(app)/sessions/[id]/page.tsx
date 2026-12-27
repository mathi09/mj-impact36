import { FileText, Handshake, Pencil } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { AttendanceForm } from "@/components/attendance-form";
import { ActionButton, ActionForm, DialogButton, SubmitButton, TextAreaField } from "@/components/form";
import { timeRange } from "@/components/session-table";
import { Badge, ButtonLink, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadSession } from "@/data/sessions";
import { malaysianDate } from "@/domain/dates";
import { deleteNote, markAttendance, saveNote, saveSummary, setSessionCancelled } from "@/server/actions/delivery";
import { getI18n } from "@/server/i18n";
import { asId, href } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("sessions.session") });

export default async function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  const session = await requireStaff();
  const [data, i18n] = await Promise.all([loadSession(session.db, session.orgId, asId((await params).id)), getI18n()]);
  if (!data) notFound();
  const { t, date, dateLong, dateTime } = i18n;
  const today = malaysianDate();
  const archived = Boolean(data.cohort.archived_at || data.programme.archived_at);
  const cancelled = data.status === "cancelled";
  const coaching = data.kind === "coaching";
  const canEdit = !archived && (coaching || session.role !== "coach");
  const held = data.session_date <= today;
  const names = new Map(data.roster.map((p) => [p.enrolmentId, p]));

  return (
    <>
      <PageHeader
        title={data.title}
        back={{ href: href(coaching ? "/coaching" : "/sessions", { programme: data.programme_id, tab: coaching ? "sessions" : undefined }), label: t(coaching ? "coaching.title" : "sessions.title") }}
        badge={
          <>
            <Badge tone="navy">{t(`options.sessionKind.${data.kind}`)}</Badge>
            {coaching && <Badge>{t(`options.sessionFormat.${data.format}`)}</Badge>}
            <Badge tone={data.status === "delivered" ? "good" : "neutral"}>{t(`options.sessionStatus.${data.status}`)}</Badge>
          </>
        }
        actions={
          <>
            {coaching && (
              <ButtonLink href={`/sessions/${data.id}/report`} icon={FileText}>
                {t("coaching.openReport")}
              </ButtonLink>
            )}
            {canEdit && !cancelled && (
              <ButtonLink href={`/sessions/${data.id}/edit`} icon={Pencil}>
                {t("common.edit")}
              </ButtonLink>
            )}
            {canEdit && !cancelled && (
              <DialogButton
                small={false}
                action={setSessionCancelled}
                fields={{ id: data.id, cancelled: "yes" }}
                trigger={t("sessions.cancelSession")}
                title={t("sessions.cancelTitle")}
                body={<p>{t("sessions.cancelBody")}</p>}
                confirm={t("sessions.cancelSession")}
              />
            )}
          </>
        }
      />
      <div className="space-y-6">
        {archived && <Notice tone="warn">{t("errors.db.programme_archived")}</Notice>}
        {cancelled && (
          <Notice tone="warn">
            <p>{t("sessions.cancelledNotice")}</p>
            {canEdit && (
              <div className="mt-2">
                <ActionButton action={setSessionCancelled} fields={{ id: data.id, cancelled: "no" }}>
                  {t("sessions.reopen")}
                </ActionButton>
              </div>
            )}
          </Notice>
        )}
        <Section id="details" title={t("sessions.details")}>
          <Facts
            columns={3}
            items={[
              { label: t("sessions.date"), value: dateLong(data.session_date) },
              { label: t("sessions.time"), value: timeRange(i18n, data.starts_at, data.ends_at) || t("common.notSet") },
              { label: t("participants.cohort"), value: `${data.cohort.code} ${data.cohort.name}` },
              { label: t("sessions.facilitator"), value: data.facilitatorName },
              { label: t("sessions.mode"), value: t(`options.mode.${data.mode}`) },
              data.mode === "online"
                ? {
                    label: t("sessions.link"),
                    value: data.online_link ? (
                      <a href={data.online_link} className="link" target="_blank" rel="noreferrer noopener">
                        {data.online_link}
                      </a>
                    ) : (
                      t("common.notSet")
                    ),
                  }
                : { label: t("sessions.venue"), value: data.venue ?? t("common.notSet") },
              { label: t("sessions.objectives"), value: <span className="font-normal whitespace-pre-line">{data.objectives ?? t("common.notSet")}</span> },
            ]}
          />
        </Section>

        {!cancelled && (
          <Section id="attendance" title={t("sessions.attendance")} lead={t("sessions.attendanceLead")}>
            {data.roster.length === 0 ? (
              <p className="text-muted">{t("sessions.noRoster")}</p>
            ) : !held ? (
              <>
                <Notice>{t("sessions.attendanceFuture", { date: date(data.session_date) })}</Notice>
                <ul className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {data.roster.map((p) => (
                    <li key={p.enrolmentId}>
                      <AppLink href={`/participants/${p.participantId}`} className="link">
                        {p.name}
                      </AppLink>{" "}
                      <span className="text-sm text-muted">{p.code}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : archived ? (
              <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {data.roster.map((p) => (
                  <li key={p.enrolmentId}>
                    {p.name}: <span className="font-semibold">{t(`options.attendance.${p.status}`)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <AttendanceForm action={markAttendance} sessionId={data.id} roster={data.roster} />
            )}
          </Section>
        )}

        {coaching && !cancelled && (
          <>
            <Section id="summary" title={t("coaching.summary")} lead={t("coaching.summaryLead")}>
              {archived || !held ? (
                <p className="whitespace-pre-line">{data.shared_summary ?? t(held ? "coaching.notSubmitted" : "errors.db.session_in_future")}</p>
              ) : (
                <ActionForm action={saveSummary} className="space-y-4">
                  <input type="hidden" name="session_id" value={data.id} />
                  <TextAreaField name="summary" label={t("coaching.summaryLabel")} defaultValue={data.shared_summary ?? ""} rows={6} maxLength={6000} />
                  <p className="text-sm text-muted">
                    {data.report_submitted_at
                      ? t("coaching.submittedOn", { date: dateTime(data.report_submitted_at), name: data.submitter?.full_name ?? "" })
                      : t("coaching.notSubmitted")}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <SubmitButton name="submit" value="yes">
                      {t(data.report_submitted_at ? "coaching.updateReport" : "coaching.submit")}
                    </SubmitButton>
                    <SubmitButton tone="secondary" name="submit" value="no">
                      {t("coaching.saveDraft")}
                    </SubmitButton>
                  </div>
                </ActionForm>
              )}
            </Section>

            <Section id="notes" title={t("coaching.notes")} lead={t("coaching.notesLead")}>
              <ul className="divide-y divide-line">
                {data.roster.map((p) => {
                  const notes = data.notes.filter((x) => x.enrolment_id === p.enrolmentId);
                  const own = notes.find((x) => x.author_id === session.userId);
                  return (
                    <li key={p.enrolmentId} className="py-3 first:pt-0 last:pb-0">
                      <p className="font-semibold">{p.name}</p>
                      {notes.length === 0 && <p className="text-sm text-muted">{t("coaching.noteEmpty")}</p>}
                      {notes.map((x) => (
                        <div key={x.id} className="mt-1">
                          <p className="whitespace-pre-line">{x.note}</p>
                          <p className="text-sm text-muted">{t("coaching.writtenBy", { name: x.author.full_name, date: dateTime(x.updated_at) })}</p>
                        </div>
                      ))}
                      {!archived && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <DialogButton
                            action={saveNote}
                            fields={{ session_id: data.id, enrolment_id: p.enrolmentId, ...(own && { id: own.id }) }}
                            trigger={t(own ? "coaching.editNote" : "coaching.addNote")}
                            title={t("coaching.noteFor", { name: p.name })}
                            confirm={t("common.save")}
                          >
                            <TextAreaField name="note" label={t("coaching.notes")} hint={t("coaching.notesLead")} defaultValue={own?.note} rows={5} maxLength={4000} />
                          </DialogButton>
                          {own && (
                            <ActionButton action={deleteNote} fields={{ id: own.id }} label={`${t("common.delete")}: ${t("coaching.noteFor", { name: p.name })}`}>
                              {t("common.delete")}
                            </ActionButton>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Section>

            <Section
              id="actions"
              title={t("coaching.actions")}
              actions={
                !archived && (
                  <ButtonLink href={href("/follow-ups/new", { programme: data.programme_id, session: data.id })} icon={Handshake} small>
                    {t("coaching.addAction")}
                  </ButtonLink>
                )
              }
            >
              {data.followUps.length === 0 ? (
                <p className="text-muted">{t("coaching.noActions")}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.followUps.map((f) => {
                    const open = f.status === "open" || f.status === "in_progress";
                    return (
                      <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <AppLink href={`/follow-ups/${f.id}`} className="link">
                            {f.action_agreed}
                          </AppLink>
                          <p className="text-sm text-muted">
                            {names.get(f.enrolment_id)?.name}. {f.challenge}
                          </p>
                        </div>
                        <Badge tone={!open ? "good" : f.due_on < today ? "warn" : "neutral"}>
                          {open ? t(f.due_on < today ? "followUps.overdueSince" : "followUps.due", { date: date(f.due_on) }) : t(`options.followUp.${f.status}`)}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </>
        )}
      </div>
    </>
  );
}
