import { ClipboardCheck, ListChecks, Upload } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { WaveChart } from "@/components/charts/wave-chart";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { Pager, pageOf } from "@/components/pager";
import { Badge, ButtonLink, DataTable, EmptyState, PageHeader, Section } from "@/components/ui";
import { listResponses } from "@/data/measurement";
import { loadNames } from "@/data/participants";
import { buildFigures } from "@/domain/metrics";
import { cohortField, comparisonFields, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { answerGrid, type GridCell } from "@/server/measurement";
import { href, programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("assessments.title") });

export default async function AssessmentsPage({ searchParams }: PageProps<"/assessments">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n, number, date, pick, rate } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const manager = session.role !== "coach";
  if (!selected) {
    return (
      <>
        <PageHeader title={t("assessments.title")} />
        <NoProgramme />
      </>
    );
  }
  const data = await programmeData(selected.id);
  const view = readView(data, params);
  const { version } = view;
  const open = !data.programme.archived_at;
  const header = (
    <PageHeader
      title={t("assessments.title")}
      lead={t("assessments.lead")}
      actions={
        <>
          {open && version && (
            <ButtonLink href={href("/assessments/record", { programme: selected.id, cohort: view.params.cohort })} tone="primary" icon={ClipboardCheck}>
              {t("assessments.record")}
            </ButtonLink>
          )}
          {manager && open && (
            <ButtonLink href={href("/assessments/import", { programme: selected.id })} icon={Upload}>
              {t("answerImport.link")}
            </ButtonLink>
          )}
          {manager && (
            <ButtonLink href="/assessments/templates" icon={ListChecks}>
              {t("assessments.templates")}
            </ButtonLink>
          )}
        </>
      }
    />
  );
  const filters = (
    <FilterBar
      label={t("filters.label")}
      fields={[programmeField(i18n, options, selected.id), cohortField(i18n, data, view.params.cohort), ...comparisonFields(i18n, data, view).filter((f) => f.name === "version")]}
    />
  );
  if (!version) {
    return (
      <>
        {header}
        {filters}
        <div className="card">
          <EmptyState title={t("assessments.noTemplate")} body={t("assessments.noTemplateBody")} action={manager && <ButtonLink href={`/programmes/${selected.id}`}>{selected.name}</ButtonLink>} />
        </div>
      </>
    );
  }

  const [names, responses] = await Promise.all([loadNames(session.db, session.orgId, selected.id), listResponses(session.db, session.orgId, selected.id, version.id)]);
  const figures = buildFigures(data.facts, view.filters);
  const { waves, cells } = answerGrid(data, version.id);
  const byWave = new Map(data.waves.map((w) => [w.id, w]));
  const found = new Map(responses.map((r) => [`${r.enrolment_id}|${r.wave_id}|${r.status}`, r.id]));
  const cohorts = new Map(data.cohorts.map((c) => [c.id, c]));
  const permission = new Map(data.facts.enrolments.map((e) => [e.enrolmentId, e.permission]));
  const { rows, page, pages } = pageOf(
    figures.people
      .map((p) => ({ ...p, ...data.people.get(p.enrolmentId)!, name: names.get(p.enrolmentId) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.participantCode.localeCompare(b.participantCode)),
    params.page,
  );
  const plain = (value: number) => number(value, 2, { trim: true });

  const cell = (person: (typeof rows)[number], c: GridCell) => {
    const key = `${person.enrolmentId}|${c.wave.id}`;
    const label = `${person.name || person.participantCode}, ${pick(c.wave, "label")}`;
    const final = found.get(`${key}|finalised`);
    if (final) {
      return (
        <AppLink href={`/assessments/${final}`} className="link inline-flex min-h-9 items-center" aria-label={`${label}: ${c.score === null ? t(`options.state.${c.status === "declined" ? "declined" : "missing"}`) : plain(c.score)}`}>
          {c.score === null ? t(`options.state.${c.status === "declined" ? "declined" : "missing"}`) : plain(c.score)}
        </AppLink>
      );
    }
    const text = found.has(`${key}|draft`) ? t("assessments.draft") : c.status === "missing" ? t("assessments.missing") : t("assessments.dueOn", { date: date(c.dueOn) });
    const tone = c.status === "missing" ? "font-semibold text-warn" : "text-muted";
    // On a phone, points that lie ahead would bury the answers.
    const later = c.status === "not_yet_due" && !found.has(`${key}|draft`) ? "" : undefined;
    return open ? (
      <AppLink
        href={href("/assessments/record", { enrolment: person.enrolmentId, wave: c.wave.code, version: view.params.version })}
        className={`inline-flex min-h-9 items-center text-sm underline ${tone}`}
        data-later={later}
        aria-label={`${label}: ${text}`}
      >
        {text}
      </AppLink>
    ) : (
      <span className={`text-sm ${tone}`} data-later={later}>
        {text}
      </span>
    );
  };

  const { coverage, fixedCohort } = figures.waves;
  return (
    <>
      {header}
      {filters}
      <div className="space-y-6">
        <Section title={t("assessments.coverageTitle")} lead={t("assessments.coverageLead")} flush>
          <DataTable
            caption={t("assessments.coverageTitle")}
            rows={coverage}
            rowKey={(w) => w.waveId}
            columns={[
              { label: t("assessments.point"), isHeading: true, cell: (w) => <span className="font-semibold">{pick(byWave.get(w.waveId)!, "label")}</span> },
              { label: t("assessments.recorded"), numeric: true, cell: (w) => rate(w.coverage) },
              {
                label: t("assessments.missing"),
                numeric: true,
                cell: (w) =>
                  w.missing > 0 ? (
                    <AppLink href={href("/participants", { ...view.params, show: "wave_missing", due: w.code })} className="link">
                      {number(w.missing)}
                    </AppLink>
                  ) : (
                    "0"
                  ),
              },
              { label: t("assessments.declined"), numeric: true, cell: (w) => number(w.declined) },
              { label: t("assessments.notYetDue"), numeric: true, cell: (w) => number(w.notYetDue) },
              { label: t("assessments.changingMean"), numeric: true, cell: (w) => (w.changingSampleMean === null ? "–" : `${number(w.changingSampleMean, 2)} (n = ${number(w.recorded)})`) },
            ]}
          />
          <p className="px-4 pt-2 pb-3 text-sm text-muted sm:px-5">{t("assessments.changingNote")}</p>
        </Section>

        <Section title={fixedCohort ? n("assessments.fixedTitle", fixedCohort.n) : t("assessments.changingMean")} lead={fixedCohort ? t("assessments.fixedLead") : t("assessments.fixedNone")}>
          {fixedCohort && (
            <WaveChart
              label={t("assessments.meanScore")}
              min={version.score_min}
              max={version.score_max}
              points={fixedCohort.waves.map((w) => ({ label: pick(byWave.get(w.waveId)!, "label"), mean: w.mean }))}
            />
          )}
        </Section>

        <Section title={t("assessments.gridTitle")} lead={t("assessments.versionName", { name: pick(version.instrument, "name"), version: version.version })} flush>
          {rows.length === 0 ? (
            <EmptyState title={t("assessments.none")} />
          ) : (
            <DataTable
              caption={t("assessments.gridTitle")}
              rows={rows}
              rowKey={(p) => p.enrolmentId}
              columns={[
                {
                  label: t("participants.participant"),
                  isHeading: true,
                  cell: (p) => (
                    <>
                      <AppLink href={`/participants/${p.participantId}`} className="link">
                        {p.name || p.participantCode}
                      </AppLink>
                      <span className="block text-sm text-muted">
                        {p.participantCode}, {cohorts.get(p.cohortId)?.code}
                      </span>
                      {permission.get(p.enrolmentId) !== "granted" && <Badge tone="warn">{t("options.match.excluded")}</Badge>}
                    </>
                  ),
                },
                ...waves.map((wave, index) => ({ label: pick(wave, "label"), cell: (p: (typeof rows)[number]) => cell(p, cells(p)[index]!) })),
              ]}
            />
          )}
          <Pager path="/assessments" params={view.params} page={page} pages={pages} />
        </Section>
      </div>
    </>
  );
}
