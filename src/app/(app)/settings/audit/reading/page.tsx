import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { DataTable, EmptyState, Notice, PageHeader, Section, TabLinks } from "@/components/ui";
import { loadReadings, participantCode, READING_PAGE } from "@/data/reading";
import { loadStaff } from "@/data/staff";
import { isIsoDate } from "@/domain/dates";
import { getI18n } from "@/server/i18n";
import { asId, href, readParams } from "@/server/programme";
import { requireAdmin } from "@/server/session";

const PATH = "/settings/audit/reading";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("audit.reading") });

export default async function ReadingPage({ searchParams }: PageProps<"/settings/audit/reading">) {
  const { db, orgId, active } = await requireAdmin();
  const params = await readParams(searchParams);
  const participant = params.participant ? asId(params.participant) : undefined;
  const [{ t, n, date }, staff, code] = await Promise.all([getI18n(), loadStaff(db, orgId), participant ? participantCode(db, orgId, participant) : null]);
  const filter = {
    reader: staff.find((s) => s.userId === params.person)?.userId,
    participant: code ? participant : undefined,
    from: params.from && isIsoDate(params.from) ? params.from : undefined,
    to: params.to && isIsoDate(params.to) ? params.to : undefined,
  };
  const { readings, total, page } = await loadReadings(db, orgId, filter, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const names = new Map(staff.map((s) => [s.userId, s.name]));
  const chosen = { person: filter.reader, from: filter.from, to: filter.to };
  return (
    <>
      <PageHeader title={t("settings.section.audit")} lead={t("audit.readingLead")} back={{ href: "/settings", label: t("settings.title") }} />
      <TabLinks
        label={t("settings.section.audit")}
        tabs={[
          { href: "/settings/audit", label: t("audit.changes"), active: false },
          { href: PATH, label: t("audit.reading"), active: true },
        ]}
      />
      {!active.recordReading && (
        <div className="mb-6">
          <Notice>
            {t("audit.readingOff")}{" "}
            <AppLink href="/settings/organisation" className="link">
              {t("audit.readingSwitch")}
            </AppLink>
          </Notice>
        </div>
      )}
      <FilterBar
        label={t("filters.label")}
        fields={[
          { name: "person", label: t("audit.person"), value: filter.reader ?? "", options: [{ value: "", label: t("audit.anyone") }, ...staff.filter((s) => s.role !== "viewer").map((s) => ({ value: s.userId, label: s.name }))] },
          { name: "from", label: t("audit.from"), value: filter.from ?? "" },
          { name: "to", label: t("audit.to"), value: filter.to ?? "" },
        ]}
      />
      {code && (
        <p className="mb-4">
          {t("audit.onlyParticipant", { code })}{" "}
          <AppLink href={href(PATH, chosen)} className="link">
            {t("audit.allParticipants")}
          </AppLink>
        </p>
      )}
      <Section title={n("audit.readings", total)} flush>
        {readings.length === 0 ? (
          <EmptyState title={t("audit.readingNone")} />
        ) : (
          <DataTable
            caption={t("audit.reading")}
            rows={readings}
            rowKey={(r) => `${r.day}-${r.readerId}-${r.participantId}`}
            columns={[
              { label: t("audit.day"), cell: (r) => date(r.day), nowrap: true },
              { label: t("audit.who"), isHeading: true, cell: (r) => names.get(r.readerId) ?? "" },
              {
                label: t("audit.participant"),
                cell: (r) => (
                  <AppLink href={`/participants/${r.participantId}`} className="link">
                    {r.code}
                  </AppLink>
                ),
              },
            ]}
          />
        )}
        <Pager path={PATH} params={{ ...chosen, participant: filter.participant }} page={page} pages={Math.max(1, Math.ceil(total / READING_PAGE))} />
      </Section>
    </>
  );
}
