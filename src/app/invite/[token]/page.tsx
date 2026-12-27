import type { Metadata } from "next";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { SignOutButton } from "@/components/preferences";
import { PublicFrame } from "@/components/public-frame";
import { ButtonLink, Notice } from "@/components/ui";
import { LANGUAGES } from "@/domain/options";
import { acceptInvitation, joinOrganisation } from "@/server/actions/access";
import { getI18n } from "@/server/i18n";
import { findInvitation } from "@/server/invitations";
import { getSignIn } from "@/server/session";

export const metadata: Metadata = { referrer: "no-referrer" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { t, dateTime, language } = await getI18n();
  const [invitation, signIn] = await Promise.all([findInvitation(token), getSignIn()]);
  if (!invitation) {
    return (
      <PublicFrame>
        <h1 className="text-2xl font-bold">{t("auth.inviteInvalidTitle")}</h1>
        <p className="mt-2 text-muted">{t("auth.inviteInvalidBody")}</p>
      </PublicFrame>
    );
  }
  const session = signIn.state === "ready" ? signIn.session : null;
  const sameAddress = session?.email.toLowerCase() === invitation.email;
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t("auth.inviteTitle", { organisation: invitation.organisation })}</h1>
      <p className="mt-2">{t("auth.inviteLead", { role: t(`options.role.${invitation.role}`), email: invitation.email })}</p>
      <p className="mt-1 mb-6 text-sm text-muted">{t("auth.inviteExpires", { date: dateTime(invitation.expiresAt) })}</p>
      {signIn.state === "code" && (
        <div className="space-y-4">
          <Notice tone="warn">{t("auth.codeFirst", { email: signIn.email })}</Notice>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/sign-in/code" tone="primary" small>
              {t("twoStep.codeTitle")}
            </ButtonLink>
            <SignOutButton />
          </div>
        </div>
      )}
      {session && !sameAddress && (
        <div className="space-y-4">
          <Notice tone="warn">{t("auth.otherAccount", { email: session.email })}</Notice>
          <SignOutButton />
        </div>
      )}
      {session && sameAddress && (
        <ActionForm action={joinOrganisation} guard={false}>
          <p>{t("auth.acceptExisting")}</p>
          <input type="hidden" name="token" value={token} />
          <SubmitButton>{t("auth.accept")}</SubmitButton>
        </ActionForm>
      )}
      {signIn.state === "none" && (
        <ActionForm action={acceptInvitation}>
          <input type="hidden" name="token" value={token} />
          <TextField name="full_name" label={t("auth.fullName")} autoComplete="name" maxLength={120} />
          <SelectField name="language" label={t("account.language")} defaultValue={language} options={LANGUAGES.map((l) => ({ value: l, label: t(`options.language.${l}`) }))} />
          <TextField name="password" type="password" label={t("auth.newPassword")} hint={t("errors.passwordRule")} autoComplete="new-password" />
          <TextField name="repeat" type="password" label={t("auth.repeatPassword")} autoComplete="new-password" />
          <SubmitButton className="w-full">{t("auth.accept")}</SubmitButton>
        </ActionForm>
      )}
    </PublicFrame>
  );
}
