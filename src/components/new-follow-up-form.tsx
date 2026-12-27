"use client";

import { useState } from "react";
import type { RosterChoice } from "@/data/sessions";
import type { Assignee } from "@/data/staff";
import { RESPONSIBLE_PARTIES } from "@/domain/options";
import { AppLink } from "./app-link";
import { ActionForm, DateField, SelectField, SubmitButton, TextAreaField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Section } from "./ui";

export function NewFollowUpForm({
  action,
  people,
  enrolmentId,
  sessionId,
  assignees,
  self,
  today,
  dueOn,
  cancelHref,
}: {
  action: FormAction;
  people: RosterChoice[];
  enrolmentId?: string;
  sessionId?: string;
  assignees: Assignee[];
  self: string;
  today: string;
  dueOn: string;
  cancelHref: string;
}) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState(enrolmentId ?? "");
  const [assignee, setAssignee] = useState(self);
  const cohort = people.find((p) => p.enrolmentId === chosen)?.cohortId;
  const available = assignees.filter((a) => !cohort || a.cohortIds === null || a.cohortIds.includes(cohort));
  return (
    <Section>
      <ActionForm action={action} className="grid gap-5 sm:grid-cols-2">
        {sessionId && <input type="hidden" name="session_id" value={sessionId} />}
        <SelectField
          name="enrolment_id"
          label={t("followUps.participant")}
          options={people.map((p) => ({ value: p.enrolmentId, label: `${p.name} (${p.code})` }))}
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
          placeholder={t("form.choose")}
          className="sm:col-span-2"
        />
        <TextAreaField name="challenge" label={t("followUps.challenge")} hint={t("followUps.challengeHint")} rows={2} maxLength={1000} className="sm:col-span-2" />
        <TextAreaField name="action_agreed" label={t("followUps.action")} hint={t("followUps.actionHint")} rows={2} maxLength={1000} className="sm:col-span-2" />
        <SelectField name="responsible" label={t("followUps.responsible")} options={RESPONSIBLE_PARTIES.map((v) => ({ value: v, label: t(`options.responsible.${v}`) }))} />
        <SelectField
          name="assigned_to"
          label={t("followUps.assignedTo")}
          options={available}
          value={available.some((a) => a.value === assignee) ? assignee : ""}
          placeholder={available.some((a) => a.value === assignee) ? undefined : t("form.choose")}
          onChange={(e) => setAssignee(e.target.value)}
        />
        <DateField name="due_on" label={t("followUps.dueOn")} defaultValue={dueOn} min={today} />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <SubmitButton>{t("common.save")}</SubmitButton>
          <AppLink href={cancelHref} className="btn btn-secondary">
            {t("common.cancel")}
          </AppLink>
        </div>
      </ActionForm>
    </Section>
  );
}
