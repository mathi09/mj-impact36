import type { Metadata } from "next";
import { EnrolForm } from "@/components/enrol-form";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { ButtonLink, EmptyState, Notice, PageHeader } from "@/components/ui";
import { loadDistricts, loadNotices } from "@/data/participants";
import { loadOpenCohorts } from "@/data/programmes";
import { malaysianDate } from "@/domain/dates";
import { enrolParticipant } from "@/server/actions/participants";
import { programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, readParams, selectProgramme } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("participants.enrolTitle") });

export default async function EnrolPage({ searchParams }: PageProps<"/participants/new">) {
  const session = await requireManager();
  const i18n = await getI18n();
  const { t, pick } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const header = <PageHeader title={t("participants.enrolTitle")} back={{ href: href("/participants", { programme: selected?.id }), label: t("participants.title") }} />;
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }
  const [cohorts, districts, notices] = await Promise.all([
    loadOpenCohorts(session.db, session.orgId, selected.id),
    loadDistricts(session.db, session.orgId),
    loadNotices(session.db, session.orgId),
  ]);
  return (
    <>
      {header}
      <FilterBar label={t("filters.label")} fields={[programmeField(i18n, options, selected.id)]} />
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : cohorts.length === 0 ? (
        <div className="card">
          <EmptyState title={t("programmes.noCohorts")} action={<ButtonLink href={`/programmes/${selected.id}`}>{selected.name}</ButtonLink>} />
        </div>
      ) : (
        <EnrolForm
          key={selected.id}
          action={enrolParticipant}
          programmeId={selected.id}
          cohorts={cohorts.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))}
          cohortId={cohorts.some((c) => c.id === params.cohort) ? params.cohort : undefined}
          districts={districts}
          notices={notices.map((x) => ({ purpose: x.purpose, text: pick(x, "body") }))}
          today={malaysianDate()}
        />
      )}
    </>
  );
}
