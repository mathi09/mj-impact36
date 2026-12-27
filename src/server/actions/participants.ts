"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { changed, DataError, maybe, must } from "@/data/client";
import { loadDistricts } from "@/data/participants";
import { malaysianDate } from "@/domain/dates";
import { AGE_BANDS, BUSINESS_SECTORS, BUSINESS_STAGES, CONSENT_PURPOSES, LANGUAGES, type ConsentPurpose } from "@/domain/options";
import { looksLikeIdentityNumber, normalisePhone } from "@/domain/person";
import { isoDate, oneOf, optionalIsoDate, optionalOneOf, optionalText, text, uuid } from "@/domain/validation";
import { seal } from "@/lib/sealed";
import { MANAGERS, memberAction, STAFF, UserError } from "../action";
import { env } from "../env";
import { href } from "../programme";
import { requireStaff } from "../session";

const notInFuture = isoDate.refine((v) => v <= malaysianDate(), "errors.db.date_in_future");

const phone = optionalText(30)
  .refine((v) => v === null || normalisePhone(v) !== null, "errors.invalidPhone")
  .transform((v) => (v === null ? null : normalisePhone(v)));

const fullName = text(120).refine((v) => v.length >= 2, "errors.required").refine((v) => !looksLikeIdentityNumber(v), "errors.looksLikeIdentity");
const reference = optionalText(40).refine((v) => !looksLikeIdentityNumber(v), "errors.looksLikeIdentity");

const about = {
  district: optionalText(80),
  age_band: optionalOneOf(AGE_BANDS),
  business_sector: optionalOneOf(BUSINESS_SECTORS),
  business_stage: optionalOneOf(BUSINESS_STAGES),
  preferred_language: optionalOneOf(LANGUAGES),
};

const answer = z.enum(["granted", "declined", "not_asked"]).catch("not_asked");
const consents = z.object(Object.fromEntries(CONSENT_PURPOSES.map((p) => [p, answer])) as Record<ConsentPurpose, typeof answer>);

const enrolment = {
  cohort_id: uuid,
  enrolled_on: notInFuture,
  consents,
  consent_date: optionalIsoDate.refine((v) => v === null || v <= malaysianDate(), "errors.db.date_in_future"),
  consent_method: oneOf(["written", "verbal", "digital"]),
};

/** The searched name goes into the address encrypted. Otherwise it would stay in logs and in the browser history. */
export async function searchParticipants(kept: Record<string, string | undefined>, form: FormData): Promise<void> {
  await requireStaff();
  const words = String(form.get("q") ?? "").trim().slice(0, 80);
  redirect(href("/participants", { ...kept, q: words && seal(words, env().SUPABASE_SECRET_KEY) }));
}

const given = (answers: z.output<typeof consents>) => Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== "not_asked"));

export interface MatchChoice {
  participantId: string;
  code: string;
  name: string;
  district: string | null;
  kind: "reference" | "phone_and_name" | "phone" | "name";
}
export interface EnrolResult {
  matches?: MatchChoice[];
  enrolled?: { participantId: string; name: string };
}

export const enrolParticipant = memberAction(
  "participant.enrol",
  MANAGERS,
  z.object({
    full_name: fullName,
    phone,
    registration_ref: reference,
    ...about,
    ...enrolment,
    /** Empty the first time. Then "new", or the ID of the record that is the same person. */
    existing: z.union([z.literal("new"), z.uuid()]).optional(),
  }),
  async (input, session): Promise<{ data: EnrolResult; message?: "participants.enrolled"; values?: { name: string } }> => {
    if (input.district && !(await loadDistricts(session.db, session.orgId)).includes(input.district)) throw new UserError("errors.choose", "district");

    const found = must(
      await session.db.rpc("find_participant_matches", {
        p_org: session.orgId,
        p_full_name: input.full_name,
        p_phone: input.phone ?? undefined,
        p_registration_ref: input.registration_ref ?? undefined,
      }),
    );
    const matches = found.map((m): MatchChoice => ({ participantId: m.participant_id, code: m.code, name: m.full_name, district: m.district, kind: m.match_kind as MatchChoice["kind"] }));
    // A reference belongs to one person only, so "different person" is not an answer to that match.
    const decided = input.existing === "new" ? !matches.some((m) => m.kind === "reference") : matches.some((m) => m.participantId === input.existing && m.kind !== "name");
    if (matches.length > 0 && !decided) return { data: { matches } };

    const [created] = must(
      await session.db.rpc("enrol_participant", {
        p_cohort: input.cohort_id,
        p_participant: input.existing && input.existing !== "new" ? input.existing : undefined,
        p_full_name: input.full_name,
        p_phone: input.phone ?? undefined,
        p_registration_ref: input.registration_ref ?? undefined,
        p_district: input.district ?? undefined,
        p_age_band: input.age_band ?? undefined,
        p_business_sector: input.business_sector ?? undefined,
        p_business_stage: input.business_stage ?? undefined,
        p_preferred_language: input.preferred_language ?? undefined,
        p_consents: given(input.consents),
        p_consent_date: input.consent_date ?? undefined,
        p_consent_method: input.consent_method,
        p_enrolled_on: input.enrolled_on,
      }),
    );
    return { data: { enrolled: { participantId: created!.participant_id, name: input.full_name } }, message: "participants.enrolled", values: { name: input.full_name } };
  },
);

/** Another programme for someone whose record is already open. Permissions belong to the person, so they are not asked again. */
export const enrolExisting = memberAction(
  "participant.enrol_existing",
  MANAGERS,
  z.object({ participant_id: uuid, cohort_id: uuid, enrolled_on: notInFuture }),
  async (input, session) => {
    must(await session.db.rpc("enrol_participant", { p_cohort: input.cohort_id, p_participant: input.participant_id, p_enrolled_on: input.enrolled_on }));
    return { message: "participants.enrolledAgain" };
  },
);

export const updateParticipant = memberAction(
  "participant.update",
  MANAGERS,
  z.object({ id: uuid, full_name: fullName, phone, registration_ref: reference, ...about }),
  async ({ id, full_name, registration_ref, phone: number, ...details }, session) => {
    const current = must(await session.db.from("participants").select("district").eq("organisation_id", session.orgId).eq("id", id).single());
    if (details.district && details.district !== current.district && !(await loadDistricts(session.db, session.orgId)).includes(details.district)) {
      throw new UserError("errors.choose", "district");
    }
    // First, because a reference that belongs to someone else stops the whole change.
    try {
      changed(await session.db.from("participant_identities").update({ full_name, registration_ref }).eq("organisation_id", session.orgId).eq("participant_id", id).select("participant_id"));
    } catch (error) {
      if (error instanceof DataError && error.code === "23505") throw new UserError("errors.db.reference_in_use", "registration_ref");
      throw error;
    }
    changed(await session.db.from("participants").update(details).eq("organisation_id", session.orgId).eq("id", id).select("id"));
    const stored = maybe(await session.db.from("participant_contacts").select("phone").eq("organisation_id", session.orgId).eq("participant_id", id).maybeSingle());
    if (number && !stored) maybe(await session.db.from("participant_contacts").insert({ participant_id: id, organisation_id: session.orgId, phone: number }));
    else if (number && stored?.phone !== number) {
      changed(await session.db.from("participant_contacts").update({ phone: number }).eq("organisation_id", session.orgId).eq("participant_id", id).select("participant_id"));
    } else if (!number && stored) {
      changed(await session.db.from("participant_contacts").delete().eq("organisation_id", session.orgId).eq("participant_id", id).select("participant_id"));
    }
    return { message: "participants.updated", redirectTo: `/participants/${id}` };
  },
);

export const recordConsent = memberAction(
  "participant.consent",
  STAFF,
  z.object({
    participant_id: uuid,
    purpose: oneOf(CONSENT_PURPOSES),
    status: oneOf(["granted", "declined", "withdrawn"]),
    recorded_on: notInFuture,
    method: oneOf(["written", "verbal", "digital"]),
    note: optionalText(500),
  }),
  async (input, session) => {
    maybe(
      await session.db.rpc("record_consent", {
        p_participant: input.participant_id,
        p_purpose: input.purpose,
        p_status: input.status,
        p_recorded_on: input.recorded_on,
        p_method: input.method,
        p_note: input.note ?? undefined,
      }),
    );
    return { message: "participants.consentSaved" };
  },
);

export const transferEnrolment = memberAction(
  "enrolment.transfer",
  MANAGERS,
  z.object({ enrolment_id: uuid, cohort_id: uuid, reason: text(500).refine((v) => v.length >= 3, "errors.db.reason_required") }),
  async (input, session) => {
    maybe(await session.db.rpc("transfer_enrolment", { p_enrolment: input.enrolment_id, p_to_cohort: input.cohort_id, p_reason: input.reason }));
    return { message: "participants.transferred" };
  },
);

export const changeEnrolmentStatus = memberAction(
  "enrolment.status",
  MANAGERS,
  z
    .object({ enrolment_id: uuid, status: oneOf(["active", "completed", "withdrawn", "void"]), on: notInFuture, reason: optionalText(500) })
    .refine((v) => v.reason !== null || v.status === "active" || v.status === "completed", { path: ["reason"], message: "errors.db.reason_required" }),
  async (input, session) => {
    maybe(await session.db.rpc("set_enrolment_status", { p_enrolment: input.enrolment_id, p_status: input.status, p_on: input.on, p_reason: input.reason ?? undefined }));
    return { message: "participants.statusChanged" };
  },
);
