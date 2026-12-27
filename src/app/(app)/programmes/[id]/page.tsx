import { LayoutDashboard, Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { ActionButton, ActionForm, DateField, DialogButton, SelectField, SubmitButton, TextField } from "@/components/form";
import { Badge, ButtonLink, DataTable, EmptyState, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadProgrammePage } from "@/data/programmes";
import { loadStaff } from "@/data/staff";
import {
  addManager,
  addTarget,
  addWave,
  archiveCohort,
  archiveProgramme,
  assignCoach,
  removeManager,
  removeTarget,
  saveCohort,
  setWaveUse,
  unassignCoach,
} from "@/server/actions/programmes";
import { getI18n } from "@/server/i18n";
import { asId, href } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("filters.programme") });

export default async function ProgrammePage({ params }: PageProps<"/programmes/[id]">) {
  const session = await requireManager();
  const id = asId((await params).id);
  const [data, staff, i18n] = await Promise.all([loadProgrammePage(session.db, session.orgId, id), loadStaff(session.db, session.orgId), getI18n()]);
  if (!data) notFound();
  const { t, date, number, pick } = i18n;
  const { programme, cohorts, waves, targets, managers } = data;
  const open = !programme.archived_at;
  const isAdmin = session.role === "org_admin";
  const coaches = staff.filter((s) => s.role === "coach" && s.active);
  const freeManagers = staff.filter((s) => s.role === "programme_manager" && s.active && !managers.some((m) => m.userId === s.userId));

  const cohortFields = (cohort?: (typeof cohorts)[number]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="code" label={t("programmes.cohortCode")} defaultValue={cohort?.code} maxLength={20} />
      <TextField name="target_enrolment" label={t("programmes.target")} inputMode="numeric" defaultValue={cohort?.target_enrolment ?? ""} optional />
      <TextField name="name" label={t("programmes.cohortName")} defaultValue={cohort?.name} maxLength={120} className="sm:col-span-2" />
      <TextField name="venue" label={t("programmes.venue")} defaultValue={cohort?.venue ?? ""} maxLength={200} optional className="sm:col-span-2" />
      <DateField name="starts_on" label={t("programmes.trainingFrom")} defaultValue={cohort?.starts_on ?? programme.starts_on} />
      <DateField name="ends_on" label={t("programmes.trainingTo")} defaultValue={cohort?.ends_on ?? programme.starts_on} />
    </div>
  );

  return (
    <>
      <PageHeader
        title={programme.name}
        back={{ href: "/programmes", label: t("programmes.title") }}
        badge={
          <>
            <Badge tone="navy">{programme.code}</Badge>
            {!open && <Badge>{t("programmes.archived")}</Badge>}
          </>
        }
        actions={
          <>
            <ButtonLink href={href("/overview", { programme: programme.id })} icon={LayoutDashboard}>
              {t("programmes.openDashboard")}
            </ButtonLink>
            {open && (
              <ButtonLink href={`/programmes/${programme.id}/edit`} icon={Pencil}>
                {t("common.edit")}
              </ButtonLink>
            )}
          </>
        }
      />
      {!open && (
        <div className="mb-6">
          <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section
            id="cohorts"
            title={t("programmes.cohorts")}
            lead={t("programmes.cohortsLead")}
            flush
            actions={
              open && (
                <DialogButton
                  action={saveCohort}
                  fields={{ programme_id: programme.id }}
                  trigger={
                    <>
                      <Plus aria-hidden className="size-4" />
                      {t("programmes.newCohort")}
                    </>
                  }
                  title={t("programmes.newCohort")}
                  confirm={t("common.save")}
                >
                  {cohortFields()}
                </DialogButton>
              )
            }
          >
            {cohorts.length === 0 && <EmptyState title={t("programmes.noCohorts")} />}
            <ul className="divide-y divide-line">
              {cohorts.map((cohort) => {
                const cohortOpen = open && !cohort.archived_at;
                const free = coaches.filter((c) => !cohort.coaches.some((k) => k.userId === c.userId));
                return (
                  <li key={cohort.id} className="space-y-3 px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold">
                          <AppLink href={href("/participants", { programme: programme.id, cohort: cohort.id })} className="link">
                            {cohort.code} {cohort.name}
                          </AppLink>
                        </h3>
                        <p className="text-sm text-muted">
                          {t("common.fromTo", { from: date(cohort.starts_on), to: date(cohort.ends_on) })}
                          {cohort.venue && <>. {cohort.venue}</>}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {cohort.archived_at && <Badge>{t("programmes.archived")}</Badge>}
                        <span className="text-sm font-semibold">
                          {t("programmes.enrolled")}:{" "}
                          {cohort.target_enrolment
                            ? t("programmes.enrolledOfTarget", { n: number(cohort.enrolled), total: number(cohort.target_enrolment) })
                            : number(cohort.enrolled)}
                        </span>
                      </div>
                    </div>
                    <div>
                      <p className="text-sm text-muted">{t("programmes.coaches")}</p>
                      {cohort.coaches.length === 0 && <p className="font-semibold">{t("programmes.noCoach")}</p>}
                      <ul className="mt-1 flex flex-wrap gap-2">
                        {cohort.coaches.map((coach) => (
                          <li key={coach.userId} className="flex items-center gap-2 rounded-md border border-line bg-wash py-1 pr-1 pl-3">
                            <span className="font-semibold">{coach.name}</span>
                            {cohortOpen && (
                              <ActionButton
                                action={unassignCoach}
                                fields={{ cohort_id: cohort.id, user_id: coach.userId }}
                                label={t("programmes.removeCoach", { name: coach.name, cohort: cohort.code })}
                              >
                                {t("common.remove")}
                              </ActionButton>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {open && (
                      <div className="flex flex-wrap gap-2">
                        {cohortOpen && free.length > 0 && (
                          <DialogButton
                            action={assignCoach}
                            fields={{ cohort_id: cohort.id }}
                            trigger={t("programmes.assignCoach")}
                            label={`${t("programmes.assignCoach")}: ${cohort.code}`}
                            title={`${t("programmes.assignCoach")}: ${cohort.code}`}
                            body={<p className="text-muted">{t("programmes.assignCoachHint")}</p>}
                            confirm={t("programmes.assignCoach")}
                          >
                            <SelectField name="user_id" label={t("options.role.coach")} options={free.map((c) => ({ value: c.userId, label: c.name }))} />
                          </DialogButton>
                        )}
                        {cohortOpen && (
                          <DialogButton
                            action={saveCohort}
                            fields={{ programme_id: programme.id, id: cohort.id }}
                            trigger={t("programmes.editCohort")}
                            label={`${t("programmes.editCohort")}: ${cohort.code}`}
                            title={`${t("programmes.editCohort")}: ${cohort.code}`}
                            confirm={t("common.save")}
                          >
                            {cohortFields(cohort)}
                          </DialogButton>
                        )}
                        <ActionButton
                          action={archiveCohort}
                          fields={{ id: cohort.id, archived: cohort.archived_at ? "no" : "yes" }}
                          label={`${t(cohort.archived_at ? "programmes.restore" : "programmes.archive")}: ${cohort.code}`}
                        >
                          {t(cohort.archived_at ? "programmes.restore" : "programmes.archive")}
                        </ActionButton>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section id="schedule" title={t("programmes.schedule")} lead={t("programmes.scheduleLead")} flush>
            <DataTable
              caption={t("programmes.schedule")}
              rows={waves}
              rowKey={(w) => w.id}
              columns={[
                { label: t("programmes.wave"), isHeading: true, cell: (w) => <span className="font-semibold">{pick(w, "label")}</span> },
                {
                  label: t("programmes.due"),
                  cell: (w) =>
                    w.kind === "baseline" ? t("programmes.dueBefore") : w.day_offset === 0 ? t("programmes.dueAfter") : t("programmes.dueDays", { n: w.day_offset }),
                },
                {
                  label: t("common.status"),
                  cell: (w) => (
                    <span className="flex flex-wrap items-center gap-3">
                      <Badge tone={w.is_active ? "good" : "neutral"}>{t(w.is_active ? "programmes.inUse" : "programmes.notInUse")}</Badge>
                      {open && w.kind === "follow_up" && (
                        <ActionButton action={setWaveUse} fields={{ id: w.id, is_active: w.is_active ? "no" : "yes" }} label={`${t(w.is_active ? "programmes.switchOff" : "programmes.switchOn")}: ${pick(w, "label")}`}>
                          {t(w.is_active ? "programmes.switchOff" : "programmes.switchOn")}
                        </ActionButton>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            {open && (
              <div className="border-t border-line p-4 sm:px-5">
                <ActionForm action={addWave} resetOnDone guard={false} className="flex flex-wrap items-end gap-3" label={t("programmes.addWave")}>
                  <input type="hidden" name="programme_id" value={programme.id} />
                  <TextField name="days" label={t("programmes.waveDays")} inputMode="numeric" className="w-48" maxLength={3} />
                  <SubmitButton tone="secondary">{t("programmes.addWave")}</SubmitButton>
                </ActionForm>
              </div>
            )}
          </Section>

          <Section id="targets" title={t("programmes.targets")} lead={t("programmes.targetsLead")} flush>
            {targets.length === 0 ? (
              <EmptyState title={t("programmes.noTargets")} />
            ) : (
              <ul className="divide-y divide-line">
                {targets.map((target) => (
                  <li key={target.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div>
                      <p className="font-semibold">{pick(target, "label")}</p>
                      {target.goal_share !== null && (
                        <p className="text-sm text-muted">{t("programmes.goalText", { value: number(target.goal_share, 2, { trim: true }) })}</p>
                      )}
                    </div>
                    {open && (
                      <ActionButton action={removeTarget} fields={{ id: target.id }} label={`${t("common.remove")}: ${pick(target, "label")}`}>
                        {t("common.remove")}
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {open && (
              <div className="border-t border-line p-4 sm:px-5">
                <DialogButton action={addTarget} fields={{ programme_id: programme.id }} trigger={t("programmes.addTarget")} title={t("programmes.addTarget")} confirm={t("common.save")}>
                  <SelectField
                    name="measure"
                    label={t("programmes.targetMeasure")}
                    options={[
                      { value: "relative_gain", label: t("programmes.relativeGain") },
                      { value: "score_gain", label: t("programmes.scoreGain") },
                    ]}
                  />
                  <SelectField
                    name="operator"
                    label={t("programmes.targetOperator")}
                    options={[
                      { value: "more_than", label: t("programmes.more_than") },
                      { value: "at_least", label: t("programmes.at_least") },
                    ]}
                  />
                  <TextField name="threshold" label={t("programmes.threshold")} inputMode="decimal" />
                  <TextField name="goal_share" label={t("programmes.goalShare")} hint={t("programmes.goalShareHint")} inputMode="decimal" optional />
                </DialogButton>
              </div>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title={t("programmes.details")}>
            <Facts
              columns={1}
              items={[
                { label: t("programmes.dates"), value: t("common.fromTo", { from: date(programme.starts_on), to: date(programme.ends_on) }) },
                { label: t("programmes.location"), value: programme.location ?? t("common.notSet") },
                { label: t("programmes.venue"), value: programme.venue ?? t("common.notSet") },
                { label: t("programmes.funder"), value: programme.funder_name ?? t("common.notSet") },
                { label: t("programmes.owner"), value: programme.owner?.profiles?.full_name ?? t("common.notSet") },
                {
                  label: t("programmes.enrolled"),
                  value: programme.target_enrolment
                    ? t("programmes.enrolledOfTarget", { n: number(data.enrolled), total: number(programme.target_enrolment) })
                    : number(data.enrolled),
                },
                { label: t("programmes.instrument"), value: programme.instrument ? pick(programme.instrument, "name") : t("common.notSet") },
                { label: t("programmes.objectives"), value: <span className="font-normal whitespace-pre-line">{programme.objectives ?? t("common.notSet")}</span> },
              ]}
            />
          </Section>
          <Section title={t("programmes.managers")} lead={t("programmes.managersLead")}>
            {managers.length === 0 && <p className="text-muted">{t("common.none")}</p>}
            <ul className="space-y-2">
              {managers.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{m.name}</span>
                  {isAdmin && (
                    <ActionButton action={removeManager} fields={{ programme_id: programme.id, user_id: m.userId }} label={t("programmes.removeManager", { name: m.name })}>
                      {t("common.remove")}
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
            {isAdmin && freeManagers.length > 0 && (
              <div className="mt-4">
                <DialogButton action={addManager} fields={{ programme_id: programme.id }} trigger={t("programmes.addManager")} title={t("programmes.addManager")} confirm={t("programmes.addManager")}>
                  <SelectField name="user_id" label={t("options.role.programme_manager")} options={freeManagers.map((m) => ({ value: m.userId, label: m.name }))} />
                </DialogButton>
              </div>
            )}
          </Section>
          {open ? (
            <DialogButton
              action={archiveProgramme}
              fields={{ id: programme.id, archived: "yes" }}
              trigger={t("programmes.archive")}
              title={t("programmes.archiveTitle")}
              body={<p>{t("programmes.archiveBody")}</p>}
              confirm={t("programmes.archive")}
            />
          ) : (
            <ActionButton action={archiveProgramme} fields={{ id: programme.id, archived: "no" }} tone="primary">
              {t("programmes.restore")}
            </ActionButton>
          )}
        </div>
      </div>
    </>
  );
}
