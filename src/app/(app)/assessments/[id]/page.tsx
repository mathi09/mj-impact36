import { Pencil } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, ButtonLink, DataTable, Facts, Notice, PageHeader, Section } from "@/components/ui";
import { loadEnrolment, loadResponse } from "@/data/measurement";
import { getI18n } from "@/server/i18n";
import { asId, href } from "@/server/programme";
import { noteReading } from "@/server/reading";
import { requireStaff } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("assessments.answer") });

export default async function AssessmentPage({ params }: PageProps<"/assessments/[id]">) {
  const session = await requireStaff();
  const response = (await loadResponse(session.db, session.orgId, asId((await params).id))) ?? notFound();
  const enrolment = (await loadEnrolment(session.db, session.orgId, response.enrolment_id)) ?? notFound();
  await noteReading(session, enrolment.participantId);
  const { t, date, dateTime, number, pick } = await getI18n();
  const { version, wave } = response;
  const plain = (value: number) => number(value, 3, { trim: true });
  const unit = pick(version, "unit");
  const shown = response.revisions.find((r) => r.id === response.id)!;
  const score = (r: Pick<typeof shown, "state" | "total_score">) =>
    r.state === "recorded" && r.total_score !== null ? `${plain(r.total_score)} / ${plain(version.score_max)} ${unit}` : t(`options.state.${r.state}`);
  const answers = new Map(shown.assessment_items.map((a) => [a.item_id, a]));
  const current = response.revisions.find((r) => r.status === "finalised");
  return (
    <>
      <PageHeader
        title={`${enrolment.name}: ${pick(wave, "label")}`}
        back={{ href: `/participants/${enrolment.participantId}`, label: t("participants.participant") }}
        lead={`${enrolment.code}. ${enrolment.programme.name}, ${enrolment.cohort.code}.`}
        actions={
          enrolment.open && (
            <ButtonLink href={href("/assessments/record", { enrolment: enrolment.id, wave: wave.code, version: version.id })} icon={Pencil}>
              {t("assessments.correct")}
            </ButtonLink>
          )
        }
      />
      <div className="space-y-6">
        {shown.status === "superseded" && current && <Notice tone="warn">{`${t("assessments.superseded")}. ${t("assessments.current", { score: score(current), date: date(current.assessed_on) })}`}</Notice>}
        {enrolment.permission !== "granted" && <Notice tone="warn">{t("assessments.noPermission")}</Notice>}
        <Section>
          <Facts
            columns={3}
            items={[
              { label: t("assessments.score"), value: score(shown) },
              { label: t("assessments.assessedOn"), value: date(shown.assessed_on) },
              { label: t("assessments.version"), value: t("assessments.versionName", { name: pick(version.instrument, "name"), version: version.version }) },
            ]}
          />
        </Section>
        {shown.state === "recorded" && version.instrument_items.length > 0 && (
          <Section title={t("assessments.questions")} flush>
            <DataTable
              caption={t("assessments.questions")}
              rows={version.instrument_items}
              rowKey={(i) => i.id}
              columns={[
                { label: t("assessments.question"), isHeading: true, cell: (i) => `${i.position}. ${pick(i, "text")}` },
                {
                  label: t("assessments.given"),
                  numeric: true,
                  cell: (i) => {
                    const a = answers.get(i.id);
                    return a?.value != null ? `${plain(a.value)} / ${plain(i.value_max)}` : a?.state === "declined" ? t("options.state.declined") : t("assessments.noAnswer");
                  },
                },
              ]}
            />
          </Section>
        )}
        <Section title={t("assessments.history")}>
          <ol className="divide-y divide-line">
            {response.revisions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {t("assessments.revision", { n: r.revision })}: {score(r)}
                  </p>
                  <p className="text-sm text-muted">{t("assessments.recordedBy", { name: r.recorder.full_name, date: dateTime(r.recorded_at) })}</p>
                  {r.correction_reason && (
                    <p>
                      {t("assessments.correctionReason")}: {r.correction_reason}
                    </p>
                  )}
                </div>
                <Badge tone={r.status === "finalised" ? "good" : "neutral"}>
                  {t(r.status === "finalised" ? "assessments.currentBadge" : r.status === "draft" ? "assessments.draft" : "assessments.superseded")}
                </Badge>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </>
  );
}
