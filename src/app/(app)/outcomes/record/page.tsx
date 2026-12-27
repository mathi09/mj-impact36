import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DueList } from "@/components/due-list";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { OutcomeForm } from "@/components/outcome-form";
import { Badge, EmptyState, Notice, PageHeader, Section, TabLinks } from "@/components/ui";
import { loadEnrolment, loadIndicators, loadOutcomeRecords } from "@/data/measurement";
import { loadNames } from "@/data/participants";
import { malaysianDate, monthStart } from "@/domain/dates";
import { scopeToCohort, waveDueOn } from "@/domain/metrics";
import { measureText } from "@/i18n/values";
import { saveOutcomes } from "@/server/actions/measurement";
import { cohortField, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { recentMonths } from "@/server/measurement";
import { asId, href, programmeData, readParams, readView, selectProgramme, type Params } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("outcomes.recordTitle") });

async function StillToDo({ params }: { params: Params }) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, date, pick } = i18n;
  const { options, selected } = await selectProgramme(params);
  const header = <PageHeader title={t("outcomes.recordTitle")} back={{ href: href("/outcomes", { programme: selected?.id, cohort: params.cohort }), label: t("outcomes.title") }} />;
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
  const names = await loadNames(session.db, session.orgId, selected.id);
  const { today, ...facts } = scopeToCohort(data.facts, view.filters.cohortId);
  const cohorts = new Map(facts.cohorts.map((c) => [c.id, c]));
  const waves = data.waves.filter((w) => w.is_active);
  const answered = new Set(facts.outcomes.map((o) => `${o.enrolmentId}|${o.waveId}`));
  const todo = (wave: (typeof waves)[number]) =>
    facts.enrolments
      .filter((e) => e.permission === "granted" && !answered.has(`${e.enrolmentId}|${wave.id}`))
      .map((e) => ({ ...e, dueOn: waveDueOn({ kind: wave.kind, dayOffset: wave.day_offset }, cohorts.get(e.cohortId)!) }));
  const wave = waves.find((w) => w.code === params.wave) ?? waves.find((w) => todo(w).some((e) => e.dueOn <= today)) ?? waves[0];
  const items = wave
    ? todo(wave)
        .map((e) => ({ ...e, name: names.get(e.enrolmentId) ?? "", code: data.people.get(e.enrolmentId)!.participantCode }))
        .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.name.localeCompare(b.name))
        .map((e) => ({
          key: e.enrolmentId,
          name: e.name || e.code,
          detail: `${e.code}, ${cohorts.get(e.cohortId)!.code}`,
          href: href("/outcomes/record", { enrolment: e.enrolmentId, wave: wave.code, list: view.params.cohort ? "cohort" : "programme" }),
          badge: e.dueOn <= today ? <Badge tone="warn">{t("assessments.overdueSince", { date: date(e.dueOn) })}</Badge> : <Badge>{t("assessments.notDue", { date: date(e.dueOn) })}</Badge>,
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
      ) : (
        wave && (
          <>
            <h2 className="text-lg font-bold">{t("outcomes.dueList", { wave: pick(wave, "label") })}</h2>
            <p className="mb-3 text-sm text-muted">{t("assessments.dueListLead")}</p>
            {items.length === 0 ? (
              <div className="card">
                <EmptyState title={t(facts.enrolments.length === 0 ? "assessments.none" : "outcomes.dueListEmpty")} />
              </div>
            ) : (
              <DueList items={items} label={t("outcomes.dueList", { wave: pick(wave, "label") })} />
            )}
          </>
        )
      )}
    </>
  );
}

async function OnePerson({ id, params }: { id: string; params: Params }) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, date, dateTime, month, pick } = i18n;
  const enrolment = (await loadEnrolment(session.db, session.orgId, id)) ?? notFound();
  const [indicators, records] = await Promise.all([
    loadIndicators(session.db, session.orgId),
    loadOutcomeRecords(session.db, session.orgId, id),
    noteReading(session, enrolment.participantId),
  ]);
  const active = indicators.filter((i) => i.is_active);
  const names = new Map(indicators.map((i) => [i.id, i]));
  const waves = enrolment.waves.filter((w) => w.is_active);
  const current = records.filter((r) => r.is_current);
  const wave = waves.find((w) => w.code === params.wave) ?? waves.find((w) => !current.some((r) => r.wave_id === w.id)) ?? waves.at(-1) ?? notFound();
  const saved = current.filter((r) => r.wave_id === wave.id);
  const earlier = records.filter((r) => r.wave_id === wave.id && !r.is_current);
  const today = malaysianDate();
  // A month that is over: the one before the assessment was due, or last month when that lies ahead.
  const due = waveDueOn({ kind: wave.kind, dayOffset: wave.day_offset }, { startsOn: enrolment.cohort.starts_on, endsOn: enrolment.cohort.ends_on });
  const months = recentMonths(today);
  const before = recentMonths(due < today ? due : today, 2)[1]!;
  const list = params.list === "cohort" || params.list === "programme" ? params.list : undefined;
  const back = list
    ? { href: href("/outcomes/record", { programme: enrolment.programmeId, cohort: list === "cohort" ? enrolment.cohortId : undefined, wave: wave.code }), label: t("outcomes.recordTitle") }
    : { href: `/participants/${enrolment.participantId}`, label: t("participants.participant") };
  return (
    <>
      <PageHeader title={enrolment.name} back={back} lead={`${enrolment.code}. ${enrolment.programme.name}, ${enrolment.cohort.code}.`} />
      <TabLinks
        label={t("assessments.point")}
        tabs={waves.map((w) => ({ href: href("/outcomes/record", { enrolment: id, wave: w.code, list }), label: pick(w, "label"), active: w.id === wave.id }))}
      />
      <div className="space-y-4">
        {enrolment.permission !== "granted" && <Notice tone="warn">{t("assessments.noPermission")}</Notice>}
        <p className="text-muted">{t("outcomes.formLead")}</p>
        {!enrolment.open ? (
          <Notice tone="warn">{t("assessments.closed")}</Notice>
        ) : (
          <OutcomeForm
            key={wave.id}
            action={saveOutcomes}
            enrolmentId={id}
            wave={{ id: wave.id, code: wave.code }}
            indicators={active}
            records={saved}
            months={months}
            month={months.includes(before) ? before : monthStart(today)}
            today={today}
            list={list}
            cancelHref={back.href}
          />
        )}
        {earlier.length > 0 && (
          <Section title={t("outcomes.history")}>
            <ul className="space-y-2">
              {earlier.map((r) => {
                const indicator = names.get(r.indicator_id)!;
                const value =
                  r.state !== "recorded"
                    ? t(`options.state.${r.state}`)
                    : r.codes
                      ? i18n.list(r.codes.map((c) => indicator.options.find((o) => o.code === c)?.[i18n.language] ?? c))
                      : `${measureText(i18n, { valueType: indicator.value_type, unit: r.unit }, r.value ?? 0)}${r.reference_month ? ` (${month(r.reference_month)})` : ""}`;
                return (
                  <li key={r.id}>
                    {t("outcomes.historyLine", { measure: pick(indicator, "label"), value, name: r.recorder.full_name, date: dateTime(r.recorded_at) })}
                    {r.asked_on && ` ${t("outcomes.historyAsked", { date: date(r.asked_on) })}`}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}

export default async function RecordOutcomesPage({ searchParams }: PageProps<"/outcomes/record">) {
  await requireStaff();
  const params = await readParams(searchParams);
  return params.enrolment ? <OnePerson id={asId(params.enrolment)} params={params} /> : <StillToDo params={params} />;
}
