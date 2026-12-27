import { ClipboardCheck, Handshake, Pencil, Phone, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { DateField, DialogButton, SelectField, TextAreaField, TextField } from "@/components/form";
import { EndKeeping, KeepDetails } from "@/components/keep-details";
import { RemoveDetails } from "@/components/remove-details";
import { ScoreChange } from "@/components/score-change";
import { Timeline } from "@/components/timeline";
import { Badge, ButtonLink, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadParticipant, permissionOf } from "@/data/participants";
import { loadOpenCohorts } from "@/data/programmes";
import { loadHold } from "@/data/settings";
import { malaysianDate } from "@/domain/dates";
import { CONSENT_PURPOSES } from "@/domain/options";
import { displayPhone } from "@/domain/person";
import { changeEnrolmentStatus, enrolExisting, recordConsent, transferEnrolment } from "@/server/actions/participants";
import { getI18n } from "@/server/i18n";
import { asId, href } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireStaff } from "@/server/session";

/** The name never reaches the browser title, where history and shared screens would keep it. */
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("participants.participant") });

export default async function ParticipantPage({ params }: PageProps<"/participants/[id]">) {
  const session = await requireStaff();
  const manager = session.role !== "coach";
  const admin = session.role === "org_admin";
  const id = asId((await params).id);
  const [person, openCohorts, hold, i18n] = await Promise.all([
    loadParticipant(session.db, session.orgId, id),
    loadOpenCohorts(session.db, session.orgId),
    admin ? loadHold(session.db, session.orgId, id) : null,
    getI18n(),
  ]);
  if (!person) notFound();
  await noteReading(session, person.id);
  const { t, date } = i18n;
  const today = malaysianDate();
  const monitoring = permissionOf(person.consents, "programme_monitoring");
  const contact = permissionOf(person.consents, "future_contact");
  const active = person.enrolments.filter((e) => e.status !== "void");
  const current = active.find((e) => e.status === "active" && !e.cohort.archived_at && !e.cohort.programme.archived_at);
  const elsewhere = openCohorts.filter((c) => !person.enrolments.some((e) => e.programme_id === c.programme_id && e.status === "active"));
  const openActions = person.followUps.filter((f) => f.status === "open" || f.status === "in_progress");
  const editable = !person.anonymisedAt;

  return (
    <>
      <PageHeader
        title={person.name ?? person.code}
        back={{ href: "/participants", label: t("participants.title") }}
        badge={<Badge tone="navy">{person.code}</Badge>}
        actions={
          editable && (
            <>
              {current && (
                <>
                  <ButtonLink href={href("/assessments/record", { enrolment: current.id })} icon={ClipboardCheck}>
                    {t("participants.recordAssessment")}
                  </ButtonLink>
                  <ButtonLink href={href("/outcomes/record", { enrolment: current.id })} icon={TrendingUp}>
                    {t("participants.recordOutcomes")}
                  </ButtonLink>
                  <ButtonLink href={href("/follow-ups/new", { enrolment: current.id })} icon={Handshake}>
                    {t("participants.addAction")}
                  </ButtonLink>
                </>
              )}
              {manager && (
                <ButtonLink href={`/participants/${person.id}/edit`} icon={Pencil}>
                  {t("common.edit")}
                </ButtonLink>
              )}
            </>
          )
        }
      />
      <div className="mb-6 space-y-3 empty:hidden">
        {person.anonymisedAt && <Notice>{t("participants.anonymised", { date: i18n.dateTime(person.anonymisedAt) })}</Notice>}
        {editable && monitoring !== "granted" && <Notice tone="warn">{t("participants.noPermissionNotice")}</Notice>}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Section id="actions" title={t("participants.openActions")}>
            {openActions.length === 0 ? (
              <p className="text-muted">{t("participants.noOpenActions")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {openActions.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <AppLink href={`/follow-ups/${f.id}`} className="link">
                        {f.action_agreed}
                      </AppLink>
                      <p className="text-sm text-muted">{f.challenge}</p>
                    </div>
                    <Badge tone={f.due_on < today ? "warn" : "neutral"}>
                      {t(f.due_on < today ? "followUps.overdueSince" : "followUps.due", { date: date(f.due_on) })}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {monitoring === "granted" && <ScoreChange person={person} />}
          <Section id="timeline" title={t("participants.timeline")} lead={t("participants.timelineLead")}>
            <Timeline person={person} />
          </Section>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Section id="about" title={t("programmes.details")}>
            <Facts
              columns={1}
              items={[
                {
                  label: t("participants.phone"),
                  value: person.phone ? (
                    <a href={`tel:${person.phone}`} className="link inline-flex min-h-9 items-center gap-2">
                      <Phone aria-hidden className="size-4" />
                      {displayPhone(person.phone)}
                    </a>
                  ) : (
                    t(!manager && contact !== "granted" ? "participants.contactHidden" : "participants.noPhone")
                  ),
                },
                { label: t("participants.reference"), value: person.registrationRef ?? t("common.notSet") },
                { label: t("options.district"), value: person.district ?? t("common.notSet") },
                { label: t("options.ageBand"), value: person.ageBand ?? t("common.notSet") },
                {
                  label: t("options.businessSector"),
                  value: person.businessSector ? t(`options.sector.${person.businessSector as "retail"}`) : t("common.notSet"),
                },
                {
                  label: t("options.businessStage"),
                  value: person.businessStage ? t(`options.stage.${person.businessStage as "idea"}`) : t("common.notSet"),
                },
                {
                  label: t("options.preferredLanguage"),
                  value: person.preferredLanguage ? t(`options.language.${person.preferredLanguage}`) : t("common.notSet"),
                },
              ]}
            />
          </Section>

          <Section id="enrolments" title={t("participants.otherEnrolments")}>
            <ul className="divide-y divide-line">
              {person.enrolments.map((e) => {
                const open = !e.cohort.archived_at && !e.cohort.programme.archived_at;
                const others = openCohorts.filter((c) => c.programme_id === e.programme_id && c.id !== e.cohort_id);
                return (
                  <li key={e.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{e.cohort.programme.name}</p>
                        <p className="text-sm text-muted">
                          {e.cohort.code} {e.cohort.name}. {t("participants.enrolledSince", { date: date(e.enrolled_on) })}
                        </p>
                      </div>
                      <Badge tone={e.status === "active" ? "good" : "neutral"}>{t(`options.enrolment.${e.status}`)}</Badge>
                    </div>
                    {manager && open && editable && (
                      <div className="flex flex-wrap gap-2">
                        {e.status === "active" && others.length > 0 && (
                          <DialogButton
                            action={transferEnrolment}
                            fields={{ enrolment_id: e.id }}
                            trigger={t("participants.transfer")}
                            label={`${t("participants.transfer")}: ${e.cohort.code}`}
                            title={t("participants.transfer")}
                            confirm={t("participants.transfer")}
                          >
                            <SelectField name="cohort_id" label={t("participants.transferTo")} options={others.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))} />
                            <TextField name="reason" label={t("participants.transferReason")} maxLength={500} />
                          </DialogButton>
                        )}
                        <DialogButton
                          action={changeEnrolmentStatus}
                          fields={{ enrolment_id: e.id }}
                          trigger={t("participants.changeStatus")}
                          label={`${t("participants.changeStatus")}: ${e.cohort.code}`}
                          title={t("participants.changeStatus")}
                          confirm={t("common.save")}
                        >
                          <SelectField
                            name="status"
                            label={t("common.status")}
                            hint={t("participants.voidHint")}
                            options={(["active", "completed", "withdrawn", "void"] as const).filter((s) => s !== e.status).map((s) => ({ value: s, label: t(`options.enrolment.${s}`) }))}
                          />
                          <DateField name="on" label={t("participants.statusDate")} defaultValue={today} max={today} />
                          <TextField name="reason" label={t("participants.statusReason")} maxLength={500} optional />
                        </DialogButton>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {manager && editable && elsewhere.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <DialogButton action={enrolExisting} fields={{ participant_id: person.id }} trigger={t("participants.enrolElsewhere")} title={t("participants.enrolElsewhere")} confirm={t("participants.enrol")}>
                  <SelectField name="cohort_id" label={t("participants.cohort")} options={elsewhere.map((c) => ({ value: c.id, label: `${c.programme.name}: ${c.code} ${c.name}` }))} />
                  <DateField name="enrolled_on" label={t("participants.enrolledOn")} defaultValue={today} max={today} />
                </DialogButton>
              </div>
            )}
          </Section>

          <Section id="permissions" title={t("participants.permissions")}>
            <ul className="divide-y divide-line">
              {CONSENT_PURPOSES.map((purpose) => {
                const latest = person.consents.find((c) => c.purpose === purpose);
                const status = latest?.status ?? "not_recorded";
                const label = t(`options.purpose.${purpose}`);
                const choices = (["granted", "declined", "withdrawn"] as const).filter((s) => s !== status && (s !== "withdrawn" || status === "granted") && (s !== "declined" || status !== "granted"));
                return (
                  <li key={purpose} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{label}</span>
                      <Badge tone={status === "granted" ? "good" : status === "not_recorded" ? "neutral" : "warn"}>{t(`options.permission.${status}`)}</Badge>
                    </div>
                    {latest && (
                      <p className="text-sm text-muted">
                        {t("participants.consentBy", {
                          status: t(`options.permission.${latest.status}`),
                          date: date(latest.recorded_on),
                          name: latest.recorder.full_name,
                          version: latest.notice.version,
                        })}
                      </p>
                    )}
                    {editable && (manager || status === "granted") && (
                      <DialogButton
                        action={recordConsent}
                        fields={{ participant_id: person.id, purpose, ...(manager ? {} : { status: "withdrawn" }) }}
                        trigger={t(manager ? "participants.recordConsent" : "participants.withdraw")}
                        label={`${t(manager ? "participants.recordConsent" : "participants.withdraw")}: ${label}`}
                        title={t("participants.consentTitle", { purpose: label })}
                        body={<p className="text-muted">{t("participants.consentEffect")}</p>}
                        confirm={t("common.save")}
                      >
                        {manager && <SelectField name="status" label={t("participants.consentStatus")} options={choices.map((s) => ({ value: s, label: t(`options.permission.${s}`) }))} />}
                        <DateField name="recorded_on" label={t("participants.consentDate")} defaultValue={today} max={today} />
                        <SelectField
                          name="method"
                          label={t("participants.permissionMethod")}
                          options={(["written", "verbal", "digital"] as const).map((v) => ({ value: v, label: t(`options.method.${v}`) }))}
                        />
                        <TextAreaField name="note" label={t("participants.consentNote")} hint={t("participants.consentNoteHint")} rows={2} maxLength={500} optional />
                      </DialogButton>
                    )}
                  </li>
                );
              })}
            </ul>
            {person.consents.length > 0 && (
              <details className="mt-4 border-t border-line pt-3">
                <summary className="font-semibold text-brand">{t("participants.consentHistory")}</summary>
                <ol className="mt-2 space-y-2 text-sm">
                  {person.consents.map((c) => (
                    <li key={c.id}>
                      <span className="font-semibold">{t(`options.purpose.${c.purpose}`)}.</span>{" "}
                      {t("participants.consentBy", {
                        status: t(`options.permission.${c.status}`),
                        date: date(c.recorded_on),
                        name: c.recorder.full_name,
                        version: c.notice.version,
                      })}
                      {c.note && <span className="block text-muted">{c.note}</span>}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </Section>
          {editable && admin && (
            <Section id="remove" title={t("retention.request")} lead={t("retention.requestLead")}>
              {hold && (
                <p className="mb-3 wrap-anywhere">{t(hold.keep_until < today ? "retention.wasKept" : "retention.isKept", { date: date(hold.keep_until), reason: hold.reason })}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {/* While a decision to keep the details stands, only that decision can be changed. */}
                {hold && hold.keep_until >= today ? (
                  <>
                    <KeepDetails participantId={person.id} code={person.code} current={hold} />
                    <EndKeeping participantId={person.id} code={person.code} />
                  </>
                ) : (
                  <>
                    <KeepDetails participantId={person.id} code={person.code} />
                    <RemoveDetails participantId={person.id} code={person.code} />
                  </>
                )}
              </div>
            </Section>
          )}
          {admin && session.active.recordReading && (
            <p>
              <AppLink href={href("/settings/audit/reading", { participant: person.id })} className="link">
                {t("audit.whoOpened")}
              </AppLink>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
