"use client";

import { useState } from "react";
import { AGE_BANDS, BUSINESS_SECTORS, BUSINESS_STAGES, CONSENT_PURPOSES, LANGUAGES, type ConsentPurpose } from "@/domain/options";
import type { EnrolResult, MatchChoice } from "@/server/actions/participants";
import { AppLink } from "./app-link";
import { ActionForm, ChoiceField, DateField, SelectField, SubmitButton, TextField, useFormState, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { ButtonLink, Notice, Section } from "./ui";

export interface PersonValues {
  full_name: string;
  phone: string;
  registration_ref: string;
  district: string | null;
  age_band: string | null;
  business_sector: string | null;
  business_stage: string | null;
  preferred_language: string | null;
}

/** Name, contact and business details. Used to enrol and to edit. */
export function PersonFields({ districts, values, editing = false }: { districts: string[]; values?: PersonValues; editing?: boolean }) {
  const { t } = useI18n();
  // A district that was removed from the list stays valid for people who already have it.
  const all = values?.district && !districts.includes(values.district) ? [values.district, ...districts] : districts;
  const none = t("common.notSet");
  return (
    <>
      <Section>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="full_name" label={t("participants.fullName")} defaultValue={values?.full_name} maxLength={120} className="sm:col-span-2" />
          <TextField
            name="phone"
            label={t("participants.phone")}
            hint={
              <>
                {t("participants.phoneHint")} {editing && t("participants.removePhone")}
              </>
            }
            defaultValue={values?.phone}
            type="tel"
            inputMode="tel"
            maxLength={30}
            optional
          />
          <TextField
            name="registration_ref"
            label={t("participants.reference")}
            hint={t("participants.referenceHint")}
            defaultValue={values?.registration_ref}
            maxLength={40}
            optional
          />
        </div>
      </Section>
      <Section title={t("participants.about")} lead={t("participants.aboutHint")}>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            name="district"
            label={t("options.district")}
            options={all.map((d) => ({ value: d, label: d }))}
            defaultValue={values?.district ?? ""}
            placeholder={none}
            optional
          />
          <SelectField
            name="age_band"
            label={t("options.ageBand")}
            options={AGE_BANDS.map((v) => ({ value: v, label: v }))}
            defaultValue={values?.age_band ?? ""}
            placeholder={none}
            optional
          />
          <SelectField
            name="business_sector"
            label={t("options.businessSector")}
            options={BUSINESS_SECTORS.map((v) => ({ value: v, label: t(`options.sector.${v}`) }))}
            defaultValue={values?.business_sector ?? ""}
            placeholder={none}
            optional
          />
          <SelectField
            name="business_stage"
            label={t("options.businessStage")}
            options={BUSINESS_STAGES.map((v) => ({ value: v, label: t(`options.stage.${v}`) }))}
            defaultValue={values?.business_stage ?? ""}
            placeholder={none}
            optional
          />
          <SelectField
            name="preferred_language"
            label={t("options.preferredLanguage")}
            options={LANGUAGES.map((v) => ({ value: v, label: t(`options.language.${v}`) }))}
            defaultValue={values?.preferred_language ?? ""}
            placeholder={none}
            optional
          />
        </div>
      </Section>
    </>
  );
}

function Matches({ matches }: { matches: MatchChoice[] }) {
  const { t } = useI18n();
  const { pending } = useFormState();
  const certain = matches.some((m) => m.kind === "reference");
  return (
    <div role="alert">
      <Notice tone="warn" title={t("participants.matchTitle")}>
        <p>{t("participants.matchBody")}</p>
        <ul className="mt-3 space-y-3">
          {matches.map((m) => (
            <li key={m.participantId} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white p-3">
              <div>
                <p className="font-semibold">
                  {m.name} ({m.code})
                </p>
                <p className="text-sm text-muted">
                  {t(`participants.matchKind.${m.kind}`)}
                  {m.district && ` ${m.district}.`}
                </p>
              </div>
              {m.kind !== "name" && (
                <SubmitButton small name="existing" value={m.participantId} disabled={pending}>
                  {t("participants.useExisting", { code: m.code })}
                </SubmitButton>
              )}
            </li>
          ))}
        </ul>
        {!certain && (
          <div className="mt-3">
            <SubmitButton tone="secondary" small name="existing" value="new" disabled={pending}>
              {t("participants.differentPerson")}
            </SubmitButton>
          </div>
        )}
      </Notice>
    </div>
  );
}

export function EnrolForm({
  action,
  cohorts,
  cohortId,
  districts,
  notices,
  today,
  programmeId,
}: {
  action: FormAction;
  cohorts: { value: string; label: string }[];
  cohortId?: string;
  districts: string[];
  notices: { purpose: ConsentPurpose; text: string }[];
  today: string;
  programmeId: string;
}) {
  const { t } = useI18n();
  const [round, setRound] = useState(0);
  const [cohort, setCohort] = useState(cohortId ?? (cohorts.length === 1 ? cohorts[0]!.value : ""));
  const [result, setResult] = useState<EnrolResult | null>(null);

  if (result?.enrolled) {
    return (
      <Notice tone="good" title={t("participants.enrolled", { name: result.enrolled.name })}>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setResult(null);
              setRound(round + 1);
            }}
          >
            {t("participants.enrolAnother")}
          </button>
          <ButtonLink href={`/participants/${result.enrolled.participantId}`}>{t("participants.openRecord")}</ButtonLink>
        </div>
      </Notice>
    );
  }

  return (
    <ActionForm key={round} action={action} className="space-y-6" onDone={(done) => setResult(done.data as EnrolResult)}>
      {result?.matches && <Matches matches={result.matches} />}
      <Section>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField name="cohort_id" label={t("participants.cohort")} options={cohorts} value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder={t("form.choose")} />
          <DateField name="enrolled_on" label={t("participants.enrolledOn")} defaultValue={today} max={today} />
        </div>
      </Section>
      <PersonFields districts={districts} />
      <Section title={t("participants.permissions")} lead={t("participants.permissionsLead")}>
        <div className="space-y-6">
          {CONSENT_PURPOSES.map((purpose) => {
            const notice = notices.find((x) => x.purpose === purpose);
            return (
              <ChoiceField
                key={purpose}
                name={`consents.${purpose}`}
                label={t(`options.purpose.${purpose}`)}
                hint={
                  notice && (
                    <details>
                      <summary className="font-semibold text-brand">{t("participants.readNotice")}</summary>
                      <span className="mt-1 block max-w-prose rounded-md bg-wash p-3 whitespace-pre-line text-ink">{notice.text}</span>
                    </details>
                  )
                }
                defaultValue="not_asked"
                options={[
                  { value: "granted", label: t("participants.granted") },
                  { value: "declined", label: t("participants.declined") },
                  { value: "not_asked", label: t("participants.notAsked") },
                ]}
              />
            );
          })}
          <div className="grid gap-5 sm:grid-cols-2">
            <DateField name="consent_date" label={t("participants.permissionDate")} defaultValue={today} max={today} />
            <SelectField
              name="consent_method"
              label={t("participants.permissionMethod")}
              options={(["written", "verbal", "digital"] as const).map((v) => ({ value: v, label: t(`options.method.${v}`) }))}
            />
          </div>
        </div>
      </Section>
      <div className="flex flex-wrap gap-3">
        <SubmitButton>{t("participants.enrol")}</SubmitButton>
        <AppLink href={`/participants?programme=${programmeId}`} className="btn btn-secondary">
          {t("common.cancel")}
        </AppLink>
      </div>
    </ActionForm>
  );
}
