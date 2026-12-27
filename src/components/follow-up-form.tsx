"use client";

import { useState } from "react";
import { RESPONSIBLE_PARTIES } from "@/domain/options";
import { ActionForm, CheckField, ChoiceField, DateField, SelectField, SubmitButton, TextAreaField, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";

/** Completing an action and agreeing the next one happen in one step. What is already known is filled in. */
export function FollowUpForm({
  action,
  followUp,
  today,
  nextDue,
}: {
  action: FormAction;
  followUp: { id: string; challenge: string; responsible: string; dueOn: string; progress: string | null; result: string | null; evidenceRef: string | null };
  today: string;
  nextDue: string;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState("completed");
  const [planNext, setPlanNext] = useState(false);
  const closing = status !== "in_progress";
  return (
    <ActionForm action={action}>
      <input type="hidden" name="id" value={followUp.id} />
      <ChoiceField
        name="status"
        label={t("followUps.status")}
        defaultValue={status}
        onChange={(v) => {
          setStatus(v);
          if (v === "in_progress") setPlanNext(false);
        }}
        options={[
          { value: "completed", label: t("followUps.markCompleted") },
          { value: "in_progress", label: t("followUps.markProgress") },
          { value: "cancelled", label: t("followUps.markCancelled") },
        ]}
      />
      {status === "completed" && <TextAreaField name="result" label={t("followUps.result")} hint={t("followUps.resultHint")} defaultValue={followUp.result ?? ""} rows={3} maxLength={2000} />}
      {status !== "completed" && <TextAreaField name="progress" label={t("followUps.progress")} defaultValue={followUp.progress ?? ""} rows={3} maxLength={2000} optional />}
      {status === "in_progress" && <DateField name="due_on" label={t("followUps.changeDue")} hint={t("followUps.changeDueHint")} defaultValue={followUp.dueOn} />}
      <TextField name="evidence_ref" label={t("followUps.evidence")} hint={t("followUps.evidenceHint")} defaultValue={followUp.evidenceRef ?? ""} maxLength={500} optional />
      {closing && (
        <div className="rounded-lg border border-line bg-wash p-4">
          <CheckField name="plan_next" label={<span className="font-semibold">{t("followUps.planNext")}</span>} hint={t("followUps.nextLead")} checked={planNext} onChange={(e) => setPlanNext(e.target.checked)} />
          {planNext && (
            <div className="mt-3 space-y-5">
              <TextAreaField name="next_action" label={t("followUps.nextAction")} hint={t("followUps.actionHint")} rows={2} maxLength={1000} />
              <DateField name="next_due_on" label={t("followUps.dueOn")} defaultValue={nextDue} min={today} />
              <SelectField
                name="next_responsible"
                label={t("followUps.responsible")}
                defaultValue={followUp.responsible}
                options={RESPONSIBLE_PARTIES.map((v) => ({ value: v, label: t(`options.responsible.${v}`) }))}
              />
              <TextAreaField name="next_challenge" label={t("followUps.challenge")} defaultValue={followUp.challenge} rows={2} maxLength={1000} />
            </div>
          )}
        </div>
      )}
      <SubmitButton>{t("followUps.save")}</SubmitButton>
    </ActionForm>
  );
}
