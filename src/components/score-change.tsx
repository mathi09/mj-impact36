import type { ParticipantRecord } from "@/data/participants";
import { individualChange } from "@/domain/metrics";
import { getI18n } from "@/server/i18n";
import { Change } from "./change";
import { DataTable, Section } from "./ui";

/**
 * One person's later scores beside the first one. Each change is given in
 * points, in percentage points of the scale and relative to the first score,
 * because "30% better" and "75% better" can describe the same step.
 */
export async function ScoreChange({ person }: { person: ParticipantRecord }) {
  const { t, number, pick, date } = await getI18n();
  const final = person.assessments.filter((a) => a.status === "finalised" && a.state === "recorded" && a.total_score !== null);
  const comparisons = final
    .filter((a) => a.wave.kind === "baseline")
    .map((first) => ({
      first,
      later: final
        .filter((a) => a.wave.kind !== "baseline" && a.enrolment_id === first.enrolment_id && a.version.id === first.version.id)
        .sort((a, b) => a.wave.position - b.wave.position),
    }))
    .filter((c) => c.later.length > 0);
  if (comparisons.length === 0) return null;

  const plain = (value: number) => number(value, 2, { trim: true });
  const signed = (value: number) => number(value, 2, { sign: true, trim: true });
  return (
    <Section id="change" title={t("participants.scoreChange")} lead={t("participants.changeLead")} flush>
      {comparisons.map(({ first, later }) => {
        const { version } = first;
        const programme = person.enrolments.find((e) => e.id === first.enrolment_id)!.cohort.programme.name;
        const scale = { min: version.score_min, max: version.score_max, direction: version.direction };
        return (
          <div key={first.id} className="py-2">
            <p className="px-4 text-sm sm:px-5">
              {comparisons.length > 1 && <span className="block font-semibold">{programme}</span>}
              {t("participants.changeFrom", {
                instrument: pick(version.instrument, "name"),
                wave: pick(first.wave, "label"),
                score: `${plain(first.total_score!)} / ${plain(version.score_max)} ${pick(version, "unit")}`,
                date: date(first.assessed_on),
              })}
            </p>
            <DataTable
              caption={`${t("participants.scoreChange")}: ${programme}`}
              rows={later.map((a) => ({ ...a, moved: individualChange(first.total_score!, a.total_score!, scale) }))}
              rowKey={(a) => a.id}
              columns={[
                { label: t("assessments.point"), isHeading: true, cell: (a) => <span className="font-semibold">{pick(a.wave, "label")}</span> },
                { label: t("assessments.score"), numeric: true, cell: (a) => plain(a.total_score!) },
                { label: t("participants.changeIn", { unit: pick(version, "unit") }), numeric: true, cell: (a) => <Change gain={a.moved.gain} kind={a.moved.change} /> },
                { label: t("participants.changeOfScale"), numeric: true, cell: (a) => (a.moved.scalePoints === null ? "–" : signed(a.moved.scalePoints)) },
                {
                  label: t("participants.changeRelative"),
                  numeric: true,
                  cell: (a) => (a.moved.relativeGain === null ? <span className="text-muted">{t("participants.relativeUnavailable")}</span> : `${signed(a.moved.relativeGain)}%`),
                },
              ]}
            />
          </div>
        );
      })}
    </Section>
  );
}
