/**
 * A fresh fictional organisation for each test file, built the way the
 * application builds one. Nothing here touches the demonstration.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { maybe, must, type Db } from "../../src/data/client";
import { liveReport, loadReport, storeApproval } from "../../src/data/reports";
import { addDays, malaysianDate } from "../../src/domain/dates";
import type { Role } from "../../src/domain/options";
import { addMember, assertDisposable, createPlatformAdmin, privileged, setting, signIn } from "../../scripts/lib/local";

export const PASSWORD = "Ujian-Tempatan-360";
const DOMAIN = "ujian.example";

export interface Member {
  id: string;
  email: string;
  name: string;
  db: Db;
}

export interface Workspace {
  tag: string;
  orgId: string;
  orgName: string;
  platform: Member;
  admin: Member;
  manager: Member;
  coachA: Member;
  coachB: Member;
  funder: Member;
  programmeId: string;
  cohortA: string;
  cohortB: string;
  versionId: string;
  waves: Record<string, string>;
}

const suffix = () => randomBytes(4).toString("hex");

export async function createWorkspace(label: string): Promise<Workspace> {
  assertDisposable();
  const tag = suffix();
  const person = (role: string, fullName: string) => ({ email: `${role}.${tag}@${DOMAIN}`, fullName });
  const join = async (inviter: Db, orgId: string, role: Role, who: { email: string; fullName: string }): Promise<Member> => {
    const id = await addMember(inviter, orgId, role, who, PASSWORD);
    return { id, email: who.email, name: who.fullName, db: await signIn(who.email, PASSWORD) };
  };

  const root = person("platform", "Ujian Platform");
  const platform: Member = { id: await createPlatformAdmin(root, PASSWORD), email: root.email, name: root.fullName, db: await signIn(root.email, PASSWORD) };
  const orgName = `Organisasi Ujian ${label} ${tag}`;
  const orgId = must(
    await platform.db.rpc("create_organisation", { p_name: orgName, p_slug: `ujian-${tag}`, p_language: "en", p_code_prefix: "UJ", p_synthetic: true }),
  );
  const admin = await join(platform.db, orgId, "org_admin", person("admin", "Ujian Pentadbir"));
  const [manager, coachA, coachB, funder] = await Promise.all([
    join(admin.db, orgId, "programme_manager", person("manager", "Ujian Pengurus")),
    join(admin.db, orgId, "coach", person("coach-a", "Ujian Pembimbing Satu")),
    join(admin.db, orgId, "coach", person("coach-b", "Ujian Pembimbing Dua")),
    join(admin.db, orgId, "viewer", person("funder", "Ujian Pemberi Dana")),
  ]);

  const today = malaysianDate();
  const instrument = must(await admin.db.from("instruments").select("id, instrument_versions(id)").eq("organisation_id", orgId).eq("code", "KNOWLEDGE").single());
  const { id: programmeId } = must(
    await admin.db
      .from("programmes")
      .insert({ organisation_id: orgId, code: "UJIAN", name: `Program Ujian ${tag}`, starts_on: addDays(today, -60), ends_on: addDays(today, 60), owner_id: manager.id, target_enrolment: 24, instrument_id: instrument.id })
      .select("id")
      .single(),
  );
  must(await admin.db.from("programme_managers").insert({ organisation_id: orgId, programme_id: programmeId, user_id: manager.id }).select());
  const cohort = async (code: string, name: string, coach: Member) => {
    const { id } = must(
      await manager.db
        .from("cohorts")
        .insert({ organisation_id: orgId, programme_id: programmeId, code, name, starts_on: addDays(today, -60), ends_on: addDays(today, 60), target_enrolment: 12 })
        .select("id")
        .single(),
    );
    must(await manager.db.from("cohort_coaches").insert({ organisation_id: orgId, cohort_id: id, user_id: coach.id }).select());
    return id;
  };
  const cohortA = await cohort("UJ-A", "Kumpulan Satu", coachA);
  const cohortB = await cohort("UJ-B", "Kumpulan Dua", coachB);
  const waves = must(await manager.db.from("programme_waves").select("id, code").eq("programme_id", programmeId));
  return {
    tag,
    orgId,
    orgName,
    platform,
    admin,
    manager,
    coachA,
    coachB,
    funder,
    programmeId,
    cohortA,
    cohortB,
    versionId: instrument.instrument_versions[0]!.id,
    waves: Object.fromEntries(waves.map((w) => [w.code, w.id])),
  };
}

export const ALL_GRANTED = {
  programme_monitoring: "granted",
  future_contact: "granted",
  research_use: "granted",
  identifiable_stories: "granted",
  photographs: "granted",
} as const;

export async function enrol(
  ws: Workspace,
  cohortId: string,
  name: string,
  more: { consents?: Record<string, string>; phone?: string; reference?: string; on?: number; db?: Db } = {},
): Promise<{ participantId: string; enrolmentId: string }> {
  const [row] = must(
    await (more.db ?? ws.manager.db).rpc("enrol_participant", {
      p_cohort: cohortId,
      p_full_name: name,
      p_phone: more.phone,
      p_registration_ref: more.reference,
      p_consents: more.consents ?? ALL_GRANTED,
      p_consent_date: addDays(malaysianDate(), more.on ?? -50),
      p_enrolled_on: addDays(malaysianDate(), more.on ?? -50),
    }),
  );
  return { participantId: row!.participant_id, enrolmentId: row!.enrolment_id };
}

export async function score(ws: Workspace, enrolmentId: string, wave: string, value: number, on = -20, more: { db?: Db; reason?: string; version?: string } = {}): Promise<string> {
  return must(
    await (more.db ?? ws.manager.db).rpc("save_assessment", {
      p_enrolment: enrolmentId,
      p_wave: ws.waves[wave]!,
      p_version: more.version ?? ws.versionId,
      p_assessed_on: addDays(malaysianDate(), on),
      p_state: "recorded",
      p_score: value,
      p_finalise: true,
      p_reason: more.reason,
    }),
  );
}

/** What the database answered: "allowed", the key it raised, or its general code (42501 means not allowed). */
export async function answer(query: PromiseLike<{ error: { message: string; code?: string } | null }>): Promise<string> {
  const { error } = await query;
  if (!error) return "allowed";
  return error.code === "P0001" ? error.message : (error.code ?? error.message);
}

/** Runs a query as the owner of the database, past every access rule, to see what is really stored. */
export async function stored<Row extends Record<string, unknown>>(query: string, values: unknown[] = []): Promise<Row[]> {
  assertDisposable();
  const client = new pg.Client({ connectionString: setting("DATABASE_URL") });
  await client.connect();
  try {
    return (await client.query<Row>(query, values)).rows;
  } finally {
    await client.end();
  }
}

export async function draftReport(ws: Workspace, more: { cohortId?: string; title?: string } = {}): Promise<string> {
  const { id } = must(
    await ws.manager.db
      .from("reports")
      .insert({
        organisation_id: ws.orgId,
        programme_id: ws.programmeId,
        cohort_id: more.cohortId ?? null,
        title: more.title ?? "Laporan ujian",
        language: "en",
        instrument_version_id: ws.versionId,
        baseline_wave_id: ws.waves.baseline!,
        comparison_wave_id: ws.waves.post!,
      })
      .select("id")
      .single(),
  );
  return id;
}

/** Submits and approves a draft with the functions the application uses. */
export async function approve(ws: Workspace, reportId: string): Promise<void> {
  maybe(await ws.manager.db.rpc("submit_report", { p_report: reportId }));
  const report = (await loadReport(ws.admin.db, ws.orgId, reportId))!;
  const organisation = must(await ws.admin.db.from("organisations").select("name, is_synthetic, min_group_size").eq("id", ws.orgId).single());
  const live = await liveReport(ws.admin.db, ws.orgId, { name: organisation.name, isSynthetic: organisation.is_synthetic, minGroupSize: organisation.min_group_size }, report);
  await storeApproval(privileged(), reportId, ws.admin.id, live);
}

/** Removes everything the tests made: organisations with an "ujian-" address and accounts at the test domain. */
export async function removeTestWorkspaces(): Promise<void> {
  assertDisposable();
  const client = new pg.Client({ connectionString: setting("DATABASE_URL") });
  await client.connect();
  try {
    await client.query("begin");
    // The history is append only and guarded by triggers. Only the database owner can switch them off, for this transaction.
    await client.query("set local session_replication_role = replica");
    const tables = await client.query<{ name: string }>(
      `select format('%I.%I', table_schema, table_name) as name from information_schema.columns
       where column_name = 'organisation_id' and table_schema in ('public', 'app')
         and (table_schema, table_name) in (select schemaname, tablename from pg_tables)`,
    );
    const orgs = "(select id from public.organisations where slug like 'ujian-%' and is_synthetic)";
    const users = `(select id from auth.users where email like '%@${DOMAIN}')`;
    for (const { name } of tables.rows) await client.query(`delete from ${name} where organisation_id in ${orgs}`);
    await client.query(`delete from public.audit_events where actor_id in ${users}`);
    await client.query("delete from public.organisations where slug like 'ujian-%' and is_synthetic");
    await client.query(`delete from public.platform_admins where user_id in ${users}`);
    await client.query(`delete from public.profiles where user_id in ${users}`);
    for (const table of ["sessions", "identities", "one_time_tokens", "mfa_factors"]) await client.query(`delete from auth.${table} where user_id in ${users}`);
    await client.query(`delete from auth.users where email like '%@${DOMAIN}'`);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}
