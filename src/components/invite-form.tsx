"use client";

import { Copy } from "lucide-react";
import { useRef, useState } from "react";
import { ActionForm, ChoiceField, SubmitButton, TextField, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";
import { useToast } from "./toaster";

interface Invitation {
  email: string;
  link: string;
}
const isInvitation = (data: unknown): data is Invitation => typeof data === "object" && data !== null && "link" in data && "email" in data;

/** Makes an invitation and shows its link once, for the administrator to pass on. */
export function InviteForm({
  action,
  organisationId,
  roles,
}: {
  action: FormAction;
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
        <TextField name="email" type="email" label={t("members.email")} hint={t("members.emailHint")} maxLength={200} autoComplete="off" />
        {roles && <ChoiceField name="role" label={t("members.role")} options={roles} />}
        <SubmitButton>{t("members.create")}</SubmitButton>
      </ActionForm>
      {invitation && <InvitationLink key={invitation.link} {...invitation} />}
    </div>
  );
}

function InvitationLink({ email, link }: Invitation) {
  const { t } = useI18n();
  const toast = useToast();
  const field = useRef<HTMLInputElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(t("members.copied"));
    } catch {
      // Browsers allow copying only on a secure address.
      field.current?.select();
      toast(t("members.copyManually"));
    }
  };
  return (
    <div className="rounded-md border border-line bg-wash p-4">
      <h3 className="font-bold">{t("members.linkTitle", { email })}</h3>
      <p className="mt-1 text-sm text-muted">{t("members.linkBody")}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <input ref={field} readOnly value={link} aria-label={t("members.link")} data-testid="invitation-link" className="input min-w-0 flex-1 basis-56 font-mono text-sm" onFocus={(event) => event.target.select()} />
        <button type="button" className="btn btn-primary" onClick={copy}>
          <Copy aria-hidden className="size-4" />
          {t("members.copy")}
        </button>
      </div>
    </div>
  );
}
