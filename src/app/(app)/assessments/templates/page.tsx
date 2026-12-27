import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { ActionButton, DialogButton, TextField } from "@/components/form";
import { Badge, EmptyState, PageHeader, Section, type Tone } from "@/components/ui";
import { listInstruments } from "@/data/measurement";
import { createInstrument, newVersion } from "@/server/actions/measurement";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("instruments.title") });

const TONE: Record<"draft" | "published" | "retired", Tone> = { draft: "warn", published: "good", retired: "neutral" };

export default async function TemplatesPage() {
  const session = await requireManager();
  const [instruments, { t, number, pick, list }] = await Promise.all([listInstruments(session.db, session.orgId), getI18n()]);
  return (
    <>
      <PageHeader
        title={t("instruments.title")}
        lead={t("instruments.lead")}
        back={{ href: "/assessments", label: t("assessments.title") }}
        actions={
          <DialogButton
            small={false}
            tone="primary"
            action={createInstrument}
            trigger={
              <>
                <Plus aria-hidden className="size-4" />
                {t("instruments.add")}
              </>
            }
            title={t("instruments.add")}
            confirm={t("common.save")}
          >
            <TextField name="code" label={t("instruments.code")} hint={t("instruments.codeHint")} maxLength={20} />
            <TextField name="name_en" label={t("instruments.nameEn")} maxLength={160} />
            <TextField name="name_ms" label={t("instruments.nameMs")} maxLength={160} />
          </DialogButton>
        }
      />
      <div className="space-y-6">
        {instruments.length === 0 && (
          <div className="card">
            <EmptyState title={t("common.none")} />
          </div>
        )}
        {instruments.map((i) => (
          <Section
            key={i.id}
            id={i.code.toLowerCase()}
            title={pick(i, "name")}
            lead={`${i.code}. ${i.programmes.length ? t("instruments.usedBy", { programmes: list(i.programmes.map((p) => p.name)) }) : t("instruments.notUsed")}.`}
            actions={
              i.instrument_versions[0]?.status !== "draft" && (
                <ActionButton action={newVersion} fields={{ instrument_id: i.id }} label={`${t("instruments.newVersion")}: ${pick(i, "name")}`}>
                  {t("instruments.newVersion")}
                </ActionButton>
              )
            }
          >
            <ul className="divide-y divide-line">
              {i.instrument_versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <AppLink href={`/assessments/templates/${v.id}`} className="link">
                      {t("instruments.version", { n: v.version })}
                    </AppLink>
                    <p className="text-sm text-muted">
                      {t(`options.scoring.${v.scoring}`)}. {t("instruments.rangeValue", { min: number(v.score_min, 3, { trim: true }), max: number(v.score_max, 3, { trim: true }), unit: pick(v, "unit") })}.{" "}
                      {t(`options.direction.${v.direction}`)}.
                    </p>
                  </div>
                  <Badge tone={TONE[v.status]}>{t(`options.versionStatus.${v.status}`)}</Badge>
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}
