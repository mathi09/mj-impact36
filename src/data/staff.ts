import type { Role } from "@/domain/options";
import { must, type Db } from "./client";

export interface StaffMember {
  userId: string;
  name: string;
  role: Role;
  active: boolean;
}

export interface Assignee {
  value: string;
  label: string;
  /** Cohorts a coach is assigned to. null for people who can open every cohort of the programme. */
  cohortIds: string[] | null;
}

/** Members of the organisation, for choosing people and showing who did what. */
export async function loadStaff(db: Db, orgId: string): Promise<StaffMember[]> {
  const rows = must(await db.from("memberships").select("user_id, role, status, profiles!inner(full_name)").eq("organisation_id", orgId));
  return rows
    .map((r) => ({ userId: r.user_id, name: r.profiles.full_name, role: r.role, active: r.status === "active" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** People who can open the records of a programme, so an action can be given to them. The database applies the same rule. */
export async function loadAssignees(db: Db, orgId: string, programmeId: string): Promise<Assignee[]> {
  const [staff, managers, coaches] = await Promise.all([
    loadStaff(db, orgId),
    db.from("programme_managers").select("user_id").eq("organisation_id", orgId).eq("programme_id", programmeId).then(must),
    db.from("cohort_coaches").select("user_id, cohort_id, cohorts!inner(programme_id)").eq("organisation_id", orgId).eq("cohorts.programme_id", programmeId).then(must),
  ]);
  return staff.flatMap<Assignee>((s) => {
    if (!s.active) return [];
    const base = { value: s.userId, label: s.name };
    if (s.role === "org_admin" || (s.role === "programme_manager" && managers.some((m) => m.user_id === s.userId))) return [{ ...base, cohortIds: null }];
    const mine = coaches.filter((c) => c.user_id === s.userId).map((c) => c.cohort_id);
    return s.role === "coach" && mine.length ? [{ ...base, cohortIds: mine }] : [];
  });
}
