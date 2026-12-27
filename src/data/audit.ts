import { addDays } from "@/domain/dates";
import { DataError, must, type Db } from "./client";

/** The change history shows records in these groups. Every audited table belongs to one of them. */
export const AUDIT_GROUPS = {
  access: ["memberships", "invitations", "programme_managers", "cohort_coaches"],
  settings: ["organisations", "consent_notices", "outcome_indicators", "instruments", "instrument_versions"],
  programmes: ["programmes", "cohorts", "programme_waves", "programme_targets"],
  participants: ["participants", "participant_identities", "participant_contacts", "retention_holds", "enrolments", "import_batches"],
  permissions: ["consent_records"],
  delivery: ["sessions", "attendance", "coaching_notes", "follow_ups"],
  results: ["assessments", "outcome_records", "answer_imports"],
  reports: ["reports", "report_shares"],
  exports: ["export_log"],
} as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export type AuditEntity = (typeof AUDIT_GROUPS)[AuditGroup][number];
export const isAuditGroup = (value: string | undefined): value is AuditGroup => value !== undefined && Object.hasOwn(AUDIT_GROUPS, value);

export const AUDIT_PAGE = 50;

type Values = Record<string, string | number | boolean | null>;
export interface AuditEvent {
  id: number;
  actorId: string | null;
  entity: AuditEntity;
  operation: "insert" | "update" | "delete";
  entityId: string | null;
  fields: string[];
  before: Values;
  after: Values;
  reason: string | null;
  at: string;
}

export interface AuditFilter {
  group?: AuditGroup;
  actor?: string;
  from?: string;
  to?: string;
}

/** What an id in the history stands for. `en` and `ms` are used where the record has a name in both languages. */
export interface Reference {
  label: string | { en: string; ms: string };
  href?: string;
}

/** Malaysia has one time zone and no summer time. */
const startOf = (date: string) => `${date}T00:00:00+08:00`;

export async function loadAudit(db: Db, orgId: string, filter: AuditFilter, page: number): Promise<{ events: AuditEvent[]; total: number; page: number }> {
  let query = db.from("audit_events").select("id, actor_id, action, entity, entity_id, details, created_at", { count: "exact" }).eq("organisation_id", orgId);
  if (filter.group) query = query.in("entity", AUDIT_GROUPS[filter.group]);
  if (filter.actor) query = query.eq("actor_id", filter.actor);
  if (filter.from) query = query.gte("created_at", startOf(filter.from));
  if (filter.to) query = query.lt("created_at", startOf(addDays(filter.to, 1)));
  const { data, count, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * AUDIT_PAGE, page * AUDIT_PAGE - 1);
  // A page after the last one, for example after a filter was added to the address by hand.
  if (error?.code === "PGRST103" && page > 1) return loadAudit(db, orgId, filter, 1);
  if (error) throw new DataError(error.code, error.message);
  const events = data.map((e): AuditEvent => {
    const details = (e.details ?? {}) as { fields?: string[]; before?: Values; after?: Values; reason?: string };
    return {
      id: e.id,
      actorId: e.actor_id,
      entity: e.entity as AuditEntity,
      operation: e.action.split(".")[1] as AuditEvent["operation"],
      entityId: e.entity_id,
      fields: details.fields ?? [],
      before: details.before ?? {},
      after: details.after ?? {},
      reason: details.reason ?? null,
      at: e.created_at,
    };
  });
  return { events, total: count ?? 0, page };
}

const FIELD_SOURCE: Record<string, string> = {
  programme_id: "programmes",
  cohort_id: "cohorts",
  wave_id: "programme_waves",
  baseline_wave_id: "programme_waves",
  comparison_wave_id: "programme_waves",
  indicator_id: "outcome_indicators",
  report_id: "reports",
  session_id: "sessions",
  enrolment_id: "enrolments",
  participant_id: "participants",
};
/** Tables whose history is kept under the id of another record. */
const ENTITY_SOURCE: Partial<Record<AuditEntity, string>> = {
  participant_identities: "participants",
  participant_contacts: "participants",
  retention_holds: "participants",
  programme_managers: "programmes",
  cohort_coaches: "cohorts",
};

/** Looks up what the ids on one page stand for. Participants appear by code, never by name. */
export async function loadReferences(db: Db, orgId: string, events: AuditEvent[]): Promise<Map<string, Reference>> {
  const wanted = new Map<string, Set<string>>();
  const want = (source: string, id: unknown) => {
    if (typeof id !== "string") return;
    if (!wanted.has(source)) wanted.set(source, new Set());
    wanted.get(source)!.add(id);
  };
  for (const e of events) {
    if (e.entityId) want(ENTITY_SOURCE[e.entity] ?? e.entity, e.entityId);
    for (const [field, value] of [...Object.entries(e.before), ...Object.entries(e.after)]) if (FIELD_SOURCE[field]) want(FIELD_SOURCE[field], value);
  }

  const found = new Map<string, Reference>();
  const ids = (source: string) => [...(wanted.get(source) ?? [])];
  const person = (id: string, p: { id: string; code: string }) => found.set(id, { label: p.code, href: `/participants/${p.id}` });
  const PERSON = "id, enrolment:enrolments!inner(participants!inner(id, code))" as const;
  const load = async <Row>(source: string, read: (ids: string[]) => PromiseLike<{ data: Row[] | null; error: { message: string; code?: string } | null }>, use: (row: Row) => unknown) => {
    const list = ids(source);
    if (list.length) must(await read(list)).forEach(use);
  };

  await Promise.all([
    load("programmes", (x) => db.from("programmes").select("id, code").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.code, href: `/programmes/${r.id}` })),
    load("cohorts", (x) => db.from("cohorts").select("id, code, programme_id").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.code, href: `/programmes/${r.programme_id}` })),
    load("programme_waves", (x) => db.from("programme_waves").select("id, label_en, label_ms").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: { en: r.label_en, ms: r.label_ms } })),
    load("programme_targets", (x) => db.from("programme_targets").select("id, label_en, label_ms").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: { en: r.label_en, ms: r.label_ms } })),
    load("outcome_indicators", (x) => db.from("outcome_indicators").select("id, label_en, label_ms").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: { en: r.label_en, ms: r.label_ms } })),
    load("instruments", (x) => db.from("instruments").select("id, name_en, name_ms").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: { en: r.name_en, ms: r.name_ms } })),
    load("instrument_versions", (x) => db.from("instrument_versions").select("id, version, instrument:instruments!inner(name_en, name_ms)").eq("organisation_id", orgId).in("id", x), (r) =>
      found.set(r.id, { label: { en: `${r.instrument.name_en} v${r.version}`, ms: `${r.instrument.name_ms} v${r.version}` }, href: `/assessments/templates/${r.id}` }),
    ),
    load("reports", (x) => db.from("reports").select("id, title, version").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: `${r.title} v${r.version}`, href: `/reports/${r.id}` })),
    load("report_shares", (x) => db.from("report_shares").select("id, report:reports!inner(id, title, version)").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: `${r.report.title} v${r.report.version}`, href: `/reports/${r.report.id}` })),
    load("sessions", (x) => db.from("sessions").select("id, title").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.title, href: `/sessions/${r.id}` })),
    load("import_batches", (x) => db.from("import_batches").select("id, file_name").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.file_name, href: `/participants/import/${r.id}` })),
    load("answer_imports", (x) => db.from("answer_imports").select("id, file_name, programme_id").eq("organisation_id", orgId).in("id", x), (r) =>
      found.set(r.id, { label: r.file_name, href: `/assessments/import?programme=${r.programme_id}` }),
    ),
    load("export_log", (x) => db.from("export_log").select("id, programme:programmes!inner(code)").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.programme.code, href: "/settings/exports" })),
    load("invitations", (x) => db.from("invitations").select("id, email").eq("organisation_id", orgId).in("id", x), (r) => found.set(r.id, { label: r.email })),
    load("participants", (x) => db.from("participants").select("id, code").eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r)),
    load("enrolments", (x) => db.from("enrolments").select("id, participants!inner(id, code)").eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.participants)),
    load("consent_records", (x) => db.from("consent_records").select("id, participants!inner(id, code)").eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.participants)),
    load("attendance", (x) => db.from("attendance").select(PERSON).eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.enrolment.participants)),
    load("assessments", (x) => db.from("assessments").select(PERSON).eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.enrolment.participants)),
    load("outcome_records", (x) => db.from("outcome_records").select(PERSON).eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.enrolment.participants)),
    load("follow_ups", (x) => db.from("follow_ups").select(PERSON).eq("organisation_id", orgId).in("id", x), (r) => person(r.id, r.enrolment.participants)),
  ]);
  return found;
}
