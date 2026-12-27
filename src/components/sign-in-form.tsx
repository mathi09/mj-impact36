"use client";

import { useState } from "react";
import { signIn } from "@/server/actions/access";
import { ActionForm, CheckField, SubmitButton, TextField } from "./form";
import { useI18n } from "./i18n-provider";

export function SignInForm() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <ActionForm action={signIn} guard={false}>
      <TextField name="email" type="email" inputMode="email" label={t("auth.email")} autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <div>
        <TextField name="password" type={visible ? "text" : "password"} label={t("auth.password")} autoComplete="current-password" />
        <CheckField name="" label={t("auth.showPassword")} checked={visible} onChange={(event) => setVisible(event.target.checked)} />
      </div>
      <SubmitButton className="w-full">{t("auth.signIn")}</SubmitButton>
    </ActionForm>
  );
}
