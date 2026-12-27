import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app-link";
import { ActionButton, DialogButton } from "@/components/form";
import { Pager, pageOf } from "@/components/pager";
import { Badge, ButtonLink, DataTable, Notice, PageHeader, Section, type Tone } from "@/components/ui";
import { loadImport, type ImportRecord } from "@/data/imports";
import { AGE_BANDS } from "@/domain/options";
import { displayPhone } from "@/domain/person";
import { commitImport, decideRow, discardImport } from "@/server/actions/import";
import { getI18n } from "@/server/i18n";
import { asId, href, readParams } from "@/server/programme";
import { requireManager } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("import.title") });

type Row = ImportRecord["rows"][number];
const OUTCOME: Record<NonNullable<Row["outcome"]>, Tone> = { created: "good", linked: "good", skipped: "neutral", error: "danger" };

function Count({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`card p-4 ${warn ? "border-warn-line bg-warn-wash" : ""}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}

export default async function ImportPreviewPage({ params, searchParams }: PageProps<"/participants/import/[id]">) {
  const session = await requireManager();
  const id = asId((await params).id);
  const [batch, { t, n, number }, query] = await Promise.all([loadImport(session.db, session.orgId, id), getI18n(), readParams(searchParams)]);
  if (!batch) notFound();
  const { rows } = batch;
  const cohort = `${batch.cohort.code} ${batch.cohort.name}`;
  const header = (actions?: ReactNode) => (
    <PageHeader
      title={t(batch.status === "preview" ? "import.previewTitle" : batch.status === "committed" ? "import.committedTitle" : "import.discardedTitle")}
      lead={t("import.previewLead", { file: batch.file_name, cohort })}
      back={{ href: href("/participants/import", { programme: batch.programme_id }), label: t("import.title") }}
      actions={actions}
    />
  );

  const problems = (r: Row) => (
    <ul>
      {r.errors.map((e) => (
        <li key={e}>{t(`import.error.${e}`, { options: AGE_BANDS.join(", ") })}</li>
      ))}
    </ul>
  );

  if (batch.status !== "preview") {
    const { rows: shown, page, pages } = pageOf(rows, query.page);
    return (
      <>
        {header(
          <>
            <ButtonLink href={href("/participants", { programme: batch.programme_id, cohort: batch.cohort_id })} tone="primary">
              {t("import.seeParticipants")}
            </ButtonLink>
            <ButtonLink href={href("/participants/import", { programme: batch.programme_id })}>{t("import.another")}</ButtonLink>
          </>,
        )}
        {batch.status === "committed" && (
          <>
            <Notice tone="good" title={t("import.resultLine", { created: batch.created_count, linked: batch.linked_count, skipped: batch.skipped_count, errors: batch.error_count })}>
              {t("import.committedBody")}
            </Notice>
            <div className="mt-6">
              <Section flush>
                <DataTable
                  caption={t("import.result")}
                  rows={shown}
                  rowKey={(r) => r.id}
                  columns={[
                    { label: t("import.row"), isHeading: true, cell: (r) => <span className="font-semibold">{`${t("import.row")} ${r.number}`}</span> },
                    { label: t("import.result"), cell: (r) => (
                      <>
                        {r.outcome && <Badge tone={OUTCOME[r.outcome]}>{t(`import.outcome.${r.outcome}`)}</Badge>}
                        {problems(r)}
                      </>
                    ) },
                    {
                      label: t("participants.participant"),
                      cell: (r) =>
                        r.result && (
                          <AppLink href={`/participants/${r.result.participantId}`} className="link">
                            {r.result.code || t("participants.openRecord")}
                          </AppLink>
                        ),
                    },
                  ]}
                />
                <Pager path={`/participants/import/${id}`} params={{}} page={page} pages={pages} />
              </Section>
            </div>
          </>
        )}
      </>
    );
  }

  const bad = rows.filter((r) => r.errors.length > 0);
  const valid = rows.filter((r) => r.errors.length === 0);
  const undecided = valid.filter((r) => r.decision === null);
  const count = (d: Row["decision"]) => valid.filter((r) => r.decision === d).length;
  const useful = count("create") + count("link");
  const settled = pageOf(
    valid.filter((r) => r.decision !== null),
    query.page,
  );
  const details = (r: Row) => [r.person?.phone && displayPhone(r.person.phone), r.person?.registration_ref, r.person?.district].filter(Boolean).join(", ");
  const choose = (r: Row, decision: "create" | "link" | "skip", tone: "primary" | "secondary" = "secondary") => (
    <ActionButton action={decideRow} fields={{ id: r.id, decision }} tone={tone} label={`${t(`import.${decision}`)}: ${r.person?.full_name ?? r.number}`}>
      {t(`import.${decision}`)}
    </ActionButton>
  );
  const reason = (r: Row) => (r.duplicate ? t(`import.duplicate.${r.duplicate}`, { code: r.match?.code ?? "", row: r.earlier ?? "" }) : null);
  const changeable = (r: Row) => r.duplicate === null || ["same_person", "same_phone", "same_name", "similar_in_file"].includes(r.duplicate);
  const byNumber = new Map(rows.map((r) => [r.number, r]));
  const inFile = (r: Row) => (
    <div key={r.id}>
      <dt className="text-sm text-muted">{`${t("import.inFile")}, ${t("import.row").toLowerCase()} ${r.number}`}</dt>
      <dd>
        <span className="font-semibold">{r.person?.full_name}</span>
        <span className="block text-sm text-muted">{details(r)}</span>
      </dd>
    </div>
  );
  const changed = Number(query.changed);

  return (
    <>
      {header()}
      <div className="space-y-6">
        {changed > 0 && <Notice tone="warn">{n("import.changed", changed)}</Notice>}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Count label={t("import.willCreate")} value={number(count("create"))} />
          <Count label={t("import.willLink")} value={number(count("link"))} />
          <Count label={t("import.willSkip")} value={number(count("skip"))} />
          <Count label={t("import.undecided")} value={number(undecided.length)} warn={undecided.length > 0} />
          <Count label={t("import.withErrors")} value={number(bad.length)} warn={bad.length > 0} />
        </dl>

        {undecided.length > 0 && (
          <Section title={t("import.undecided")} lead={t("import.whoElse")}>
            <ul className="divide-y divide-line">
              {undecided.slice(0, 50).map((r) => (
                <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                  <p className="font-semibold text-warn">{reason(r)}</p>
                  <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                    {inFile(r)}
                    {r.earlier !== null && byNumber.has(r.earlier) && inFile(byNumber.get(r.earlier)!)}
                    {r.match && (
                      <div>
                        <dt className="text-sm text-muted">{t("import.onRecord")}</dt>
                        <dd>
                          <span className="font-semibold">{r.match.full_name}</span>
                          <span className="block text-sm text-muted">{[r.match.code, r.match.district].filter(Boolean).join(", ")}</span>
                        </dd>
                      </div>
                    )}
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.duplicate === "same_phone" && !r.match?.is_enrolled && choose(r, "link", "primary")}
                    {choose(r, "create")}
                    {choose(r, "skip")}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {bad.length > 0 && (
          <Section title={t("import.withErrors")} lead={t("import.confirmHint")} flush>
            <DataTable
              caption={t("import.withErrors")}
              rows={bad.slice(0, 200)}
              rowKey={(r) => r.id}
              columns={[
                { label: t("import.row"), nowrap: true, isHeading: true, cell: (r) => <span className="font-semibold">{`${t("import.row")} ${r.number}`}</span> },
                { label: t("participants.fullName"), cell: (r) => r.person?.full_name },
                {
                  label: t("import.problems"),
                  cell: problems,
                },
              ]}
            />
          </Section>
        )}

        {settled.rows.length > 0 && (
          <Section title={t("import.result")} lead={n("import.count", valid.length - undecided.length)} flush>
            <DataTable
              caption={t("import.result")}
              rows={settled.rows}
              rowKey={(r) => r.id}
              columns={[
                { label: t("import.row"), nowrap: true, isHeading: true, cell: (r) => <span className="font-semibold">{`${t("import.row")} ${r.number}`}</span> },
                {
                  label: t("participants.fullName"),
                  cell: (r) => (
                    <>
                      {r.person?.full_name}
                      <span className="block text-sm text-muted">{details(r)}</span>
                    </>
                  ),
                },
                {
                  label: t("import.result"),
                  cell: (r) => (
                    <>
                      <Badge tone={r.decision === "skip" ? "neutral" : "good"}>{t(r.decision === "skip" ? "import.readySkip" : r.decision === "link" ? "import.readyLink" : "import.ready")}</Badge>
                      {r.duplicate && <span className="mt-1 block text-sm text-muted">{reason(r)}</span>}
                    </>
                  ),
                },
                { label: t("import.decide"), cell: (r) => changeable(r) && (r.decision === "skip" ? choose(r, r.duplicate === "same_person" ? "link" : "create") : choose(r, "skip")) },
              ]}
            />
            <Pager path={`/participants/import/${id}`} params={{}} page={settled.page} pages={settled.pages} />
          </Section>
        )}

        {undecided.length > 0 ? <Notice tone="warn">{t("errors.db.import_needs_decisions")}</Notice> : useful === 0 && <Notice>{t("import.nothingToImport")}</Notice>}
        <div className="flex flex-wrap gap-3">
          {undecided.length === 0 && useful > 0 && (
            <ActionButton action={commitImport} fields={{ id }} tone="primary" small={false}>
              {t("import.confirm")}
            </ActionButton>
          )}
          <DialogButton small={false} action={discardImport} fields={{ id }} trigger={t("import.discard")} title={t("import.discardTitle")} body={<p>{t("import.discardBody")}</p>} confirm={t("import.discard")} />
        </div>
      </div>
    </>
  );
}
