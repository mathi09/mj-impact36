import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { DialogButton, TextField } from "@/components/form";
import { Badge, ButtonLink, DataTable, PageHeader, Section } from "@/components/ui";
import { loadIndicators, type IndicatorRecord } from "@/data/measurement";
import { unitText } from "@/i18n/values";
import { renameMeasure, switchMeasure } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.measures") });

export default async function MeasuresPage() {
  const { db, orgId, role } = await requireManager();
  const [i18n, measures] = await Promise.all([getI18n(), loadIndicators(db, orgId)]);
  const { t, number, pick, list } = i18n;
  const admin = role === "org_admin";
  const range = (m: IndicatorRecord) => {
    const [min, max] = [m.value_min, m.value_max].map((v) => (v === null ? null : number(v, 2, { trim: true })));
    if (m.value_type === "codes") return list(m.options.map((o) => pick({ label_en: o.en, label_ms: o.ms }, "label")));
    if (min && max) return t("measures.between", { min, max });
    return min ? t("measures.from", { min }) : max ? t("measures.upTo", { max }) : t("measures.noLimit");
  };
  return (
    <>
      <PageHeader
        title={t("settings.section.measures")}
        lead={t("measures.lead")}
        back={{ href: "/settings", label: t("settings.title") }}
        actions={
          admin && (
            <ButtonLink href="/settings/measures/new" tone="primary" icon={Plus}>
              {t("measures.add")}
            </ButtonLink>
          )
        }
      />
      <Section title={t("settings.section.measures")} flush>
        <DataTable
          caption={t("settings.section.measures")}
          rows={measures}
          rowKey={(m) => m.id}
          columns={[
            {
              label: t("common.name"),
              isHeading: true,
              cell: (m) => (
                <>
                  {pick(m, "label")}
                  <span className="block text-sm font-normal text-muted">{m.code}</span>
                </>
              ),
            },
            { label: t("measures.type"), cell: (m) => t(`options.indicatorType.${m.value_type}`) },
            { label: t("measures.unit"), cell: (m) => unitText(i18n, m.unit) },
            { label: t("measures.range"), cell: (m) => <span className="block max-w-xs">{range(m)}</span> },
            { label: t("measures.month"), cell: (m) => (m.needs_month ? t("common.yes") : t("common.no")) },
            { label: t("common.status"), cell: (m) => <Badge tone={m.is_active ? "good" : "neutral"}>{m.is_active ? t("measures.on") : t("measures.off")}</Badge> },
            ...(admin
              ? [
                  {
                    label: t("common.edit"),
                    cell: (m: IndicatorRecord) => {
                      const name = pick(m, "label");
                      return (
                        <div className="flex flex-wrap gap-2">
                          <DialogButton
                            action={renameMeasure}
                            fields={{ id: m.id }}
                            trigger={t("measures.rename")}
                            label={t("measures.renameFor", { name })}
                            title={t("measures.renameFor", { name })}
                            confirm={t("common.save")}
                          >
                            <TextField name="label_en" label={t("measures.nameEn")} defaultValue={m.label_en} maxLength={120} />
                            <TextField name="label_ms" label={t("measures.nameMs")} defaultValue={m.label_ms} maxLength={120} />
                          </DialogButton>
                          <DialogButton
                            action={switchMeasure}
                            fields={{ id: m.id, on: m.is_active ? "no" : "yes" }}
                            trigger={t(m.is_active ? "measures.switchOff" : "measures.switchOn")}
                            label={t(m.is_active ? "measures.switchOffFor" : "measures.switchOnFor", { name })}
                            title={t(m.is_active ? "measures.switchOffFor" : "measures.switchOnFor", { name })}
                            body={m.is_active && <p>{t("measures.switchOffBody")}</p>}
                            confirm={t(m.is_active ? "measures.switchOff" : "measures.switchOn")}
                          />
                        </div>
                      );
                    },
                  },
                ]
              : []),
          ]}
        />
      </Section>
    </>
  );
}
