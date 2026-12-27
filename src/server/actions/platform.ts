"use server";

import { z } from "zod";
import { DataError, maybe, must } from "@/data/client";
import { organisationInput } from "@/domain/settings";
import { checked, email, oneOf, text, uuid } from "@/domain/validation";
import { newToken, sha256 } from "@/lib/tokens";
import type { MessageKey } from "@/i18n";
import { platformAction, UserError } from "../action";
import { env } from "../env";

const { name, default_language, participant_code_prefix } = organisationInput.shape;
const slug = z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "platform.slugRule" satisfies MessageKey));

export const createOrganisation = platformAction(
  "platform.create",
  z.object({ name, slug, default_language, participant_code_prefix, synthetic: checked }),
  async (input, { db }) => {
    try {
      must(
        await db.rpc("create_organisation", {
          p_name: input.name,
          p_slug: input.slug,
          p_language: input.default_language,
          p_code_prefix: input.participant_code_prefix,
          p_synthetic: input.synthetic,
        }),
      );
    } catch (error) {
      if (error instanceof DataError && error.code === "23505") throw new UserError("platform.slugTaken", "slug");
      throw error;
    }
    return { message: "platform.created", values: { name: input.name } };
  },
);

export const archiveOrganisation = platformAction(
  "platform.archive",
  z.object({ id: uuid, archived: oneOf(["yes", "no"]), name: text(160) }),
  async (input, { db }) => {
    maybe(await db.rpc("archive_organisation", { p_org: input.id, p_archived: input.archived === "yes" }));
    return { message: input.archived === "yes" ? "platform.archived" : "platform.restored", values: { name: input.name } };
  },
);

export const inviteAdministrator = platformAction("platform.invite", z.object({ organisation_id: uuid, email }), async (input, { db }) => {
  const token = newToken();
  must(await db.rpc("create_invitation", { p_org: input.organisation_id, p_email: input.email, p_role: "org_admin", p_token_hash: sha256(token) }));
  return { message: "members.created", data: { email: input.email, link: new URL(`/invite/${token}`, env().APP_URL).href } };
});

export const revokeAdministratorInvitation = platformAction("platform.revoke", z.object({ id: uuid }), async ({ id }, { db }) => {
  maybe(await db.rpc("revoke_invitation", { p_invitation: id }));
  return { message: "members.withdrawn" };
});

export const setAdministrator = platformAction(
  "platform.administrator",
  z.object({ organisation_id: uuid, user_id: uuid, status: oneOf(["active", "suspended"]), name: text(120) }),
  async (input, { db }) => {
    maybe(await db.rpc("set_member", { p_org: input.organisation_id, p_user: input.user_id, p_role: "org_admin", p_status: input.status }));
    return { message: "members.changed", values: { name: input.name } };
  },
);

export const setPlatformTwoStep = platformAction("platform.two-step", z.object({ must: oneOf(["yes", "no"]) }), async ({ must: rule }, { db }) => {
  maybe(await db.rpc("set_platform_two_step", { p_must: rule === "yes" }));
  return { message: rule === "yes" ? "platform.twoStep.made" : "platform.twoStep.stopped" };
});
