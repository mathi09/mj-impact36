import "server-only";
import type { ProgrammeData } from "@/data/facts";
import type { ReportOrganisation } from "@/data/reports";
import type { I18n } from "@/i18n";
import type { Membership } from "./session";

/** Choices for the report form. A wave or cohort that is no longer in use stays available for looking back. */
export function reportOptions(i18n: I18n, data: ProgrammeData) {
  return {
    cohorts: data.cohorts.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` })),
    waves: data.waves.filter((w) => w.kind !== "baseline").map((w) => ({ value: w.id, label: i18n.pick(w, "label") })),
    versions: data.versions.filter((v) => v.status !== "draft").map((v) => ({ value: v.id, label: `${i18n.pick(v.instrument, "name")} v${v.version}` })),
  };
}

export const reportOrganisation = (active: Membership): ReportOrganisation => ({
  name: active.organisationName,
  isSynthetic: active.isSynthetic,
  minGroupSize: active.minGroupSize,
});
