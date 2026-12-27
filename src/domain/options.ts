import type { Enums } from "@/lib/database.types";

/** Coded lists shared by forms, imports, reports and exports. Labels live in the text files. */
export const AGE_BANDS = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+"] as const;
export const BUSINESS_SECTORS = [
  "food_beverage",
  "fashion_textiles",
  "handicraft",
  "beauty_wellness",
  "agriculture",
  "retail",
  "services",
  "other",
] as const;
export const BUSINESS_STAGES = ["idea", "start_up", "growing", "established"] as const;

export const CONSENT_PURPOSES = [
  "programme_monitoring",
  "future_contact",
  "research_use",
  "identifiable_stories",
  "photographs",
] as const satisfies readonly Enums<"consent_purpose">[];

export const ROLES = ["org_admin", "programme_manager", "coach", "viewer"] as const satisfies readonly Enums<"member_role">[];
export const LANGUAGES = ["en", "ms"] as const satisfies readonly Enums<"language_code">[];
export const ATTENDANCE_STATUSES = ["present", "absent", "excused", "unmarked"] as const satisfies readonly Enums<"attendance_status">[];
export const RESPONSIBLE_PARTIES = ["participant", "coach", "organisation"] as const satisfies readonly Enums<"responsible_party">[];

/** Who has to use two-step sign-in. Each choice includes the ones before it. */
export const TWO_STEP_SCOPES = ["nobody", "admins", "managers", "staff", "everyone"] as const satisfies readonly Enums<"two_step_scope">[];

export const INDICATOR_TYPES = ["currency", "count", "scale", "codes"] as const satisfies readonly Enums<"indicator_type">[];

export type Role = (typeof ROLES)[number];
export type Language = (typeof LANGUAGES)[number];
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
