import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AssessmentForm } from "@/components/assessment-form";
import { DueList } from "@/components/due-list";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { Badge, ButtonLink, EmptyState, Notice, PageHeader, TabLinks } from "@/components/ui";
import { listResponses, loadEnrolment, loadResponses } from "@/data/measurement";
import { loadNames } from "@/data/participants";
import { malaysianDate } from "@/domain/dates";
import { compareParticipants, scopeToCohort } from "@/domain/metrics";
import { saveAssessment } from "@/server/actions/measurement";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { answerGrid } from "@/server/measurement";
import { asId, href, programmeData, readParams, readView, selectProgramme, type Params } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("assessments.recordTitle") });

/** Who still needs an answer. Coaches work through this list and come back to it after each person. */
async function StillToDo({ params }: { params: Params }) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, date, pick } = i18n;
  const { options, selected } = await selectProgramme(params);
  const header = <PageHeader title={t("assessments.recordTitle")} back={{ href: href("/assessments", { programme: selected?.id, cohort: params.cohort }), label: t("assessments.title") }} />;
  if (!selected) {
    return (
      <>
        {header}
        <NoProgramme />
      </>
    );
  }
  const data = await programmeData(selected.id);
  const view = readView(data, { ...params, wave: undefined });
  const versionId = view.version?.id ?? null;
  const [names, responses] = await Promise.all([loadNames(session.db, session.orgId, selected.id), versionId ? listResponses(session.db, session.orgId, selected.id, versionId) : []]);
  const facts = scopeToCohort(data.facts, view.filters.cohortId);
  const people = compareParticipants({ ...view.filters, enrolments: facts.enrolments, scores: facts.scores, scale: null, targets: [] }).filter((p) => p.match !== "excluded");
  const { waves, cells } = answerGrid(data, versionId);
  const todo = (code: string) =>
    people.flatMap((p) => {
      const cell = cells(p).find((c) => c.wave.code === code)!;
      return cell.status === "missing" || cell.status === "not_yet_due" ? [{ ...p, cell }] : [];
    });
  // Start with the earliest point that somebody has missed.
  const wave = waves.find((w) => w.code === params.wave) ?? waves.find((w) => todo(w.code).some((p) => p.cell.status === "missing")) ?? waves.find((w) => w.kind === "post") ?? waves[0];
  const drafts = new Set(responses.filter((r) => r.status === "draft").map((r) => `${r.enrolment_id}|${r.wave_id}`));
  const cohorts = new Map(data.cohorts.map((c) => [c.id, c]));
  const items = wave
    ? todo(wave.code)
        .map((p) => ({ ...p, name: names.get(p.enrolmentId) ?? "", code: data.people.get(p.enrolmentId)!.participantCode }))
        .sort((a, b) => a.cell.dueOn.localeCompare(b.cell.dueOn) || a.name.localeCompare(b.name))
        .map((p) => ({
          key: p.enrolmentId,
          name: p.name || p.code,
          detail: `${p.code}, ${cohorts.get(p.cohortId)?.code}`,
          href: href("/assessments/record", { enrolment: p.enrolmentId, wave: wave.code, version: view.params.version, list: view.params.cohort ? "cohort" : "programme" }),
          badge: drafts.has(`${p.enrolmentId}|${wave.id}`) ? (
            <Badge>{t("assessments.draft")}</Badge>
          ) : p.cell.status === "missing" ? (
            <Badge tone="warn">{t("assessments.overdueSince", { date: date(p.cell.dueOn) })}</Badge>
          ) : (
            <Badge>{t("assessments.notDue", { date: date(p.cell.dueOn) })}</Badge>
          ),
        }))
    : [];
  return (
    <>
      {header}
      <FilterBar
        label={t("filters.label")}
        fields={[
          programmeField(i18n, options, selected.id),
          cohortField(i18n, data, view.params.cohort),
          { name: "wave", label: t("assessments.point"), value: wave?.code ?? "", options: waves.map((w) => ({ value: w.code, label: pick(w, "label") })) },
        ]}
      />
      {selected.archived ? (
        <Notice tone="warn">{t("programmes.archivedNotice")}</Notice>
      ) : !versionId || !wave ? (
        <div className="card">
          <EmptyState title={t("assessments.noTemplate")} body={t("assessments.noTemplateBody")} />
        </div>
      ) : (
        <>
          <h2 className="text-lg font-bold">{t("assessments.dueList", { wave: pick(wave, "label") })}</h2>
          <p className="mb-3 text-sm text-muted">{t("assessments.dueListLead")}</p>
          {items.length === 0 ? (
            <div className="card">
              <EmptyState title={t(people.length === 0 ? "assessments.none" : "assessments.dueListEmpty")} />
            </div>
          ) : (
            <DueList items={items} label={t("assessments.dueList", { wave: pick(wave, "label") })} />
          )}
        </>
      )}
    </>
  );
}

async function OnePerson({ id, params }: { id: string; params: Params }) {
  const session = await requireStaff();
  const { t, pick } = await getI18n();
  const enrolment = (await loadEnrolment(session.db, session.orgId, id)) ?? notFound();
  const [{ responses, versions }] = await Promise.all([
    loadResponses(session.db, session.orgId, id, enrolment.programme.instrument_id),
    noteReading(session, enrolment.participantId),
  ]);
  const waves = enrolment.waves.filter((w) => w.is_active);
  const wave = waves.find((w) => w.code === params.wave) ?? waves.find((w) => !responses.some((r) => r.wave_id === w.id && r.status === "finalised")) ?? waves.at(-1);
  const baseline = enrolment.waves.find((w) => w.kind === "baseline");
  const baselineVersion = versions.find((v) => responses.some((r) => r.instrument_version_id === v.id && r.wave_id === baseline?.id && r.status === "finalised" && r.state === "recorded"));
  const current = versions.find((v) => v.instrument.id === enrolment.programme.instrument_id && v.status === "published") ?? versions[0];
  const version = versions.find((v) => v.id === params.version) ?? (wave && wave.kind !== "baseline" ? baselineVersion : undefined) ?? current;
  const list = params.list === "cohort" || params.list === "programme" ? params.list : undefined;
  const back = list
    ? { href: href("/assessments/record", { programme: enrolment.programmeId, cohort: list === "cohort" ? enrolment.cohortId : undefined, wave: wave?.code }), label: t("assessments.recordTitle") }
    : { href: `/participants/${enrolment.participantId}`, label: t("participants.participant") };
  const link = (more: Params) => href("/assessments/record", { enrolment: id, wave: wave?.code, version: params.version, list, ...more });
  const header = (
    <PageHeader
      title={enrolment.name}
      back={back}
      lead={`${enrolment.code}. ${enrolment.programme.name}, ${enrolment.cohort.code}.`}
      badge={version && <Badge>{t("assessments.versionName", { name: pick(version.instrument, "name"), version: version.version })}</Badge>}
    />
  );
  if (!version || !wave) {
    return (
      <>
        {header}
        <div className="card">
          <EmptyState title={t("assessments.noTemplate")} body={t("assessments.noTemplateBody")} />
        </div>
      </>
    );
  }
  const answers = responses.filter((r) => r.wave_id === wave.id && r.instrument_version_id === version.id);
  const existing = answers.find((r) => r.status === "finalised") ?? answers[0] ?? null;
  return (
    <>
      {header}
      <TabLinks label={t("assessments.point")} tabs={waves.map((w) => ({ href: link({ wave: w.code, version: undefined }), label: pick(w, "label"), active: w.id === wave.id }))} />
      <div className="space-y-4">
        {enrolment.permission !== "granted" && <Notice tone="warn">{t("assessments.noPermission")}</Notice>}
        {wave.kind !== "baseline" && baselineVersion && baselineVersion.id !== version.id && (
          <Notice tone="warn">
            {t("assessments.otherVersion", { version: baselineVersion.version })}
            <span className="mt-2 block">
              <ButtonLink small href={link({ version: baselineVersion.id })}>
                {t("assessments.useVersion", { version: baselineVersion.version })}
              </ButtonLink>
            </span>
          </Notice>
        )}
        {enrolment.open ? (
          <AssessmentForm
            key={`${wave.id}-${version.id}-${existing?.id}`}
            action={saveAssessment}
            enrolmentId={id}
            wave={{ id: wave.id, code: wave.code }}
            version={version}
            existing={existing}
            today={malaysianDate()}
            list={list}
            cancelHref={back.href}
          />
        ) : (
          <Notice tone="warn">{t("assessments.closed")}</Notice>
        )}
      </div>
    </>
  );
}

export default async function RecordAssessmentPage({ searchParams }: PageProps<"/assessments/record">) {
  await requireStaff();
  const params = await readParams(searchParams);
  return params.enrolment ? <OnePerson id={asId(params.enrolment)} params={params} /> : <StillToDo params={params} />;
}
