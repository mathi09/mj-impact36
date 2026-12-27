import { maybe, must, type Db } from "./client";

export interface ProgrammeCard {
  id: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  target: number | null;
  archived: boolean;
  owner: string | null;
  cohorts: number;
  enrolled: number;
}

export async function listProgrammeCards(db: Db, orgId: string): Promise<ProgrammeCard[]> {
  const rows = must(
    await db
      .from("programmes")
      .select(
        "id, code, name, starts_on, ends_on, target_enrolment, archived_at, owner:memberships!programmes_organisation_id_owner_id_fkey(profiles(full_name)), cohorts(id, enrolments(count))",
      )
      .eq("organisation_id", orgId)
      .neq("cohorts.enrolments.status", "void")
      .order("starts_on", { ascending: false })
      .order("code"),
  );
  return rows
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      startsOn: p.starts_on,
      endsOn: p.ends_on,
      target: p.target_enrolment,
      archived: p.archived_at !== null,
      owner: p.owner?.profiles?.full_name ?? null,
      cohorts: p.cohorts.length,
      enrolled: p.cohorts.reduce((total, c) => total + (c.enrolments[0]?.count ?? 0), 0),
    }))
    .sort((a, b) => Number(a.archived) - Number(b.archived));
}

/** Everything on the programme page. null when it does not exist for this person. */
export async function loadProgrammePage(db: Db, orgId: string, id: string) {
  const scope = { organisation_id: orgId, programme_id: id };
  const [programme, cohorts, waves, targets, managers, enrolments] = await Promise.all([
    db
      .from("programmes")
      .select(
        "id, code, name, objectives, location, venue, funder_name, starts_on, ends_on, target_enrolment, archived_at, owner_id, instrument_id, owner:memberships!programmes_organisation_id_owner_id_fkey(profiles(full_name)), instrument:instruments(name_en, name_ms)",
      )
      .eq("organisation_id", orgId)
      .eq("id", id)
      .maybeSingle()
      .then(maybe),
    db
      .from("cohorts")
      .select(
        "id, code, name, venue, starts_on, ends_on, target_enrolment, archived_at, coaches:cohort_coaches(user_id, member:memberships!cohort_coaches_organisation_id_user_id_fkey(profiles(full_name)))",
      )
      .match(scope)
      .order("code")
      .then(must),
    db.from("programme_waves").select("id, code, kind, day_offset, label_en, label_ms, is_active").match(scope).order("position").then(must),
    db.from("programme_targets").select("id, label_en, label_ms, goal_share").match(scope).order("position").then(must),
    db
      .from("programme_managers")
      .select("user_id, member:memberships!programme_managers_organisation_id_user_id_fkey(profiles(full_name))")
      .match(scope)
      .then(must),
    db.from("cohorts").select("id, enrolments(count)").match(scope).neq("enrolments.status", "void").then(must),
  ]);
  if (!programme) return null;
  const counts = new Map(enrolments.map((c) => [c.id, c.enrolments[0]?.count ?? 0]));
  return {
    programme,
    cohorts: cohorts.map((c) => ({
      ...c,
      enrolled: counts.get(c.id) ?? 0,
      coaches: c.coaches.map((k) => ({ userId: k.user_id, name: k.member?.profiles?.full_name ?? "" })).sort((a, b) => a.name.localeCompare(b.name)),
    })),
    waves,
    targets,
    managers: managers.map((m) => ({ userId: m.user_id, name: m.member?.profiles?.full_name ?? "" })).sort((a, b) => a.name.localeCompare(b.name)),
    enrolled: [...counts.values()].reduce((a, b) => a + b, 0),
  };
}

/** Cohorts that take new people: neither the cohort nor its programme is archived. */
export async function loadOpenCohorts(db: Db, orgId: string, programmeId?: string) {
  const query = db
    .from("cohorts")
    .select("id, code, name, programme_id, programme:programmes!inner(code, name)")
    .eq("organisation_id", orgId)
    .is("archived_at", null)
    .is("programmes.archived_at", null)
    .order("code");
  return must(await (programmeId ? query.eq("programme_id", programmeId) : query));
}

export const listInstruments = async (db: Db, orgId: string) =>
  must(await db.from("instruments").select("id, code, name_en, name_ms").eq("organisation_id", orgId).order("code"));
