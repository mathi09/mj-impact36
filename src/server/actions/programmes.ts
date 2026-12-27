"use server";

import { z } from "zod";
import { changed, maybe, must, type Db } from "@/data/client";
import { checked, endAfterStart, isoDate, oneOf, optionalCount, optionalText, optionalUuid, parseNumber, projectCode, text, uuid } from "@/domain/validation";
import { createI18n, type MessageKey } from "@/i18n";
import { ADMINS, MANAGERS, memberAction, UserError } from "../action";

const dates = { starts_on: isoDate, ends_on: isoDate };
const datesInOrder: [typeof endAfterStart, { path: string[]; message: MessageKey }] = [endAfterStart, { path: ["ends_on"], message: "errors.endBeforeStart" }];

const programmeFields = {
  code: projectCode,
  name: text(200).refine((v) => v.length >= 3, "errors.required"),
  objectives: optionalText(4000),
  location: optionalText(200),
  venue: optionalText(200),
  funder_name: optionalText(200),
  owner_id: uuid,
  target_enrolment: optionalCount,
  instrument_id: optionalUuid,
  ...dates,
};

/** An owner who is a programme manager must also be able to open the programme. */
async function giveOwnerAccess(db: Db, organisation_id: string, programme_id: string, user_id: string) {
  const owner = must(await db.from("memberships").select("role").eq("organisation_id", organisation_id).eq("user_id", user_id).single());
  if (owner.role !== "programme_manager") return;
  maybe(await db.from("programme_managers").upsert({ organisation_id, programme_id, user_id }, { onConflict: "programme_id,user_id", ignoreDuplicates: true }));
}

export const createProgramme = memberAction("programme.create", ADMINS, z.object(programmeFields).refine(...datesInOrder), async (input, session) => {
  const { id } = must(await session.db.from("programmes").insert({ ...input, organisation_id: session.orgId }).select("id").single());
  await giveOwnerAccess(session.db, session.orgId, id, input.owner_id);
  return { message: "programmes.created", redirectTo: `/programmes/${id}` };
});

export const updateProgramme = memberAction(
  "programme.update",
  MANAGERS,
  z.object({ id: uuid, ...programmeFields }).refine(...datesInOrder),
  async ({ id, ...input }, session) => {
    changed(await session.db.from("programmes").update(input).eq("organisation_id", session.orgId).eq("id", id).select("id"));
    if (session.role === "org_admin") await giveOwnerAccess(session.db, session.orgId, id, input.owner_id);
    return { message: "programmes.updated", redirectTo: `/programmes/${id}` };
  },
);

const archiveInput = z.object({ id: uuid, archived: checked });
const archivedAt = (archived: boolean) => ({ archived_at: archived ? new Date().toISOString() : null });

export const archiveProgramme = memberAction("programme.archive", MANAGERS, archiveInput, async ({ id, archived }, session) => {
  changed(await session.db.from("programmes").update(archivedAt(archived)).eq("organisation_id", session.orgId).eq("id", id).select("id"));
  return { message: archived ? "programmes.archivedDone" : "programmes.restored" };
});

export const archiveCohort = memberAction("cohort.archive", MANAGERS, archiveInput, async ({ id, archived }, session) => {
  changed(await session.db.from("cohorts").update(archivedAt(archived)).eq("organisation_id", session.orgId).eq("id", id).select("id"));
  return { message: archived ? "programmes.archivedDone" : "programmes.restored" };
});

export const saveCohort = memberAction(
  "cohort.save",
  MANAGERS,
  z
    .object({
      id: optionalUuid,
      programme_id: uuid,
      code: projectCode,
      name: text(120),
      venue: optionalText(200),
      target_enrolment: optionalCount,
      ...dates,
    })
    .refine(...datesInOrder),
  async ({ id, programme_id, ...input }, session) => {
    if (id) {
      changed(await session.db.from("cohorts").update(input).eq("organisation_id", session.orgId).eq("programme_id", programme_id).eq("id", id).select("id"));
    } else {
      must(await session.db.from("cohorts").insert({ ...input, programme_id, organisation_id: session.orgId }).select("id").single());
    }
    return { message: "programmes.cohortSaved" };
  },
);

const coachInput = z.object({ cohort_id: uuid, user_id: uuid });

export const assignCoach = memberAction("cohort.assign_coach", MANAGERS, coachInput, async (input, session) => {
  maybe(await session.db.from("cohort_coaches").insert({ ...input, organisation_id: session.orgId }));
  return { message: "programmes.assigned" };
});

export const unassignCoach = memberAction("cohort.unassign_coach", MANAGERS, coachInput, async (input, session) => {
  changed(await session.db.from("cohort_coaches").delete().eq("organisation_id", session.orgId).match(input).select("user_id"));
  return { message: "programmes.unassigned" };
});

const managerInput = z.object({ programme_id: uuid, user_id: uuid });

export const addManager = memberAction("programme.add_manager", ADMINS, managerInput, async (input, session) => {
  maybe(await session.db.from("programme_managers").insert({ ...input, organisation_id: session.orgId }));
  return { message: "programmes.assigned" };
});

export const removeManager = memberAction("programme.remove_manager", ADMINS, managerInput, async (input, session) => {
  changed(await session.db.from("programme_managers").delete().eq("organisation_id", session.orgId).match(input).select("user_id"));
  return { message: "programmes.unassigned" };
});

export const addWave = memberAction(
  "programme.add_wave",
  MANAGERS,
  z.object({ programme_id: uuid, days: z.preprocess((v) => parseNumber(v) ?? Number.NaN, z.number("errors.wholeNumber").int("errors.wholeNumber").min(1, "errors.wholeNumber").max(730, "errors.outOfRange")) }),
  async ({ programme_id, days }, session) => {
    // The code always equals the number of days, so an export cannot mislabel a wave.
    const label = (language: "en" | "ms") => createI18n(language).t("programmes.waveLabel", { n: days });
    must(
      await session.db
        .from("programme_waves")
        .insert({ organisation_id: session.orgId, programme_id, code: `fu${days}`, kind: "follow_up", day_offset: days, label_en: label("en"), label_ms: label("ms"), position: days + 1 })
        .select("id")
        .single(),
    );
    return { message: "programmes.waveAdded" };
  },
);

export const setWaveUse = memberAction("programme.set_wave", MANAGERS, z.object({ id: uuid, is_active: checked }), async ({ id, is_active }, session) => {
  changed(await session.db.from("programme_waves").update({ is_active }).eq("organisation_id", session.orgId).eq("kind", "follow_up").eq("id", id).select("id"));
  return { message: "form.saved" };
});

const percentOrEmpty = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v === undefined ? null : (parseNumber(v) ?? Number.NaN)),
  z.number("errors.numberExpected").min(0, "errors.outOfRange").max(100, "errors.outOfRange").nullable(),
);

export const addTarget = memberAction(
  "programme.add_target",
  MANAGERS,
  z.object({
    programme_id: uuid,
    measure: oneOf(["relative_gain", "score_gain"]),
    operator: oneOf(["more_than", "at_least"]),
    threshold: z.preprocess((v) => parseNumber(v) ?? Number.NaN, z.number("errors.numberExpected").min(0, "errors.outOfRange").max(10000, "errors.outOfRange")),
    goal_share: percentOrEmpty,
  }),
  async (input, session) => {
    const existing = must(
      await session.db.from("programme_targets").select("measure, operator, threshold, position").eq("organisation_id", session.orgId).eq("programme_id", input.programme_id),
    );
    if (existing.some((t) => t.measure === input.measure && t.operator === input.operator && t.threshold === input.threshold)) {
      throw new UserError("programmes.targetExists", "threshold");
    }
    const key: MessageKey = `programmes.targetText_${input.measure}_${input.operator}`;
    const label = (language: "en" | "ms") => {
      const i18n = createI18n(language);
      return i18n.t(key, { value: i18n.number(input.threshold, 3, { trim: true }) });
    };
    must(
      await session.db
        .from("programme_targets")
        .insert({ ...input, organisation_id: session.orgId, label_en: label("en"), label_ms: label("ms"), position: Math.max(0, ...existing.map((t) => t.position)) + 1 })
        .select("id")
        .single(),
    );
    return { message: "programmes.targetSaved" };
  },
);

export const removeTarget = memberAction("programme.remove_target", MANAGERS, z.object({ id: uuid }), async ({ id }, session) => {
  changed(await session.db.from("programme_targets").delete().eq("organisation_id", session.orgId).eq("id", id).select("id"));
  return { message: "form.removed" };
});
