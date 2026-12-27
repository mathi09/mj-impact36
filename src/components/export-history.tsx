import type { ExportRecord } from "@/data/exports";
import type { I18n } from "@/i18n";
import { resolveExport } from "@/server/actions/exports";
import { DialogButton, TextAreaField } from "./form";
import { Badge, DataTable, EmptyState } from "./ui";

/** Who exported what, and what happened after somebody withdrew a permission. */
export function ExportHistory({ i18n, records, canResolve, showProgramme = false }: { i18n: I18n; records: ExportRecord[]; canResolve: boolean; showProgramme?: boolean }) {
  const { t, dateTime, date, number } = i18n;
  if (records.length === 0) return <EmptyState title={t("exports.historyNone")} />;
  return (
    <DataTable
      caption={t("exports.history")}
      rows={records}
      rowKey={(r) => r.id}
      columns={[
        {
          label: t("exports.exportedOn"),
          isHeading: true,
          cell: (r) => (
            <>
              {dateTime(r.exported_at)}
              {showProgramme && <span className="block text-sm font-normal text-muted">{r.programme.name}</span>}
            </>
          ),
        },
        { label: t("exports.exportedBy"), cell: (r) => r.exporter.full_name },
        {
          label: t("exports.purpose"),
          cell: (r) => (
            <>
              {t(`options.exportPurpose.${r.purpose}`)}
              <span className="block text-sm text-muted">{t(`options.layout.${r.layout as "long" | "wide"}`)}</span>
            </>
          ),
        },
        { label: t("exports.people"), numeric: true, cell: (r) => number(r.participant_count) },
        { label: t("exports.rows"), numeric: true, cell: (r) => number(r.row_count) },
        {
          label: t("exports.after"),
          cell: (r) =>
            r.needs_review ? (
              <div className="space-y-2">
                <Badge tone="warn">{t("exports.review")}</Badge>
                {canResolve && (
                  <div>
                    <DialogButton action={resolveExport} fields={{ id: r.id }} trigger={t("exports.resolve")} title={t("exports.resolveTitle")} body={t("exports.reviewBody")} confirm={t("common.save")}>
                      <TextAreaField name="note" label={t("exports.resolveNote")} rows={3} maxLength={1000} />
                    </DialogButton>
                  </div>
                )}
              </div>
            ) : r.resolved_at ? (
              <span className="text-sm">{t("exports.resolvedNote", { name: r.resolver?.full_name ?? "", date: date(r.resolved_at), note: r.resolution_note ?? "" })}</span>
            ) : (
              <span className="text-muted">{t("exports.afterNothing")}</span>
            ),
        },
      ]}
    />
  );
}
