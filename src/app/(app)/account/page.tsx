import type { Metadata } from "next";
import { ActionForm, DialogButton, SelectField, SubmitButton, TextField } from "@/components/form";
import { SwitchTo } from "@/components/switch-to";
import { Badge, ButtonLink, PageHeader, Section } from "@/components/ui";
import { malaysianDate } from "@/domain/dates";
import { LANGUAGES } from "@/domain/options";
import { changePassword, removeDevice, saveProfile } from "@/server/actions/access";
import { getI18n } from "@/server/i18n";
import { requireSession } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("account.title") });

export default async function AccountPage() {
  const session = await requireSession();
  const { t, date } = await getI18n();
  const { devices } = session;
  return (
    <>
      <PageHeader title={t("account.title")} lead={session.email} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title={t("account.organisations")} flush>
          {session.memberships.length === 0 && !session.isPlatformAdmin && <p className="px-5 pb-4 text-muted">{t("account.noOrganisation")}</p>}
          <ul className="divide-y divide-line">
            {session.isPlatformAdmin && <li className="px-4 py-3 font-semibold sm:px-5">{t("options.platformRole")}</li>}
            {session.memberships.map((m) => (
              <li key={m.organisationId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div>
                  <p className="font-semibold">{m.organisationName}</p>
                  <p className="text-sm text-muted">{t(`options.role.${m.role}`)}</p>
                </div>
                {m.organisationId === session.active?.organisationId ? (
                  <Badge tone="good">{t("account.active")}</Badge>
                ) : (
                  <SwitchTo organisation={m.organisationId} label={t("nav.switchTo", { name: m.organisationName })}>
                    {t("account.makeActive")}
                  </SwitchTo>
                )}
              </li>
            ))}
          </ul>
        </Section>
        <Section title={t("account.details")}>
          <ActionForm action={saveProfile} key={session.language}>
            <TextField name="full_name" label={t("auth.fullName")} defaultValue={session.fullName} maxLength={120} autoComplete="name" />
            <SelectField
              name="language"
              label={t("account.language")}
              hint={t("account.languageHint")}
              defaultValue={session.language}
              options={LANGUAGES.map((l) => ({ value: l, label: t(`options.language.${l}`) }))}
            />
            <SubmitButton>{t("common.save")}</SubmitButton>
          </ActionForm>
        </Section>
        <Section title={t("account.changePassword")}>
          <ActionForm action={changePassword} resetOnDone>
            <TextField name="current" type="password" label={t("account.currentPassword")} autoComplete="current-password" />
            <TextField name="password" type="password" label={t("account.newPassword")} hint={t("errors.passwordRule")} autoComplete="new-password" />
            <TextField name="repeat" type="password" label={t("auth.repeatPassword")} autoComplete="new-password" />
            <SubmitButton>{t("account.changePassword")}</SubmitButton>
          </ActionForm>
        </Section>
        <Section id="two-step" title={t("twoStep.title")} actions={<Badge tone={devices.length ? "good" : "neutral"}>{t(devices.length ? "twoStep.on" : "twoStep.off")}</Badge>}>
          <p>{t("twoStep.lead")}</p>
          {devices.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {devices.map((device) => (
                <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold wrap-anywhere">{device.name}</p>
                    <p className="text-sm text-muted">{t("twoStep.added", { date: date(malaysianDate(new Date(device.since))) })}</p>
                  </div>
                  <DialogButton
                    action={removeDevice}
                    fields={{ factor: device.id }}
                    trigger={t("common.remove")}
                    label={t("twoStep.removeFor", { name: device.name })}
                    title={t("twoStep.removeFor", { name: device.name })}
                    body={<p>{t(devices.length === 1 ? "twoStep.removeLast" : "twoStep.removeBody")}</p>}
                    confirm={t("common.remove")}
                    tone="secondary"
                  >
                    <TextField name="current" type="password" label={t("twoStep.password")} autoComplete="current-password" />
                  </DialogButton>
                </li>
              ))}
            </ul>
          )}
          {devices.length === 1 && <p className="mt-4 text-sm text-muted">{t("twoStep.second")}</p>}
          {devices.length < 5 && (
            <div className="mt-4">
              <ButtonLink href="/two-step" tone={devices.length ? "secondary" : "primary"}>
                {t(devices.length ? "twoStep.add" : "twoStep.setUp")}
              </ButtonLink>
            </div>
          )}
        </Section>
      </div>
    </>
  );
}
