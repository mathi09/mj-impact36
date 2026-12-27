"use client";

import { useState } from "react";
import type { RosterChoice } from "@/data/sessions";
import { AppLink } from "./app-link";
import { ActionForm, ChoiceField, DateField, SelectField, SubmitButton, TextAreaField, TextField, useFormState, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Section } from "./ui";

export interface SessionValues {
  id: string;
  kind: "training" | "coaching";
  title: string;
  objectives: string | null;
  facilitator_id: string | null;
  facilitator_name: string | null;
  session_date: string;
  starts_at: string | null;
  ends_at: string | null;
  mode: "in_person" | "online";
  venue: string | null;
  online_link: string | null;
}

function PeoplePicker({ people }: { people: RosterChoice[] }) {
  const { t } = useI18n();
  const error = useFormState().errors.enrolments;
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-1.5 font-semibold text-navy">{t("sessions.chooseParticipants")}</legend>
      <div className="max-h-72 overflow-y-auto rounded-md border border-field p-3" tabIndex={0} data-invalid={error ? "" : undefined}>
        {people.length === 0 && <p className="text-muted">{t("participants.noneYet")}</p>}
        {people.map((p) => (
          <label key={p.enrolmentId} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" name="enrolments[]" value={p.enrolmentId} className="size-5 shrink-0 accent-brand" />
            <span>
              {p.name} <span className="text-sm text-muted">{p.code}</span>
            </span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-sm font-semibold text-danger">{error}</p>}
    </fieldset>
  );
}

export function SessionForm({
  action,
  values,
  cohorts = [],
  cohortId,
  kind: startKind = "training",
  canTrain,
  staff,
  self,
  people = [],
  today,
  cancelHref,
}: {
  action: FormAction;
  values?: SessionValues;
  cohorts?: { value: string; label: string }[];
  cohortId?: string;
  kind?: "training" | "coaching";
  /** Coaches plan coaching only. */
  canTrain: boolean;
  staff: { value: string; label: string }[];
  self: string;
  people?: RosterChoice[];
  today: string;
  cancelHref: string;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState(values?.kind ?? (canTrain ? startKind : "coaching"));
  const [format, setFormat] = useState("group");
  const [cohort, setCohort] = useState(cohortId ?? (cohorts.length === 1 ? cohorts[0]!.value : ""));
  const [facilitator, setFacilitator] = useState(values ? (values.facilitator_id ?? "other") : self);
  const [mode, setMode] = useState(values?.mode ?? "in_person");

  return (
    <Section>
      <ActionForm action={action} className="grid gap-5 sm:grid-cols-2">
        {values ? (
          <input type="hidden" name="id" value={values.id} />
        ) : (
          <>
            {canTrain ? (
              <ChoiceField
                name="kind"
                label={t("sessions.kind")}
                defaultValue={kind}
                onChange={(v) => setKind(v as "training" | "coaching")}
                options={(["training", "coaching"] as const).map((v) => ({ value: v, label: t(`options.sessionKind.${v}`) }))}
              />
            ) : (
              <input type="hidden" name="kind" value="coaching" />
            )}
            <SelectField name="cohort_id" label={t("participants.cohort")} options={cohorts} value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder={t("form.choose")} />
            {kind === "coaching" && (
              <ChoiceField
                className="sm:col-span-2"
                name="format"
                label={t("sessions.format")}
                hint={t("sessions.formatHint")}
                defaultValue={format}
                onChange={setFormat}
                options={(["group", "individual"] as const).map((v) => ({ value: v, label: t(`options.sessionFormat.${v}`) }))}
              />
            )}
            {kind === "coaching" && format === "individual" && cohort && <PeoplePicker key={cohort} people={people.filter((p) => p.cohortId === cohort)} />}
          </>
        )}
        <TextField name="title" label={t("sessions.name")} defaultValue={values?.title} maxLength={200} className="sm:col-span-2" />
        <DateField name="session_date" label={t("sessions.date")} defaultValue={values?.session_date ?? today} />
        <div className="grid grid-cols-2 gap-3">
          <TextField name="starts_at" type="time" label={t("sessions.startsAt")} defaultValue={values?.starts_at?.slice(0, 5)} optional />
          <TextField name="ends_at" type="time" label={t("sessions.endsAt")} defaultValue={values?.ends_at?.slice(0, 5)} optional />
        </div>
        <SelectField
          name="facilitator"
          label={t("sessions.facilitator")}
          options={[...staff, { value: "other", label: t("sessions.someoneElse") }]}
          value={facilitator}
          onChange={(e) => setFacilitator(e.target.value)}
        />
        {facilitator === "other" ? <TextField name="facilitator_name" label={t("sessions.facilitatorName")} defaultValue={values?.facilitator_name ?? ""} maxLength={160} /> : <div className="hidden sm:block" />}
        <ChoiceField
          name="mode"
          label={t("sessions.mode")}
          defaultValue={mode}
          onChange={(v) => setMode(v as "in_person" | "online")}
          options={(["in_person", "online"] as const).map((v) => ({ value: v, label: t(`options.mode.${v}`) }))}
        />
        {mode === "online" ? (
          <TextField name="online_link" type="url" inputMode="url" label={t("sessions.link")} hint={t("sessions.linkHint")} defaultValue={values?.online_link ?? ""} maxLength={500} optional />
        ) : (
          <TextField name="venue" label={t("sessions.venue")} defaultValue={values?.venue ?? ""} maxLength={200} optional />
        )}
        <TextAreaField name="objectives" label={t("sessions.objectives")} defaultValue={values?.objectives ?? ""} maxLength={2000} rows={3} optional className="sm:col-span-2" />
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <SubmitButton>{t("common.save")}</SubmitButton>
          <AppLink href={cancelHref} className="btn btn-secondary">
            {t("common.cancel")}
          </AppLink>
        </div>
      </ActionForm>
    </Section>
  );
}
