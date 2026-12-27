import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { DialogButton, SelectField } from "@/components/form";
import { InviteForm } from "@/components/invite-form";
import { Badge, DataTable, PageHeader, Section } from "@/components/ui";
import { loadMembers, loadOpenInvitations } from "@/data/settings";
import { ROLES } from "@/domain/options";
import { inviteMember, revokeInvitation, setMember } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { mailIsOn } from "@/server/mail";
import { requireAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.members") });

export default async function MembersPage() {
  const { db, orgId, userId } = await requireAdmin();
  const [{ t, date, dateTime }, members, invitations] = await Promise.all([getI18n(), loadMembers(db, orgId), loadOpenInvitations(db, orgId)]);
  const now = new Date().toISOString();
  return (
    <>
      <PageHeader title={t("settings.section.members")} lead={t("members.lead")} back={{ href: "/settings", label: t("settings.title") }} />
      <div className="space-y-6">
        <Section title={t("members.people")} flush>
          <DataTable
            caption={t("members.people")}
            rows={members}
            rowKey={(m) => m.userId}
            columns={[
              {
                label: t("common.name"),
                isHeading: true,
                cell: (m) => (
                  <>
                    {m.name} {m.userId === userId && <Badge>{t("members.you")}</Badge>}
                    {m.email && <span className="block text-sm font-normal break-all text-muted">{m.email}</span>}
                  </>
                ),
              },
              { label: t("members.role"), cell: (m) => t(`options.role.${m.role}`) },
              {
                label: t("members.worksOn"),
                cell: (m) => {
                  if (m.role === "org_admin") return <span className="text-muted">{t("members.everything")}</span>;
                  if (m.role === "viewer") return <span className="text-muted">{t("members.sharedOnly")}</span>;
                  if (m.worksOn.length === 0) return <span className="text-muted">{t("members.nothingYet")}</span>;
                  return (
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      {m.worksOn.map((w) => (
                        <AppLink key={w.label} href={`/programmes/${w.programmeId}`} className="link">
                          {w.label}
                        </AppLink>
                      ))}
                    </span>
                  );
                },
              },
              { label: t("members.since"), cell: (m) => date(m.since), nowrap: true },
              { label: t("twoStep.title"), cell: (m) => <Badge tone={m.twoStep ? "good" : "neutral"}>{t(m.twoStep ? "twoStep.on" : "twoStep.off")}</Badge> },
              { label: t("members.status"), cell: (m) => <Badge tone={m.status === "active" ? "good" : "danger"}>{t(`options.memberStatus.${m.status}`)}</Badge> },
              {
                label: t("members.change"),
                nowrap: true,
                cell: (m) => (
                  <DialogButton
                    action={setMember}
                    fields={{ user_id: m.userId }}
                    trigger={t("members.change")}
                    label={t("members.changeFor", { name: m.name })}
                    title={t("members.changeFor", { name: m.name })}
                    body={<p>{t("members.changeBody")}</p>}
                    confirm={t("common.save")}
                  >
                    <SelectField name="role" label={t("members.role")} defaultValue={m.role} options={ROLES.map((r) => ({ value: r, label: t(`options.role.${r}`) }))} />
                    <SelectField
                      name="status"
                      label={t("members.status")}
                      hint={t("members.statusHint")}
                      defaultValue={m.status}
                      options={(["active", "suspended"] as const).map((s) => ({ value: s, label: t(`options.memberStatus.${s}`) }))}
                    />
                  </DialogButton>
                ),
              },
            ]}
          />
          <p className="max-w-prose px-4 py-3 text-sm text-muted sm:px-5">{t("members.lostPhone")}</p>
        </Section>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Section title={t("members.invite")}>
            <InviteForm action={inviteMember} sends={mailIsOn()} roles={[...ROLES].reverse().map((r) => ({ value: r, label: t(`options.role.${r}`), hint: t(`members.roleHint.${r}`) }))} />
          </Section>
          <Section title={t("members.waiting")}>
            {invitations.length === 0 ? (
              <p className="text-muted">{t("members.waitingNone")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {invitations.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-semibold break-all">{i.email}</p>
                      <p className="text-sm text-muted">
                        {t(`options.role.${i.role}`)}. {t("members.invitedBy")}: {i.inviter?.full_name ?? t("audit.platform")}.
                      </p>
                      <p className="text-sm text-muted">
                        {i.expires_at < now ? <Badge tone="warn">{t("members.expired")}</Badge> : `${t("members.expires")}: ${dateTime(i.expires_at)}`}
                      </p>
                    </div>
                    <DialogButton
                      action={revokeInvitation}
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
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
