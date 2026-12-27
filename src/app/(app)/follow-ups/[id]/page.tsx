import { Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { FollowUpForm } from "@/components/follow-up-form";
import { DialogButton, SelectField } from "@/components/form";
import { Badge, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadFollowUp } from "@/data/sessions";
import { loadAssignees } from "@/data/staff";
import { addDays, malaysianDate } from "@/domain/dates";
import { displayPhone } from "@/domain/person";
import { reassignFollowUp, updateFollowUp } from "@/server/actions/delivery";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("followUps.title") });

export default async function FollowUpPage({ params }: PageProps<"/follow-ups/[id]">) {
  const session = await requireStaff();
  const [f, { t, date, dateTime }] = await Promise.all([loadFollowUp(session.db, session.orgId, asId((await params).id)), getI18n()]);
  if (!f) notFound();
  await noteReading(session, f.enrolment.participant_id);
  const today = malaysianDate();
  const person = f.enrolment.participants;
  const name = person.participant_identities[0]?.full_name ?? person.code;
  const phone = person.participant_contacts[0]?.phone;
  const open = f.status === "open" || f.status === "in_progress";
  const late = open && f.due_on < today;
  const archived = Boolean(f.enrolment.cohort.archived_at || f.enrolment.cohort.programme.archived_at);
  const manager = session.role !== "coach";
  const mine = f.assigned_to === session.userId || manager;
  const assignees =
    manager && open && !archived
      ? (await loadAssignees(session.db, session.orgId, f.programme_id)).filter((a) => a.cohortIds === null || a.cohortIds.includes(f.enrolment.cohort_id))
      : null;
  const assigneeLeft = assignees !== null && !assignees.some((a) => a.value === f.assigned_to);
  return (
    <>
      <PageHeader
        title={f.action_agreed}
        back={{ href: session.role === "coach" ? "/today" : "/coaching", label: t(session.role === "coach" ? "nav.today" : "coaching.title") }}
        badge={
          <Badge tone={!open ? "good" : late ? "warn" : "neutral"}>
            {open ? t(late ? "followUps.overdueSince" : "followUps.due", { date: date(f.due_on) }) : t(`options.followUp.${f.status}`)}
          </Badge>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <Section>
            <p className="text-sm text-muted">{t("followUps.participant")}</p>
            <AppLink href={`/participants/${f.enrolment.participant_id}`} className="link text-lg">
              {name}
            </AppLink>
            <p className="text-sm text-muted">
              {person.code}, {f.enrolment.cohort.code} {f.enrolment.cohort.name}
            </p>
            {phone && (
              <a href={`tel:${phone}`} className="btn btn-secondary mt-3">
                <Phone aria-hidden className="size-4" />
                {t("participants.call", { phone: displayPhone(phone) })}
              </a>
            )}
          </Section>
          <Section>
            <Facts
              columns={1}
              items={[
                { label: t("followUps.challenge"), value: <span className="font-normal whitespace-pre-line">{f.challenge}</span> },
                { label: t("followUps.responsible"), value: t(`options.responsible.${f.responsible}`) },
                {
                  label: t("followUps.assignedTo"),
                  value: (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      {f.assignee?.profiles?.full_name ?? t("common.notSet")}
                      {assignees && (
                        <DialogButton
                          key={f.assigned_to}
                          action={reassignFollowUp}
                          fields={{ id: f.id }}
                          trigger={t("followUps.reassign")}
                          title={t("followUps.reassign")}
                          body={<p>{t("followUps.reassignBody")}</p>}
                          confirm={t("common.save")}
                        >
                          <SelectField
                            name="assigned_to"
                            label={t("followUps.assignedTo")}
                            options={assignees}
                            defaultValue={assigneeLeft ? undefined : f.assigned_to}
                            placeholder={assigneeLeft ? t("form.choose") : undefined}
                          />
                        </DialogButton>
                      )}
                    </span>
                  ),
                },
                { label: t("followUps.dueOn"), value: date(f.due_on) },
                ...(f.session
                  ? [
                      {
                        label: t("followUps.fromSession"),
                        value: (
                          <AppLink href={`/sessions/${f.session.id}`} className="link">
                            {f.session.title}, {date(f.session.session_date)}
                          </AppLink>
                        ),
                      },
                    ]
                  : []),
                ...(f.progress ? [{ label: t("followUps.progress"), value: <span className="font-normal whitespace-pre-line">{f.progress}</span> }] : []),
                ...(f.result ? [{ label: t("followUps.result"), value: <span className="font-normal whitespace-pre-line">{f.result}</span> }] : []),
                ...(f.evidence_ref ? [{ label: t("followUps.evidence"), value: f.evidence_ref }] : []),
                ...(f.completed_at ? [{ label: t("followUps.completed"), value: dateTime(f.completed_at) }] : []),
                ...(f.previous
                  ? [
                      {
                        label: t("followUps.previous"),
                        value: (
                          <>
                            <AppLink href={`/follow-ups/${f.previous.id}`} className="link">
                              {f.previous.action_agreed}
                            </AppLink>
                            {f.previous.result && <span className="block font-normal">{f.previous.result}</span>}
                          </>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Section>
        </div>
        <div className="space-y-6 lg:col-span-3">
          {assigneeLeft && <Notice tone="warn">{t("followUps.assigneeLeft", { name: f.assignee?.profiles?.full_name ?? "" })}</Notice>}
          {f.next && (
            <Notice tone="good" title={t("followUps.nextIs")}>
              <AppLink href={`/follow-ups/${f.next.id}`} className="link">
                {f.next.action_agreed}
              </AppLink>{" "}
              ({t("followUps.due", { date: date(f.next.due_on) })})
            </Notice>
          )}
          {!open ? (
            <Notice>{t("followUps.closed")}</Notice>
          ) : archived ? (
            <Notice tone="warn">{t("errors.db.programme_archived")}</Notice>
          ) : !mine ? (
            <Notice>{t("followUps.notYours", { name: f.assignee?.profiles?.full_name ?? "" })}</Notice>
          ) : (
            <Section id="record" title={t("followUps.recordTitle")}>
              <FollowUpForm
                action={updateFollowUp}
                today={today}
                nextDue={addDays(today, 7)}
                followUp={{ id: f.id, challenge: f.challenge, responsible: f.responsible, dueOn: f.due_on, progress: f.progress, result: f.result, evidenceRef: f.evidence_ref }}
              />
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
