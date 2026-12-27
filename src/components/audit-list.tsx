import type { AuditEvent, Reference } from "@/data/audit";
import type { I18n, MessageKey } from "@/i18n";
import { AppLink } from "./app-link";
import { DataTable, EmptyState } from "./ui";

/** Coded values that have words on the other screens. */
const WORDS: Record<string, string> = {
  "memberships.role": "options.role",
  "memberships.status": "options.memberStatus",
  "invitations.role": "options.role",
  "organisations.default_language": "options.language",
  "organisations.two_step_for": "options.twoStep",
  "consent_notices.purpose": "options.purpose",
  "consent_records.purpose": "options.purpose",
  "consent_records.status": "options.permission",
  "enrolments.status": "options.enrolment",
  "import_batches.status": "audit.importStatus",
  "sessions.kind": "options.sessionKind",
  "sessions.format": "options.sessionFormat",
  "sessions.status": "options.sessionStatus",
  "attendance.status": "options.attendance",
  "follow_ups.status": "options.followUp",
  "follow_ups.responsible": "options.responsible",
  "instrument_versions.status": "options.versionStatus",
  "instrument_versions.scoring": "options.scoring",
  "instrument_versions.direction": "options.direction",
  "assessments.status": "audit.assessmentStatus",
  "assessments.state": "options.state",
  "outcome_records.state": "options.state",
  "reports.status": "options.reportStatus",
  "reports.language": "options.language",
  "export_log.purpose": "options.exportPurpose",
  "export_log.layout": "options.layout",
};
const PEOPLE = new Set(["user_id", "owner_id", "assigned_to", "viewer_id", "facilitator_id"]);
/** Written together with another field that says the same, or already shown in another column. */
const HIDDEN = new Set([
  "name_key",
  "marked_by",
  "completed_by",
  "submitted_by",
  "approved_by",
  "resolved_by",
  "decided_by",
  "revoked_by",
  "report_submitted_by",
  "accepted_by",
  "finalised_at",
  "review_reason",
]);

export function AuditList({ i18n, events, references, people }: { i18n: I18n; events: AuditEvent[]; references: Map<string, Reference>; people: Map<string, string> }) {
  const { t, date, dateTime, number, language } = i18n;
  if (events.length === 0) return <EmptyState title={t("audit.none")} />;

  const nameOf = (r: Reference) => (typeof r.label === "string" ? r.label : r.label[language]);
  const field = (name: string) => {
    const key = `audit.field.${name}` as MessageKey;
    const text = t(key);
    return text === key ? name : text;
  };
  const value = (e: AuditEvent, name: string, raw: unknown): string => {
    if (raw === null || raw === undefined || raw === "") return t("audit.empty");
    if (typeof raw === "boolean") return t(raw ? "common.yes" : "common.no");
    if (typeof raw === "number") return number(raw, 2, { trim: true });
    const text = String(raw);
    const words = WORDS[`${e.entity}.${name}`];
    if (words) return t(`${words}.${text}` as MessageKey);
    if (PEOPLE.has(name)) return people.get(text) ?? t("audit.platform");
    const reference = references.get(text);
    if (reference) return nameOf(reference);
    if (/^[0-9a-f-]{36}$/.test(text)) return text.slice(0, 8);
    if (/^\d{4}-\d\d-\d\d$/.test(text)) return date(text);
    if (/^\d{4}-\d\d-\d\dT/.test(text)) return dateTime(text);
    return text;
  };
  const details = (e: AuditEvent): string[] => {
    if (e.operation === "update") {
      return e.fields
        // A date that only accompanies a new status says nothing more than the status does.
        .filter((name) => !HIDDEN.has(name) && (name in e.after || !name.endsWith("_at")))
        .map((name) =>
          name in e.after || name in e.before
            ? t("audit.changedTo", { field: field(name), before: value(e, name, e.before[name]), after: value(e, name, e.after[name]) })
            : t("audit.onlyChanged", { field: field(name) }),
        );
    }
    const record = e.entityId ? references.get(e.entityId) : undefined;
    return Object.entries(e.operation === "insert" ? e.after : e.before)
      .filter(([name, raw]) => raw !== null && !HIDDEN.has(name) && !(record && typeof raw === "string" && references.get(raw)?.label === record.label))
      .map(([name, raw]) => t("audit.value", { field: field(name), value: value(e, name, raw) }));
  };

  return (
    <DataTable
      caption={t("settings.section.audit")}
      rows={events}
      rowKey={(e) => String(e.id)}
      columns={[
        { label: t("audit.when"), cell: (e) => dateTime(e.at), nowrap: true },
        { label: t("audit.who"), cell: (e) => (e.actorId ? (people.get(e.actorId) ?? t("audit.platform")) : t("audit.system")) },
        { label: t("audit.what"), isHeading: true, cell: (e) => t(`audit.action.${e.operation}`, { entity: t(`audit.entity.${e.entity}`) }) },
        {
          label: t("audit.record"),
          cell: (e) => {
            if (e.entity === "memberships" && e.entityId) return people.get(e.entityId) ?? "";
            const record = e.entityId ? references.get(e.entityId) : undefined;
            if (!record) return <span className="text-muted">{t("common.none")}</span>;
            if (!record.href) return nameOf(record);
            return (
              <AppLink href={record.href} className="link">
                {nameOf(record)}
              </AppLink>
            );
          },
        },
        {
          label: t("audit.details"),
          cell: (e) => (
            <ul className="max-w-xl space-y-0.5 text-sm">
              {details(e).map((line) => (
                <li key={line} className="wrap-anywhere">
                  {line}
                </li>
              ))}
              {e.reason && <li className="font-semibold wrap-anywhere">{t("audit.reason", { reason: e.reason })}</li>}
            </ul>
          ),
        },
      ]}
    />
  );
}
