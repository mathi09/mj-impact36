import type { ConsentPurpose, Language, Role } from "@/domain/options";
import { fetchAll, maybe, must, type Db } from "./client";

export async function loadOrganisation(db: Db, orgId: string) {
  return must(
    await db
      .from("organisations")
      .select("id, name, default_language, participant_code_prefix, location_options, min_group_size, retention_months, two_step_for, second_approver, record_reading")
      .eq("id", orgId)
      .single(),
  );
}

export interface Member {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  status: "active" | "suspended";
  since: string;
  twoStep: boolean;
  worksOn: { label: string; programmeId: string }[];
}

export async function loadMembers(db: Db, orgId: string): Promise<Member[]> {
  const [members, accepted, managed, coached, twoStep] = await Promise.all([
    fetchAll((from, to) =>
      db.from("memberships").select("user_id, role, status, created_at, profiles!inner(full_name)").eq("organisation_id", orgId).order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      db.from("invitations").select("email, accepted_by").eq("organisation_id", orgId).not("accepted_by", "is", null).order("accepted_at").order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("programme_managers")
        .select("user_id, programme:programmes!inner(id, code, archived_at)")
        .eq("organisation_id", orgId)
        .is("programmes.archived_at", null)
        .order("programme_id")
        .order("user_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("cohort_coaches")
        .select("user_id, cohort:cohorts!inner(code, programme_id, archived_at)")
        .eq("organisation_id", orgId)
        .is("cohorts.archived_at", null)
        .order("cohort_id")
        .order("user_id")
        .range(from, to),
    ),
    fetchAll((from, to) => db.rpc("member_two_step", { p_org: orgId }).order("user_id").range(from, to)),
  ]);
  const ready = new Set(twoStep.filter((row) => row.is_on).map((row) => row.user_id));
  const emails = new Map(accepted.map((i) => [i.accepted_by, i.email]));
  return members
    .map((m): Member => ({
      userId: m.user_id,
      name: m.profiles.full_name,
      email: emails.get(m.user_id) ?? null,
      role: m.role,
      status: m.status,
      since: m.created_at,
      twoStep: ready.has(m.user_id),
      worksOn: [
        ...managed.filter((a) => a.user_id === m.user_id).map((a) => ({ label: a.programme.code, programmeId: a.programme.id })),
        ...coached.filter((a) => a.user_id === m.user_id).map((a) => ({ label: a.cohort.code, programmeId: a.cohort.programme_id })),
      ].sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadOpenInvitations(db: Db, orgId: string) {
  return must(
    await db
      .from("invitations")
      .select("id, email, role, expires_at, inviter:profiles!invitations_invited_by_fkey(full_name)")
      .eq("organisation_id", orgId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
  );
}

export interface Notice {
  id: string;
  purpose: ConsentPurpose;
  version: number;
  body_en: string;
  body_ms: string;
  published_at: string;
}

/** Newest version first within each purpose. */
export async function loadNotices(db: Db, orgId: string): Promise<Notice[]> {
  return fetchAll((from, to) =>
    db
      .from("consent_notices")
      .select("id, purpose, version, body_en, body_ms, published_at")
      .eq("organisation_id", orgId)
      .order("purpose")
      .order("version", { ascending: false })
      .range(from, to),
  );
}

const HOLD =
  "participant_id, keep_until, reason, decided_at, participants!inner(code), decider:memberships!retention_holds_organisation_id_decided_by_fkey(profiles(full_name))" as const;

/** A decision to keep somebody's details past the usual period. Only administrators can read it. */
export async function loadHold(db: Db, orgId: string, participantId: string) {
  return maybe(await db.from("retention_holds").select(HOLD).eq("organisation_id", orgId).eq("participant_id", participantId).maybeSingle());
}

export async function loadRetention(db: Db, orgId: string) {
  const [due, later, holds, imports] = await Promise.all([
    fetchAll((from, to) => db.rpc("retention_due", { p_org: orgId }).range(from, to)),
    db.rpc("retention_calendar", { p_org: orgId }).then(must),
    fetchAll((from, to) => db.from("retention_holds").select(HOLD).eq("organisation_id", orgId).order("keep_until").order("participant_id").range(from, to)),
    db
      .from("import_batches")
      .select("id, file_name, created_at, author:profiles(full_name), cohort:cohorts!inner(code, name, programme:programmes!inner(name))")
      .eq("organisation_id", orgId)
      .eq("status", "preview")
      .order("created_at")
      .limit(200)
      .then(must),
  ]);
  return { due, later, holds, imports };
}

/** Names for the people on one page of the review. */
export async function participantNames(db: Db, orgId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = must(await db.from("participant_identities").select("participant_id, full_name").eq("organisation_id", orgId).in("participant_id", ids));
  return new Map(rows.map((r) => [r.participant_id, r.full_name]));
}

export interface PlatformOrganisation {
  id: string;
  name: string;
  slug: string;
  language: Language;
  synthetic: boolean;
  archivedAt: string | null;
  createdAt: string;
  administrators: { userId: string; name: string; status: "active" | "suspended" }[];
  invitations: { id: string; email: string; expiresAt: string }[];
}

/** Row-level security shows a platform administrator the organisations and their administrators, and nothing else. */
export async function loadPlatform(db: Db): Promise<PlatformOrganisation[]> {
  const [organisations, administrators, invitations] = await Promise.all([
    fetchAll((from, to) =>
      db.from("organisations").select("id, name, slug, default_language, is_synthetic, archived_at, created_at").order("name").order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      db.from("memberships").select("organisation_id, user_id, status, profiles!inner(full_name)").eq("role", "org_admin").order("id").range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("invitations")
        .select("id, organisation_id, email, expires_at")
        .eq("role", "org_admin")
        .is("accepted_at", null)
        .is("revoked_at", null)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);
  return organisations.map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    language: o.default_language,
    synthetic: o.is_synthetic,
    archivedAt: o.archived_at,
    createdAt: o.created_at,
    administrators: administrators
      .filter((a) => a.organisation_id === o.id)
      .map((a) => ({ userId: a.user_id, name: a.profiles.full_name, status: a.status }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    invitations: invitations.filter((i) => i.organisation_id === o.id).map((i) => ({ id: i.id, email: i.email, expiresAt: i.expires_at })),
  }));
}
