"use server";

import { z } from "zod";
import { changed, DataError, maybe, must } from "@/data/client";
import { CONSENT_PURPOSES, ROLES } from "@/domain/options";
import { measureInput, measureNames, measureUnit, noticeInput, organisationInput, readChoices } from "@/domain/settings";
import { email, isoDate, oneOf, text, uuid } from "@/domain/validation";
import { ADMINS, memberAction, UserError } from "../action";
import { invite } from "../invitations";

export const saveOrganisation = memberAction("organisation.save", ADMINS, organisationInput, async (input, { db, orgId }) => {
  changed(await db.from("organisations").update(input).eq("id", orgId).select("id"));
  return { message: "form.saved" };
});

export const inviteMember = memberAction("members.invite", ADMINS, z.object({ email, role: oneOf(ROLES) }), async (input, session) => ({
  message: "members.created",
  data: await invite(session, { orgId: session.orgId, ...input }),
}));

export const revokeInvitation = memberAction("members.revoke", ADMINS, z.object({ id: uuid }), async ({ id }, { db }) => {
  maybe(await db.rpc("revoke_invitation", { p_invitation: id }));
  return { message: "members.withdrawn" };
});

export const setMember = memberAction(
  "members.change",
  ADMINS,
  z.object({ user_id: uuid, role: oneOf(ROLES), status: oneOf(["active", "suspended"]) }),
  async (input, { db, orgId }) => {
    maybe(await db.rpc("set_member", { p_org: orgId, p_user: input.user_id, p_role: input.role, p_status: input.status }));
    const profile = maybe(await db.from("profiles").select("full_name").eq("user_id", input.user_id).maybeSingle());
    return { message: "members.changed", values: { name: profile?.full_name ?? "" } };
  },
);

export const publishNotice = memberAction("notices.publish", ADMINS, z.object({ purpose: oneOf(CONSENT_PURPOSES), ...noticeInput }), async (input, { db, orgId }) => {
  const current = maybe(
    await db
      .from("consent_notices")
      .select("body_en, body_ms")
      .eq("organisation_id", orgId)
      .eq("purpose", input.purpose)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  if (current?.body_en === input.body_en && current.body_ms === input.body_ms) throw new UserError("notices.same");
  must(await db.rpc("publish_consent_notice", { p_org: orgId, p_purpose: input.purpose, p_body_en: input.body_en, p_body_ms: input.body_ms }));
  return { message: "notices.published" };
});

export const createMeasure = memberAction("measures.create", ADMINS, measureInput, async (input, { db, orgId }) => {
  let options: { code: string; en: string; ms: string }[] = [];
  if (input.type === "codes") {
    const read = readChoices(input.choices);
    if ("badLine" in read) throw new UserError("measures.choicesRule", "choices", { line: read.badLine });
    if (read.choices.length < 2) throw new UserError("measures.choicesMissing", "choices");
    options = read.choices;
  }
  try {
    must(
      await db.rpc("create_indicator", {
        p_org: orgId,
        p_code: input.code,
        p_label_en: input.label_en,
        p_label_ms: input.label_ms,
        p_type: input.type,
        p_unit: measureUnit(input),
        p_min: input.type === "codes" ? undefined : (input.min ?? undefined),
        p_max: input.type === "codes" ? undefined : (input.max ?? undefined),
        p_needs_month: input.type !== "codes" && input.needs_month,
        p_options: options.map((o) => ({ ...o })),
      }),
    );
  } catch (error) {
    if (error instanceof DataError && error.code === "23505") throw new UserError("measures.codeTaken", "code");
    throw error;
  }
  return { message: "measures.created", redirectTo: "/settings/measures" };
});

export const renameMeasure = memberAction("measures.rename", ADMINS, z.object({ id: uuid, ...measureNames }), async ({ id, ...names }, { db, orgId }) => {
  changed(await db.from("outcome_indicators").update(names).eq("organisation_id", orgId).eq("id", id).select("id"));
  return { message: "form.saved" };
});

export const switchMeasure = memberAction("measures.switch", ADMINS, z.object({ id: uuid, on: oneOf(["yes", "no"]) }), async ({ id, on }, { db, orgId }) => {
  changed(await db.from("outcome_indicators").update({ is_active: on === "yes" }).eq("organisation_id", orgId).eq("id", id).select("id"));
  return { message: on === "yes" ? "measures.switchedOn" : "measures.switchedOff" };
});

export const removePersonalDetails = memberAction("retention.remove", ADMINS, z.object({ id: uuid, reason: text(300) }), async ({ id, reason }, { db }) => {
  maybe(await db.rpc("anonymise_participant", { p_participant: id, p_reason: reason }));
  return { message: "retention.done" };
});

export const keepLonger = memberAction("retention.keep", ADMINS, z.object({ id: uuid, keep_until: isoDate, reason: text(300) }), async ({ id, keep_until, reason }, { db }, i18n) => {
  maybe(await db.rpc("set_retention_hold", { p_participant: id, p_until: keep_until, p_reason: reason }));
  return { message: "retention.keepDone", values: { date: i18n.date(keep_until) } };
});

export const endKeeping = memberAction("retention.end", ADMINS, z.object({ id: uuid }), async ({ id }, { db }) => {
  maybe(await db.rpc("end_retention_hold", { p_participant: id }));
  return { message: "retention.endDone" };
});
