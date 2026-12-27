import type { Metadata } from "next";
import { ActionForm, CheckField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { PageHeader, Section } from "@/components/ui";
import { loadOrganisation } from "@/data/settings";
import { LANGUAGES, TWO_STEP_SCOPES } from "@/domain/options";
import { saveOrganisation } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { requireAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.organisation") });

export default async function OrganisationPage() {
  const { db, orgId } = await requireAdmin();
  const [{ t }, organisation] = await Promise.all([getI18n(), loadOrganisation(db, orgId)]);
  return (
    <>
      <PageHeader title={t("settings.section.organisation")} back={{ href: "/settings", label: t("settings.title") }} />
      <Section className="max-w-3xl">
        <ActionForm action={saveOrganisation}>
          <TextField name="name" label={t("settings.name")} defaultValue={organisation.name} maxLength={160} />
          <SelectField
            name="default_language"
            label={t("settings.defaultLanguage")}
            hint={t("settings.defaultLanguageHint")}
            defaultValue={organisation.default_language}
            options={LANGUAGES.map((l) => ({ value: l, label: t(`options.language.${l}`) }))}
          />
          <TextField
            name="participant_code_prefix"
            label={t("settings.prefix")}
            hint={t("settings.prefixHint", { example: `${organisation.participant_code_prefix}-0001` })}
            defaultValue={organisation.participant_code_prefix}
            maxLength={6}
          />
          <TextAreaField name="location_options" label={t("settings.locations")} hint={t("settings.locationsHint")} defaultValue={organisation.location_options.join("\n")} rows={8} />
          <TextField name="min_group_size" label={t("settings.minGroup")} hint={t("settings.minGroupHint")} defaultValue={String(organisation.min_group_size)} inputMode="numeric" />
          <TextField name="retention_months" label={t("settings.retention")} hint={t("settings.retentionHint")} defaultValue={String(organisation.retention_months)} inputMode="numeric" />
          <SelectField
            name="two_step_for"
            label={t("settings.twoStep")}
            hint={t("settings.twoStepHint")}
            defaultValue={organisation.two_step_for}
            options={TWO_STEP_SCOPES.map((s) => ({ value: s, label: t(`options.twoStep.${s}`) }))}
          />
          <CheckField name="second_approver" label={t("settings.secondApprover")} hint={t("settings.secondApproverHint")} defaultChecked={organisation.second_approver} />
          <CheckField name="record_reading" label={t("settings.recordReading")} hint={t("settings.recordReadingHint")} defaultChecked={organisation.record_reading} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      </Section>
    </>
  );
}
