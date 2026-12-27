"use server";

import { z } from "zod";
import { maybe, must, type Db } from "@/data/client";
import { loadIndicators } from "@/data/measurement";
import { checked, isoDate, oneOf, optionalText, parseNumber, text, uuid } from "@/domain/validation";
import { MANAGERS, memberAction, STAFF, UserError } from "../action";
import { href } from "../programme";

const programmeOf = async (db: Db, orgId: string, enrolmentId: string) =>
  must(await db.from("enrolments").select("programme_id, cohort_id, participant_id").eq("organisation_id", orgId).eq("id", enrolmentId).single());

/** Back to the list of people still to do, or to the person's own page. */
function nextPage(kind: "assessments" | "outcomes", list: string | undefined, enrolment: { programme_id: string; cohort_id: string; participant_id: string }, wave: string): string {
  if (!list) return `/participants/${enrolment.participant_id}`;
  return href(`/${kind}/record`, { programme: enrolment.programme_id, cohort: list === "cohort" ? enrolment.cohort_id : undefined, wave });
}

const list = z.enum(["cohort", "programme"]).optional().catch(undefined);
const waveCode = z.string().regex(/^[a-z0-9]{2,20}$/);

export const saveAssessment = memberAction(
  "assessments.save",
  STAFF,
  z.object({
    enrolment_id: uuid,
    wave_id: uuid,
    wave: waveCode,
    version_id: uuid,
    assessed_on: isoDate,
    state: oneOf(["recorded", "declined", "missing"]),
    score: z.string().optional(),
    items: z.record(uuid, z.string()).default({}),
    reason: optionalText(500),
    intent: z.enum(["final", "draft"]).default("final"),
    list,
  }),
  async (input, { db, orgId }) => {
    const version = maybe(
      await db
        .from("instrument_versions")
        .select("scoring, score_min, score_max, instrument_items(id, value_min, value_max, is_required)")
        .eq("organisation_id", orgId)
        .eq("id", input.version_id)
        .maybeSingle(),
    );
    if (!version) throw new UserError("errors.db.instrument_not_found");
    const final = input.intent === "final";

    let score: number | null = null;
    const items: { item_id: string; state: string; value: number | null }[] = [];
    if (input.state === "recorded" && version.scoring === "direct") {
      const written = input.score?.trim() ?? "";
      if (written === "" && final) throw new UserError("errors.required", "score");
      if (written !== "") {
        score = parseNumber(written);
        if (score === null) throw new UserError("errors.numberExpected", "score");
        if (score < version.score_min || score > version.score_max) throw new UserError("errors.outOfRange", "score");
      }
    }
    if (input.state === "recorded" && version.scoring === "sum_of_items") {
      for (const item of version.instrument_items) {
        const written = input.items[item.id]?.trim() ?? "";
        const field = `items.${item.id}`;
        if (written === "declined" && !item.is_required) {
          items.push({ item_id: item.id, state: "declined", value: null });
          continue;
        }
        if (written === "") {
          if (item.is_required && final) throw new UserError("errors.db.required_items_missing", field);
          items.push({ item_id: item.id, state: "missing", value: null });
          continue;
        }
        const value = parseNumber(written);
        if (value === null) throw new UserError("errors.numberExpected", field);
        if (value < item.value_min || value > item.value_max) throw new UserError("errors.outOfRange", field);
        items.push({ item_id: item.id, state: "recorded", value });
      }
    }

    const enrolment = await programmeOf(db, orgId, input.enrolment_id);
    must(
      await db.rpc("save_assessment", {
        p_enrolment: input.enrolment_id,
        p_wave: input.wave_id,
        p_version: input.version_id,
        p_assessed_on: input.assessed_on,
        p_state: input.state,
        p_score: score ?? undefined,
        p_items: items,
        p_finalise: final,
        p_reason: input.reason ?? undefined,
      }),
    );
    return { message: final ? "assessments.saved" : "assessments.draftSaved", redirectTo: nextPage("assessments", input.list, enrolment, input.wave) };
  },
);

const month = z.string().regex(/^(\d{4}-(0[1-9]|1[0-2])-01)?$/, "errors.choose").default("");
const outcome = z.object({
  state: oneOf(["recorded", "missing", "declined"]),
  value: z.string().default(""),
  codes: z.array(z.string().max(60)).default([]),
  month,
  source: z.enum(["self_reported", "documented"], "errors.choose").optional(),
  note: optionalText(500),
});

export const saveOutcomes = memberAction(
  "outcomes.save",
  STAFF,
  z.object({ enrolment_id: uuid, wave_id: uuid, wave: waveCode, values: z.record(uuid, outcome).default({}), reason: optionalText(500), list }),
  async (input, { db, orgId }) => {
    const [indicators, enrolment, existing] = await Promise.all([
      loadIndicators(db, orgId),
      programmeOf(db, orgId, input.enrolment_id),
      db.from("outcome_records").select("indicator_id").eq("organisation_id", orgId).eq("enrolment_id", input.enrolment_id).eq("wave_id", input.wave_id).eq("is_current", true).then(must),
    ]);
    const saved = new Set(existing.map((r) => r.indicator_id));
    const values = [];
    for (const indicator of indicators) {
      const entry = input.values[indicator.id];
      if (!entry) continue;
      const field = (name: string) => `values.${indicator.id}.${name}`;
      const base = { indicator_id: indicator.id, state: entry.state, value: null as number | null, codes: null as string[] | null, reference_month: null as string | null, source: null as string | null, evidence_note: entry.note };
      if (entry.state !== "recorded") {
        values.push(base);
        continue;
      }
      const empty = indicator.value_type === "codes" ? entry.codes.length === 0 : entry.value.trim() === "";
      // Left blank and never saved: simply not asked yet.
      if (empty && !saved.has(indicator.id)) continue;
      if (empty) throw new UserError("errors.required", field(indicator.value_type === "codes" ? "codes" : "value"));
      if (indicator.value_type === "codes") {
        if (entry.codes.includes("none") && entry.codes.length > 1) throw new UserError("outcomes.noneWithOthers", field("codes"));
        base.codes = entry.codes;
      } else {
        base.value = parseNumber(entry.value);
        if (base.value === null) throw new UserError("errors.numberExpected", field("value"));
        if ((indicator.value_min !== null && base.value < indicator.value_min) || (indicator.value_max !== null && base.value > indicator.value_max)) {
          throw new UserError("errors.outOfRange", field("value"));
        }
        if (indicator.value_type === "count" && !Number.isInteger(base.value)) throw new UserError("errors.db.outcome_must_be_whole", field("value"));
      }
      if (indicator.needs_month && !entry.month) throw new UserError("errors.db.outcome_needs_month", field("month"));
      if (!entry.source) throw new UserError("errors.choose", field("source"));
      base.reference_month = indicator.needs_month ? entry.month : null;
      base.source = entry.source;
      values.push(base);
    }
    if (values.length === 0) throw new UserError("outcomes.nothingEntered");
    const count = must(await db.rpc("save_outcomes", { p_enrolment: input.enrolment_id, p_wave: input.wave_id, p_values: values, p_reason: input.reason ?? undefined }));
    return { message: count === 0 ? "outcomes.noChange" : "outcomes.saved", redirectTo: nextPage("outcomes", input.list, enrolment, input.wave) };
  },
);

const instrumentCode = z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase().replace(/[\s-]+/g, "_") : v), z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/, "errors.invalidCode"));
const longerText = (max: number) => text(max).refine((v) => v.length >= 3, "errors.tooShort");

export const createInstrument = memberAction(
  "instruments.create",
  MANAGERS,
  z.object({ code: instrumentCode, name_en: longerText(160), name_ms: longerText(160) }),
  async (input, { db, orgId }) => {
    const id = must(await db.rpc("create_instrument", { p_org: orgId, p_code: input.code, p_name_en: input.name_en, p_name_ms: input.name_ms }));
    const version = must(await db.from("instrument_versions").select("id").eq("instrument_id", id).single());
    return { message: "instruments.created", redirectTo: `/assessments/templates/${version.id}` };
  },
);

const number = z.preprocess((v) => parseNumber(v) ?? Number.NaN, z.number("errors.numberExpected").min(-10000, "errors.outOfRange").max(10000, "errors.outOfRange"));

export const saveVersion = memberAction(
  "instruments.save",
  MANAGERS,
  z.object({
    id: uuid,
    scoring: oneOf(["direct", "sum_of_items"]),
    direction: oneOf(["higher_is_better", "lower_is_better"]),
    score_min: z.string().default(""),
    score_max: z.string().default(""),
    unit_en: text(40),
    unit_ms: text(40),
    items: z.preprocess(
      (v) => (v && typeof v === "object" ? Object.values(v) : []),
      z.array(z.object({ text_en: longerText(1000), text_ms: longerText(1000), value_min: number, value_max: number, is_required: checked })).max(100),
    ),
  }),
  async (input, { db }) => {
    let [min, max] = [parseNumber(input.score_min) ?? 0, parseNumber(input.score_max) ?? 10];
    if (input.scoring === "direct") {
      if (parseNumber(input.score_min) === null) throw new UserError("errors.numberExpected", "score_min");
      if (parseNumber(input.score_max) === null) throw new UserError("errors.numberExpected", "score_max");
      if (max <= min) throw new UserError("instruments.maxAboveMin", "score_max");
    } else {
      const required = input.items.filter((i) => i.is_required);
      if (required.length === 0) throw new UserError("errors.db.instrument_needs_items");
      const wrong = input.items.findIndex((i) => i.value_max <= i.value_min);
      if (wrong >= 0) throw new UserError("instruments.maxAboveMin", `items.${wrong}.value_max`);
      min = required.reduce((total, i) => total + i.value_min, 0);
      max = required.reduce((total, i) => total + i.value_max, 0);
    }
    maybe(
      await db.rpc("save_instrument_version", {
        p_version: input.id,
        p_scoring: input.scoring,
        p_direction: input.direction,
        p_score_min: min,
        p_score_max: max,
        p_unit_en: input.unit_en,
        p_unit_ms: input.unit_ms,
        p_items: input.scoring === "sum_of_items" ? input.items : [],
      }),
    );
    return { message: "form.saved" };
  },
);

export const publishVersion = memberAction("instruments.publish", MANAGERS, z.object({ id: uuid }), async ({ id }, { db }) => {
  maybe(await db.rpc("publish_instrument_version", { p_version: id }));
  return { message: "instruments.published" };
});

export const newVersion = memberAction("instruments.version", MANAGERS, z.object({ instrument_id: uuid }), async ({ instrument_id }, { db }) => {
  const id = must(await db.rpc("new_instrument_version", { p_instrument: instrument_id }));
  return { message: "instruments.versionCreated", redirectTo: `/assessments/templates/${id}` };
});

export const retireVersion = memberAction("instruments.retire", MANAGERS, z.object({ id: uuid, retired: checked }), async ({ id, retired }, { db }) => {
  maybe(await db.rpc("retire_instrument_version", { p_version: id, p_retired: retired }));
  return { message: retired ? "instruments.retiredDone" : "instruments.published" };
});
