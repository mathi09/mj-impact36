import { Upload, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { AppLink } from "@/components/app-link";
import { Change } from "@/components/change";
import { FilterBar } from "@/components/filter-bar";
import { NoProgramme } from "@/components/no-programme";
import { Pager, pageOf } from "@/components/pager";
import { SearchForm } from "@/components/search-form";
import { Badge, ButtonLink, DataTable, EmptyState, PageHeader } from "@/components/ui";
import { loadNames, loadNextActions } from "@/data/participants";
import { buildFigures, SELECTIONS, scopeToCohort, selectPeople, type Selection } from "@/domain/metrics";
import { unseal } from "@/lib/sealed";
import { searchParticipants } from "@/server/actions/participants";
import { env } from "@/server/env";
import { cohortField, comparisonFields, periodFields, programmeField } from "@/server/filters";
import { getI18n } from "@/server/i18n";
import { href, programmeData, readParams, readView, selectProgramme } from "@/server/programme";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("participants.title") });

export default async function ParticipantsPage({ searchParams }: PageProps<"/participants">) {
  const session = await requireStaff();
  const i18n = await getI18n();
  const { t, n, number, date, pick } = i18n;
  const params = await readParams(searchParams);
  const { options, selected } = await selectProgramme(params);
  const manager = session.role !== "coach";
  if (!selected) {
    return (
      <>
        <PageHeader title={t("participants.title")} />
        <NoProgramme />
      </>
    );
  }

  const [data, names, actions] = await Promise.all([
    programmeData(selected.id),
    loadNames(session.db, session.orgId, selected.id),
    loadNextActions(session.db, session.orgId, selected.id),
  ]);
  const view = readView(data, params);
  const { people } = buildFigures(data.facts, view.filters);
  const show = SELECTIONS.find((s) => s === params.show) as Selection | undefined;
  const target = data.targets.find((x) => x.id === params.target);
  const wave = data.waves.find((w) => w.code === params.due);
  const chosen = show && selectPeople(scopeToCohort(data.facts, view.filters.cohortId), people, view.filters, show, { targetId: target?.id, waveId: wave?.id });

  const words = (params.q && unseal(params.q, env().SUPABASE_SECRET_KEY)) || "";
  const query = words.toLowerCase();
  const cohorts = new Map(data.cohorts.map((c) => [c.id, c]));
  const status = new Map(data.facts.enrolments.map((e) => [e.enrolmentId, e]));
  const rows = people
    .filter((p) => !chosen || chosen.has(p.enrolmentId))
    .map((p) => ({ ...p, ...data.people.get(p.enrolmentId)!, name: names.get(p.enrolmentId) ?? "", enrolment: status.get(p.enrolmentId)!, next: actions.get(p.enrolmentId) }))
    .filter((p) => !query || p.name.toLowerCase().includes(query) || p.participantCode.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name) || a.participantCode.localeCompare(b.participantCode));
  const { rows: shown, page, pages } = pageOf(rows, params.page);
  const today = data.facts.today;
  const kept = { ...view.params, show, target: target?.id, due: wave?.code };
  const open = !data.programme.archived_at;

  return (
    <>
      <PageHeader
        title={t("participants.title")}
        lead={t("participants.lead")}
        actions={
          manager &&
          open && (
            <>
              <ButtonLink href={href("/participants/new", { programme: selected.id, cohort: view.params.cohort })} tone="primary" icon={UserPlus}>
                {t("participants.enrol")}
              </ButtonLink>
              <ButtonLink href={href("/participants/import", { programme: selected.id, cohort: view.params.cohort })} icon={Upload}>
                {t("participants.import")}
              </ButtonLink>
            </>
          )
        }
      />
      <FilterBar
        label={t("filters.label")}
        fields={[programmeField(i18n, options, selected.id), cohortField(i18n, data, view.params.cohort), ...comparisonFields(i18n, data, view), ...periodFields(i18n, view)]}
      />
      <SearchForm action={searchParticipants.bind(null, kept)} label={t("participants.searchLabel")} value={words} />
      {show && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-brand/40 bg-brand-wash px-4 py-2.5">
          <p className="font-semibold text-brand-dark">
            {t("participants.showing", {
              filter: t(`participants.show.${show}`, { target: target ? pick(target, "label") : "", wave: wave ? pick(wave, "label") : "" }),
            })}
          </p>
          <AppLink href={href("/participants", { ...view.params, q: params.q })} className="link">
            {t("participants.showAll")}
          </AppLink>
        </div>
      )}
      <section className="card" aria-label={t("participants.title")}>
        <p role="status" className="px-4 pt-4 font-semibold sm:px-5">
          {n("participants.count", rows.length)}
        </p>
        {rows.length === 0 ? (
          people.length === 0 ? (
            <EmptyState title={t("participants.noneYet")} body={manager && t("participants.noneYetBody")} />
          ) : (
            <EmptyState title={t("participants.none")} body={t("participants.noneBody")} />
          )
        ) : (
          <DataTable
            caption={t("participants.title")}
            rows={shown}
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
                    <span className="block text-sm text-muted">{p.participantCode}</span>
                    {p.enrolment.status === "withdrawn" && <Badge>{t("options.enrolment.withdrawn")}</Badge>}
                  </>
                ),
              },
              { label: t("participants.cohort"), nowrap: true, cell: (p) => cohorts.get(p.cohortId)?.code },
              {
                label: t("participants.permission"),
                cell: (p) => (
                  <Badge tone={p.enrolment.permission === "granted" ? "good" : "warn"}>{t(`options.permission.${p.enrolment.permission}`)}</Badge>
                ),
              },
              { label: pick(view.baseline, "label"), numeric: true, cell: (p) => (p.pre === null ? "–" : number(p.pre, 2, { trim: true })) },
              { label: pick(view.comparison, "label"), numeric: true, cell: (p) => (p.post === null ? "–" : number(p.post, 2, { trim: true })) },
              { label: t("participants.change"), numeric: true, cell: (p) => <Change gain={p.gain} kind={p.change} /> },
              {
                label: t("participants.nextAction"),
                cell: (p) =>
                  p.next ? (
                    <>
                      <AppLink href={`/follow-ups/${p.next.id}`} className="link">
                        {p.next.action}
                      </AppLink>
                      <span className={`block text-sm ${p.next.dueOn < today ? "font-semibold text-warn" : "text-muted"}`}>
                        {t(p.next.dueOn < today ? "followUps.overdueSince" : "participants.dueOn", { date: date(p.next.dueOn) })}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">{t("participants.noAction")}</span>
                  ),
              },
            ]}
          />
        )}
        <Pager path="/participants" params={{ ...kept, q: params.q }} page={page} pages={pages} />
      </section>
    </>
  );
}
