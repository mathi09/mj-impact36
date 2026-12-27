"use client";

import { useState } from "react";
import { askForLink, chooseNewPassword } from "@/server/actions/access";
import { ActionForm, SubmitButton, TextField } from "./form";
import { useI18n } from "./i18n-provider";
import { Notice } from "./ui";

/** Says the same for every address, so that nobody can find out who has an account. */
export function ForgotForm() {
  const { t } = useI18n();
  const [asked, setAsked] = useState<string | null>(null);
  return (
    <>
      <div role="status">
        {asked && (
          <Notice tone="good" title={t("auth.forgotSentTitle")}>
            <p className="wrap-anywhere">{t("auth.forgotSent", { email: asked })}</p>
            <p className="mt-2">{t("auth.forgotNothing")}</p>
          </Notice>
        )}
      </div>
      {!asked && (
        <ActionForm
          action={askForLink}
          guard={false}
          onDone={({ data }) => {
            if (typeof data === "string") setAsked(data);
          }}
        >
          <TextField name="email" type="email" inputMode="email" label={t("auth.email")} autoComplete="username" autoCapitalize="none" spellCheck={false} />
          <SubmitButton className="w-full">{t("auth.forgotSend")}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}

export function NewPasswordForm({ token }: { token: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={chooseNewPassword} guard={false}>
      <input type="hidden" name="token" value={token} />
      <TextField name="password" type="password" label={t("account.newPassword")} hint={t("errors.passwordRule")} autoComplete="new-password" />
      <TextField name="repeat" type="password" label={t("auth.repeatPassword")} autoComplete="new-password" />
      <SubmitButton className="w-full">{t("auth.resetSave")}</SubmitButton>
    </ActionForm>
  );
}
