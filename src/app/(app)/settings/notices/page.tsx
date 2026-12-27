import type { Metadata } from "next";
import { DialogButton, TextAreaField } from "@/components/form";
import { Notice, PageHeader, Section } from "@/components/ui";
import { loadNotices, type Notice as NoticeRecord } from "@/data/settings";
import { CONSENT_PURPOSES } from "@/domain/options";
import { publishNotice } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.notices") });

export default async function NoticesPage() {
  const { db, orgId, role } = await requireManager();
  const [{ t, date }, notices] = await Promise.all([getI18n(), loadNotices(db, orgId)]);
  const texts = (notice: NoticeRecord) => (
    <dl className="grid gap-4 lg:grid-cols-2">
      <div lang="en">
        <dt className="text-sm font-semibold text-muted">{t("notices.english")}</dt>
        <dd className="mt-1 whitespace-pre-line">{notice.body_en}</dd>
      </div>
      <div lang="ms">
        <dt className="text-sm font-semibold text-muted">{t("notices.malay")}</dt>
        <dd className="mt-1 whitespace-pre-line">{notice.body_ms}</dd>
      </div>
    </dl>
  );
  return (
    <>
      <PageHeader title={t("settings.section.notices")} lead={t("notices.lead")} back={{ href: "/settings", label: t("settings.title") }} />
      <div className="space-y-6">
        <Notice tone="warn" title={t("notices.checkTitle")}>
          {t("notices.checkBody")}
        </Notice>
        {CONSENT_PURPOSES.map((purpose) => {
          const [current, ...earlier] = notices.filter((n) => n.purpose === purpose);
          if (!current) return null;
          const name = t(`options.purpose.${purpose}`);
          return (
            <Section
              key={purpose}
              id={purpose}
              title={name}
              lead={t("notices.version", { version: current.version, date: date(current.published_at) })}
              actions={
                role === "org_admin" && (
                  <DialogButton
                    key={current.id}
                    action={publishNotice}
                    fields={{ purpose }}
                    trigger={t("notices.write")}
                    label={t("notices.writeFor", { purpose: name })}
                    title={t("notices.writeFor", { purpose: name })}
                    body={<p>{t("notices.writeBody")}</p>}
                    confirm={t("common.save")}
                  >
                    <TextAreaField name="body_en" label={t("notices.bodyEn")} defaultValue={current.body_en} rows={6} maxLength={4000} />
                    <TextAreaField name="body_ms" label={t("notices.bodyMs")} defaultValue={current.body_ms} rows={6} maxLength={4000} />
                  </DialogButton>
                )
              }
            >
              {texts(current)}
              {earlier.length > 0 && (
                <details className="mt-4 border-t border-line pt-3">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand-dark">{t("notices.earlier")}</summary>
                  <ul className="mt-2 space-y-5">
                    {earlier.map((notice) => (
                      <li key={notice.id}>
                        <p className="mb-2 font-semibold">{t("notices.earlierVersion", { version: notice.version, date: date(notice.published_at) })}</p>
                        {texts(notice)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Section>
          );
        })}
      </div>
    </>
  );
}
