"use client";

import { useState } from "react";
import { CopyField } from "./copy-field";
import { ActionForm, ChoiceField, SubmitButton, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { Notice } from "./ui";

interface Invitation {
  email: string;
  link: string;
  /** "off" when this installation sends no email. */
  sent: "yes" | "no" | "off";
}
const isInvitation = (data: unknown): data is Invitation => typeof data === "object" && data !== null && "link" in data && "email" in data && "sent" in data;

/** Makes an invitation and shows its link once, for the administrator to pass on. With a mail server it is sent as well. */
export function InviteForm({
  action,
  sends,
  organisationId,
  roles,
}: {
  action: FormAction;
  /** Whether this installation sends email. */
  sends: boolean;
  /** For a platform administrator, who invites into any organisation. */
  organisationId?: string;
  /** Left out when only administrators can be invited. */
  roles?: { value: string; label: string; hint: string }[];
}) {
  const { t } = useI18n();
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  return (
    <div className="space-y-5">
      <ActionForm
        action={action}
        guard={false}
        resetOnDone
        onDone={({ data }) => {
          if (isInvitation(data)) setInvitation(data);
        }}
      >
        {organisationId && <input type="hidden" name="organisation_id" value={organisationId} />}
        <TextField name="email" type="email" label={t("members.email")} hint={t(sends ? "members.emailHintSent" : "members.emailHint")} maxLength={200} autoComplete="off" />
        {roles && <ChoiceField name="role" label={t("members.role")} options={roles} />}
        <SubmitButton>{t(sends ? "members.send" : "members.create")}</SubmitButton>
      </ActionForm>
      {invitation && <InvitationLink key={invitation.link} {...invitation} />}
    </div>
  );
}

function InvitationLink({ email, link, sent }: Invitation) {
  const { t } = useI18n();
  return (
    <div className="rounded-md border border-line bg-wash p-4">
      <h3 className="font-bold wrap-anywhere">{t("members.linkTitle", { email })}</h3>
      {sent === "no" && (
        <div className="mt-3">
          <Notice tone="warn">{t("members.notSent")}</Notice>
        </div>
      )}
      <p className="mt-1 mb-3 text-sm text-muted">{t(sent === "yes" ? "members.sentBody" : "members.linkBody")}</p>
      <CopyField value={link} label={t("members.link")} button={t("members.copy")} done={t("members.copied")} tone="primary" testId="invitation-link" />
    </div>
  );
}
