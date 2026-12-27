import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { CheckField, DialogButton, SelectField, TextField } from "@/components/form";
import { InviteForm } from "@/components/invite-form";
import { Badge, EmptyState, Notice, PageHeader, Section } from "@/components/ui";
import { must } from "@/data/client";
import { loadPlatform } from "@/data/settings";
import { LANGUAGES } from "@/domain/options";
import {
  archiveOrganisation,
  createOrganisation,
  inviteAdministrator,
  revokeAdministratorInvitation,
  setAdministrator,
  setPlatformTwoStep,
} from "@/server/actions/platform";
import { getI18n } from "@/server/i18n";
import { mailIsOn } from "@/server/mail";
import { requirePlatformAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("platform.title") });

/** Two days: one missed night can happen, two should be looked at. */
const BACKUP_LATE_AFTER = 48 * 3_600_000;

export default async function PlatformPage() {
  const { db } = await requirePlatformAdmin();
  const [{ t, date, dateTime }, organisations, { platform_must: rule }, [backup]] = await Promise.all([
    getI18n(),
    loadPlatform(db),
    db.rpc("my_sign_in").single().then(must),
    db.rpc("last_backup").then(must),
  ]);
  const now = new Date().toISOString();
  const backupIsLate = !backup || new Date(backup.made_at).getTime() < new Date(now).getTime() - BACKUP_LATE_AFTER;
  return (
    <>
      <PageHeader
        title={t("platform.title")}
        lead={t("platform.lead")}
        actions={
          <DialogButton
            small={false}
            tone="primary"
            action={createOrganisation}
            trigger={
              <>
                <Plus aria-hidden className="size-4" />
                {t("platform.add")}
              </>
            }
            title={t("platform.add")}
            confirm={t("common.save")}
          >
            <TextField name="name" label={t("platform.name")} maxLength={160} />
            <TextField name="slug" label={t("platform.slug")} hint={t("platform.slugHint")} maxLength={63} />
            <TextField name="participant_code_prefix" label={t("settings.prefix")} hint={t("settings.prefixHint", { example: "P-0001" })} defaultValue="P" maxLength={6} />
            <SelectField name="default_language" label={t("settings.defaultLanguage")} defaultValue="en" options={LANGUAGES.map((l) => ({ value: l, label: t(`options.language.${l}`) }))} />
            <CheckField name="synthetic" label={t("platform.synthetic")} hint={t("platform.syntheticHint")} />
          </DialogButton>
        }
      />
      {organisations.length === 0 && (
        <div className="card">
          <EmptyState title={t("platform.none")} body={t("platform.noneBody")} />
        </div>
      )}
      <div className="space-y-6">
        {organisations.map((o) => (
          <Section
            key={o.id}
            id={o.slug}
            title={o.name}
            lead={`${o.slug}. ${t("platform.since", { date: date(o.createdAt) })}.`}
            actions={
              <>
                {o.synthetic && <Badge>{t("platform.synthetic")}</Badge>}
                <Badge tone={o.archivedAt ? "neutral" : "good"}>{t(o.archivedAt ? "platform.status.archived" : "platform.status.active")}</Badge>
                <DialogButton
                  action={archiveOrganisation}
                  fields={{ id: o.id, name: o.name, archived: o.archivedAt ? "no" : "yes" }}
                  trigger={t(o.archivedAt ? "platform.restore" : "platform.archive")}
                  label={t(o.archivedAt ? "platform.restoreFor" : "platform.archiveFor", { name: o.name })}
                  title={t(o.archivedAt ? "platform.restoreFor" : "platform.archiveFor", { name: o.name })}
                  body={<p>{t(o.archivedAt ? "platform.restoreBody" : "platform.archiveBody", { name: o.name })}</p>}
                  confirm={t(o.archivedAt ? "platform.restore" : "platform.archive")}
                />
              </>
            }
          >
            <h3 className="font-bold text-navy">{t("platform.administrators")}</h3>
            {o.administrators.length + o.invitations.length === 0 && <p className="mt-1 text-muted">{t("platform.noAdministrator")}</p>}
            <ul className="divide-y divide-line">
              {o.administrators.map((a) => {
                const active = a.status === "active";
                return (
                  <li key={a.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="flex flex-wrap items-center gap-2">
                      {a.name} <Badge tone={active ? "good" : "danger"}>{t(`options.memberStatus.${a.status}`)}</Badge>
                    </span>
                    <DialogButton
                      action={setAdministrator}
                      fields={{ organisation_id: o.id, user_id: a.userId, name: a.name, status: active ? "suspended" : "active" }}
                      trigger={t(active ? "platform.suspend" : "platform.reactivate")}
                      label={t(active ? "platform.suspendFor" : "platform.reactivateFor", { name: a.name })}
                      title={t(active ? "platform.suspendFor" : "platform.reactivateFor", { name: a.name })}
                      body={<p>{t(active ? "platform.suspendBody" : "platform.reactivateBody", { organisation: o.name })}</p>}
                      confirm={t(active ? "platform.suspend" : "platform.reactivate")}
                    />
                  </li>
                );
              })}
              {o.invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="break-all">{i.email}</span>
                    <span className="block text-sm text-muted">{i.expiresAt < now ? t("members.expired") : `${t("members.expires")}: ${dateTime(i.expiresAt)}`}</span>
                  </span>
                  <DialogButton
                    action={revokeAdministratorInvitation}
                    fields={{ id: i.id }}
                    trigger={t("members.withdraw")}
                    label={t("members.withdrawFor", { email: i.email })}
                    title={t("members.withdrawFor", { email: i.email })}
                    body={<p>{t("members.withdrawBody")}</p>}
                    confirm={t("members.withdraw")}
                  />
                </li>
              ))}
            </ul>
            {!o.archivedAt && (
              <details className="mt-3 border-t border-line pt-3">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand-dark" aria-label={t("platform.inviteFor", { name: o.name })}>
                  {t("platform.invite")}
                </summary>
                <div className="mt-2 max-w-xl">
                  <InviteForm action={inviteAdministrator} sends={mailIsOn()} organisationId={o.id} />
                </div>
              </details>
            )}
          </Section>
        ))}
        <Section id="backups" title={t("platform.backup.title")}>
          {backup && (
            <p>
              {t("platform.backup.last", { when: dateTime(backup.made_at) })} {t(backup.is_encrypted ? "platform.backup.encrypted" : "platform.backup.open")}
            </p>
          )}
          {backupIsLate && (
            <div className={backup ? "mt-3" : undefined}>
              <Notice tone="warn">{t(backup ? "platform.backup.late" : "platform.backup.none")}</Notice>
            </div>
          )}
        </Section>
        <Section id="two-step" title={t("platform.twoStep.title")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-prose">{t(rule ? "platform.twoStep.must" : "platform.twoStep.may")}</p>
            <DialogButton
              action={setPlatformTwoStep}
              fields={{ must: rule ? "no" : "yes" }}
              trigger={t(rule ? "platform.twoStep.stop" : "platform.twoStep.make")}
              title={t(rule ? "platform.twoStep.stop" : "platform.twoStep.make")}
              body={<p>{t(rule ? "platform.twoStep.stopBody" : "platform.twoStep.makeBody")}</p>}
              confirm={t(rule ? "platform.twoStep.stop" : "platform.twoStep.make")}
            />
          </div>
        </Section>
      </div>
    </>
  );
}
