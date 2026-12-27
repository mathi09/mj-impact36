import type { Metadata } from "next";
import { AuditList } from "@/components/audit-list";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { PageHeader, Section, TabLinks } from "@/components/ui";
import { AUDIT_GROUPS, AUDIT_PAGE, isAuditGroup, loadAudit, loadReferences, type AuditGroup } from "@/data/audit";
import { loadStaff } from "@/data/staff";
import { isIsoDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { readParams } from "@/server/programme";
import { requireAdmin } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("settings.section.audit") });

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  const { db, orgId } = await requireAdmin();
  const params = await readParams(searchParams);
  const [i18n, staff] = await Promise.all([getI18n(), loadStaff(db, orgId)]);
  const { t, n } = i18n;
  // Anything unknown in the address is left out, so the filters always show what the list holds.
  const filter = {
    group: isAuditGroup(params.kind) ? params.kind : undefined,
    actor: staff.find((s) => s.userId === params.person)?.userId,
    from: params.from && isIsoDate(params.from) ? params.from : undefined,
    to: params.to && isIsoDate(params.to) ? params.to : undefined,
  };
  const { events, total, page } = await loadAudit(db, orgId, filter, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const references = await loadReferences(db, orgId, events);
  return (
    <>
      <PageHeader title={t("settings.section.audit")} lead={t("audit.lead")} back={{ href: "/settings", label: t("settings.title") }} />
      <TabLinks
        label={t("settings.section.audit")}
        tabs={[
          { href: "/settings/audit", label: t("audit.changes"), active: true },
          { href: "/settings/audit/reading", label: t("audit.reading"), active: false },
        ]}
      />
      <FilterBar
        label={t("filters.label")}
        fields={[
          {
            name: "kind",
            label: t("audit.kind"),
            value: filter.group ?? "",
            options: [{ value: "", label: t("audit.all") }, ...(Object.keys(AUDIT_GROUPS) as AuditGroup[]).map((g) => ({ value: g, label: t(`audit.group.${g}`) }))],
          },
          { name: "person", label: t("audit.person"), value: filter.actor ?? "", options: [{ value: "", label: t("audit.anyone") }, ...staff.map((s) => ({ value: s.userId, label: s.name }))] },
          { name: "from", label: t("audit.from"), value: filter.from ?? "" },
          { name: "to", label: t("audit.to"), value: filter.to ?? "" },
        ]}
      />
      <Section title={n("audit.events", total)} flush>
        <AuditList i18n={i18n} events={events} references={references} people={new Map(staff.map((s) => [s.userId, s.name]))} />
        <Pager path="/settings/audit" params={{ kind: filter.group, person: filter.actor, from: filter.from, to: filter.to }} page={page} pages={Math.max(1, Math.ceil(total / AUDIT_PAGE))} />
      </Section>
    </>
  );
}
