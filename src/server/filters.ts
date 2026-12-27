import "server-only";
import type { FilterField } from "@/components/filter-bar";
import type { ProgrammeData } from "@/data/facts";
import type { I18n } from "@/i18n";
import type { ProgrammeOption, View } from "./programme";

export function programmeField(i18n: I18n, options: ProgrammeOption[], selected: string): FilterField {
  return {
    name: "programme",
    label: i18n.t("filters.programme"),
    value: selected,
    options: options.map((p) => ({ value: p.id, label: p.archived ? `${p.name} (${i18n.t("filters.archived")})` : p.name })),
    resets: ["cohort", "version", "wave", "from", "to", "show", "q"],
  };
}

export function cohortField(i18n: I18n, data: Pick<ProgrammeData, "cohorts">, value: string | undefined): FilterField {
  return {
    name: "cohort",
    label: i18n.t("filters.cohort"),
    value: value ?? "",
    options: [{ value: "", label: i18n.t("filters.allCohorts") }, ...data.cohorts.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))],
  };
}

export function comparisonFields(i18n: I18n, data: ProgrammeData, view: View): FilterField[] {
  const later = data.waves.filter((w) => w.kind !== "baseline" && w.is_active);
  const versions = data.versions.filter((v) => v.status !== "draft");
  const fields: FilterField[] = [
    {
      name: "wave",
      label: i18n.t("filters.comparison"),
      value: view.comparison.code,
      options: later.map((w) => ({ value: w.code, label: i18n.pick(w, "label") })),
    },
  ];
  if (versions.length > 1) {
    fields.push({
      name: "version",
      label: i18n.t("filters.version"),
      value: view.version?.id ?? "",
      options: versions.map((v) => ({ value: v.id, label: `${i18n.pick(v.instrument, "name")} v${v.version}` })),
    });
  }
  return fields;
}

export function periodFields(i18n: I18n, view: View): FilterField[] {
  return [
    { name: "from", label: i18n.t("filters.from"), value: view.params.from ?? "" },
    { name: "to", label: i18n.t("filters.to"), value: view.params.to ?? "" },
  ];
}
