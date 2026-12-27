import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionButton, DialogButton } from "@/components/form";
import { TemplateForm } from "@/components/template-form";
import { Badge, DataTable, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadVersion } from "@/data/measurement";
import { newVersion, publishVersion, retireVersion, saveVersion } from "@/server/actions/measurement";
import { getI18n } from "@/server/i18n";
import { asId } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("instruments.title") });

export default async function TemplatePage({ params }: PageProps<"/assessments/templates/[id]">) {
  const session = await requireManager();
  const [version, { t, n, number, pick }] = await Promise.all([loadVersion(session.db, session.orgId, asId((await params).id)), getI18n()]);
  if (!version) notFound();
  const plain = (value: number) => number(value, 3, { trim: true });
  const draft = version.status === "draft";
  return (
    <>
      <PageHeader
        title={`${pick(version.instrument, "name")}, ${t("instruments.version", { n: version.version }).toLowerCase()}`}
        back={{ href: "/assessments/templates", label: t("instruments.title") }}
        badge={
          <>
            <Badge tone={draft ? "warn" : version.status === "published" ? "good" : "neutral"}>{t(`options.versionStatus.${version.status}`)}</Badge>
            <Badge>{n("instruments.responses", version.responses)}</Badge>
          </>
        }
        actions={
          draft ? (
            <DialogButton
              small={false}
              tone="primary"
              action={publishVersion}
              fields={{ id: version.id }}
              trigger={t("instruments.publish")}
              title={t("instruments.publishTitle")}
              body={<p>{t("instruments.publishBody")}</p>}
              confirm={t("instruments.publish")}
            />
          ) : (
            <>
              <ActionButton small={false} action={newVersion} fields={{ instrument_id: version.instrument_id }}>
                {t("instruments.newVersion")}
              </ActionButton>
              <ActionButton small={false} action={retireVersion} fields={{ id: version.id, retired: version.status === "published" ? "yes" : "" }}>
                {t(version.status === "published" ? "instruments.retire" : "instruments.restore")}
              </ActionButton>
            </>
          )
        }
      />
      <div className="space-y-6">
        <Notice tone={draft ? "warn" : "info"}>{t(draft ? "instruments.draftNotice" : version.responses > 0 ? "instruments.lockedNotice" : "instruments.publishedNotice")}</Notice>
        {draft ? (
          <TemplateForm action={saveVersion} version={version} />
        ) : (
          <>
            <Section>
              <Facts
                columns={3}
                items={[
                  { label: t("instruments.scoring"), value: t(`options.scoring.${version.scoring}`) },
                  { label: t("instruments.range"), value: t("instruments.rangeValue", { min: plain(version.score_min), max: plain(version.score_max), unit: pick(version, "unit") }) },
                  { label: t("instruments.direction"), value: t(`options.direction.${version.direction}`) },
                ]}
              />
            </Section>
            {version.instrument_items.length > 0 && (
              <Section title={t("instruments.questions")} flush>
                <DataTable
                  caption={t("instruments.questions")}
                  rows={version.instrument_items}
                  rowKey={(i) => i.id}
                  columns={[
                    { label: t("instruments.textEn"), isHeading: true, cell: (i) => <span lang="en">{`${i.position}. ${i.text_en}`}</span> },
                    { label: t("instruments.textMs"), cell: (i) => <span lang="ms">{i.text_ms}</span> },
                    { label: t("instruments.range"), nowrap: true, cell: (i) => t("common.fromTo", { from: plain(i.value_min), to: plain(i.value_max) }) },
                    { label: t("common.status"), cell: (i) => (i.is_required ? t("instruments.required") : t("common.optional")) },
                  ]}
                />
              </Section>
            )}
          </>
        )}
      </div>
    </>
  );
}
