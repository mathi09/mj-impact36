import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { maybe, must } from "@/data/client";
import { currentVersion, loadProgramme, type CohortInfo, type ProgrammeData, type VersionInfo, type WaveInfo } from "@/data/facts";
import { isIsoDate } from "@/domain/dates";
import type { Filters } from "@/domain/metrics";
import { PROGRAMME_COOKIE } from "./cookies";
import { getSession } from "./session";

export type Params = Record<string, string | undefined>;

export async function readParams(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<Params> {
  const entries = Object.entries(await searchParams).map(([k, v]) => [k, (Array.isArray(v) ? v[0] : v) || undefined]);
  return Object.fromEntries(entries);
}

/** Builds a link and leaves empty values out. */
export function href(path: string, params: Record<string, string | null | undefined> = {}): string {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return query.size ? `${path}?${query}` : path;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An ID from an address. Anything else is a page that does not exist. */
export const asId = (value: string): string => (UUID.test(value) ? value.toLowerCase() : notFound());

export interface ProgrammeOption {
  id: string;
  code: string;
  name: string;
  archived: boolean;
}

/** Programmes of the active organisation that this person may see. A coach gets those with an assigned cohort. */
export const listProgrammes = cache(async (): Promise<ProgrammeOption[]> => {
  const session = await getSession();
  if (!session?.active) return [];
  const rows = must(
    await session.db
      .from("programmes")
      .select("id, code, name, archived_at")
      .eq("organisation_id", session.active.organisationId)
      .order("starts_on", { ascending: false })
      .order("code"),
  );
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, archived: r.archived_at !== null })).sort((a, b) => Number(a.archived) - Number(b.archived));
});

/** The address decides, then the last programme used, then the newest one. An unknown ID in the address is a 404. */
export async function selectProgramme(params: Params): Promise<{ options: ProgrammeOption[]; selected: ProgrammeOption | null }> {
  const options = await listProgrammes();
  if (params.programme) return { options, selected: options.find((p) => p.id === params.programme) ?? notFound() };
  const remembered = (await cookies()).get(PROGRAMME_COOKIE)?.value;
  return { options, selected: options.find((p) => p.id === remembered) ?? options[0] ?? null };
}

/** Cohorts this person may see, and the one named in the address. */
export async function programmeCohorts(programmeId: string, chosen: string | undefined): Promise<{ cohorts: CohortInfo[]; cohort: CohortInfo | null }> {
  const session = await getSession();
  if (!session?.active) return { cohorts: [], cohort: null };
  const cohorts = must(
    await session.db
      .from("cohorts")
      .select("id, code, name, venue, starts_on, ends_on, target_enrolment, archived_at")
      .eq("organisation_id", session.active.organisationId)
      .eq("programme_id", programmeId)
      .order("code"),
  );
  return { cohorts, cohort: chosen ? (cohorts.find((c) => c.id === chosen) ?? notFound()) : null };
}

/** Where an enrolment belongs. An enrolment this person cannot see is a 404. */
export async function programmeOfEnrolment(id: string): Promise<{ id: string; programmeId: string; cohortId: string; participantId: string }> {
  const session = await getSession();
  if (!session?.active) notFound();
  const row = maybe(
    await session.db.from("enrolments").select("id, programme_id, cohort_id, participant_id").eq("organisation_id", session.active.organisationId).eq("id", id).maybeSingle(),
  );
  if (!row) notFound();
  return { id: row.id, programmeId: row.programme_id, cohortId: row.cohort_id, participantId: row.participant_id };
}

export const programmeData = cache(async (programmeId: string): Promise<ProgrammeData> => {
  const session = await getSession();
  if (!session?.active) notFound();
  return loadProgramme(session.db, session.active.organisationId, programmeId);
});

/** Several programmes, a few at a time, so that one page does not take every database connection. */
export async function manyProgrammes(ids: string[]): Promise<ProgrammeData[]> {
  const loaded: ProgrammeData[] = [];
  for (let i = 0; i < ids.length; i += 3) loaded.push(...(await Promise.all(ids.slice(i, i + 3).map(programmeData))));
  return loaded;
}

export interface View {
  filters: Filters;
  cohort: CohortInfo | null;
  baseline: WaveInfo;
  comparison: WaveInfo;
  version: VersionInfo | null;
  /** The same choices as address parameters, for links that must show the same people. */
  params: { programme: string; cohort?: string; wave?: string; version?: string; from?: string; to?: string };
}

/** Turns address parameters into the filters used by every calculation. */
export function readView(data: ProgrammeData, params: Params): View {
  const cohort = params.cohort ? (data.cohorts.find((c) => c.id === params.cohort) ?? notFound()) : null;
  const baseline = data.waves.find((w) => w.kind === "baseline")!;
  const later = data.waves.filter((w) => w.kind !== "baseline");
  const post = later.find((w) => w.kind === "post") ?? later[0]!;
  const comparison = later.find((w) => w.code === params.wave) ?? post;
  const current = currentVersion(data);
  const version = data.versions.find((v) => v.id === params.version && v.status !== "draft") ?? current;
  const from = isIsoDate(params.from) ? params.from : null;
  const to = isIsoDate(params.to) ? params.to : null;
  return {
    cohort,
    baseline,
    comparison,
    version,
    filters: {
      cohortId: cohort?.id ?? null,
      instrumentVersionId: version?.id ?? null,
      baselineWaveId: baseline.id,
      comparisonWaveId: comparison.id,
      period: { from, to },
    },
    params: {
      programme: data.programme.id,
      cohort: cohort?.id,
      wave: comparison.id === post.id ? undefined : comparison.code,
      version: version && version.id !== current?.id ? version.id : undefined,
      from: from ?? undefined,
      to: to ?? undefined,
    },
  };
}
