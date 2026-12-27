/**
 * Builds the demonstration through the same database functions the application
 * uses, signed in as each fictional person. Dates count from the day it runs.
 */
import pg from "pg";
import { maybe, must, type Db } from "../../src/data/client";
import { liveReport, loadReport, storeApproval } from "../../src/data/reports";
import { addDays, malaysianDate, monthStart } from "../../src/domain/dates";
import { addExistingMember, addMember, createPlatformAdmin, privileged, setting, signIn } from "../lib/local";
import {
  ACCOUNTS,
  CHALLENGES_A,
  COHORT_A,
  COHORT_B,
  CONFIDENCE_A,
  EARLIER,
  EARLIER_VALUES,
  PRACTICES_A,
  PROFIT_A,
  PROFIT_B,
  SALES_A,
  SALES_B,
  type DemoPerson,
} from "./data";

export interface DemoResult {
  organisationId: string;
  programmeId: string;
  cohortA: string;
  cohortB: string;
  otherOrganisationId: string;
  otherProgrammeId: string;
  users: Record<keyof typeof ACCOUNTS, string>;
}

const step = (text: string) => console.log(`  ${text}`);

interface EnrolmentRef {
  person: DemoPerson;
  enrolmentId: string;
  participantId: string;
}

async function enrolAll(db: Db, cohortId: string, people: DemoPerson[], on: string, phoneFrom: number): Promise<EnrolmentRef[]> {
  const out: EnrolmentRef[] = [];
  for (const [index, person] of people.entries()) {
    const [row] = must(
      await db.rpc("enrol_participant", {
        p_cohort: cohortId,
        p_full_name: person.name,
        p_phone: `+6012000${String(phoneFrom + index).padStart(4, "0")}`,
        p_district: person.district,
        p_age_band: person.age,
        p_business_sector: person.sector,
        p_business_stage: person.stage,
        p_preferred_language: person.language ?? "ms",
        p_consents: {
          programme_monitoring: "granted",
          future_contact: person.contact ?? "granted",
          research_use: person.research ?? "granted",
          identifiable_stories: index % 4 === 0 ? "granted" : "declined",
          photographs: index % 3 === 0 ? "declined" : "granted",
        },
        p_consent_date: on,
        p_enrolled_on: on,
      }),
    );
    out.push({ person, enrolmentId: row!.enrolment_id, participantId: row!.participant_id });
  }
  return out;
}

async function waves(db: Db, programmeId: string): Promise<Record<string, string>> {
  const rows = must(await db.from("programme_waves").select("id, code").eq("programme_id", programmeId));
  return Object.fromEntries(rows.map((w) => [w.code, w.id]));
}

async function score(db: Db, enrolmentId: string, wave: string, version: string, on: string, value: number | "declined") {
  must(
    await db.rpc("save_assessment", {
      p_enrolment: enrolmentId,
      p_wave: wave,
      p_version: version,
      p_assessed_on: on,
      p_state: value === "declined" ? "declined" : "recorded",
      p_score: value === "declined" ? undefined : value,
    }),
  );
}

async function attend(db: Db, sessionId: string, marks: Record<string, string>) {
  must(
    await db.rpc("mark_attendance", {
      p_session: sessionId,
      p_marks: Object.entries(marks).map(([enrolment_id, status]) => ({ enrolment_id, status })),
    }),
  );
}

export async function buildDemo(password: string): Promise<DemoResult> {
  const today = malaysianDate();
  const day = (offset: number) => addDays(today, offset);
  const users = {} as Record<keyof typeof ACCOUNTS, string>;

  step("Platform administrator and two fictional organisations");
  users.platform = await createPlatformAdmin(ACCOUNTS.platform, password);
  const platform = await signIn(ACCOUNTS.platform.email, password);
  const orgId = must(
    await platform.rpc("create_organisation", {
      p_name: "Yayasan Contoh Seri Padi",
      p_slug: "seri-padi",
      p_language: "en",
      p_code_prefix: "SP",
      p_synthetic: true,
    }),
  );
  const otherOrg = must(
    await platform.rpc("create_organisation", {
      p_name: "Pusat Latihan Contoh Bayu",
      p_slug: "bayu",
      p_language: "ms",
      p_code_prefix: "BY",
      p_synthetic: true,
    }),
  );

  step("People and roles, through invitations");
  users.admin = await addMember(platform, orgId, "org_admin", ACCOUNTS.admin, password);
  users.otherAdmin = await addMember(platform, otherOrg, "org_admin", ACCOUNTS.otherAdmin, password);
  const admin = await signIn(ACCOUNTS.admin.email, password);
  // Shows what the record of readers looks like. A new organisation starts without it.
  must(await admin.from("organisations").update({ record_reading: true }).eq("id", orgId).select("id"));
  users.manager = await addMember(admin, orgId, "programme_manager", ACCOUNTS.manager, password);
  users.coachA = await addMember(admin, orgId, "coach", ACCOUNTS.coachA, password);
  users.coachB = await addMember(admin, orgId, "coach", ACCOUNTS.coachB, password);
  users.funder = await addMember(admin, orgId, "viewer", ACCOUNTS.funder, password);

  step("Programme, two cohorts, targets and assignments");
  const instrument = must(await admin.from("instruments").select("id, instrument_versions(id)").eq("organisation_id", orgId).eq("code", "KNOWLEDGE").single());
  const version = instrument.instrument_versions[0]!.id;
  const programme = must(
    await admin
      .from("programmes")
      .insert({
        organisation_id: orgId,
        code: "KDEP",
        name: "Kedah Digital Enterprise Pilot",
        objectives:
          "Help women microentrepreneurs in Kedah sell online. The course covers product photographs, social media posts, online payments and simple business records.",
        location: "Kedah",
        venue: "Dewan Contoh Seri Padi, Alor Setar",
        funder_name: "Tabung Komuniti Contoh",
        starts_on: day(-60),
        ends_on: day(150),
        owner_id: users.manager,
        target_enrolment: 24,
        instrument_id: instrument.id,
      })
      .select("id")
      .single(),
  );
  must(await admin.from("programme_managers").insert({ organisation_id: orgId, programme_id: programme.id, user_id: users.manager }).select());
  must(
    await admin
      .from("programme_targets")
      .insert([
        {
          organisation_id: orgId,
          programme_id: programme.id,
          label_en: "Score improved by more than 50%",
          label_ms: "Skor meningkat melebihi 50%",
          measure: "relative_gain",
          operator: "more_than",
          threshold: 50,
          goal_share: 80,
          position: 1,
        },
        {
          organisation_id: orgId,
          programme_id: programme.id,
          label_en: "Score improved by at least 50%",
          label_ms: "Skor meningkat sekurang-kurangnya 50%",
          measure: "relative_gain",
          operator: "at_least",
          threshold: 50,
          goal_share: null,
          position: 2,
        },
      ])
      .select(),
  );

  const manager = await signIn(ACCOUNTS.manager.email, password);
  const cohortRows = must(
    await manager
      .from("cohorts")
      .insert([
        { organisation_id: orgId, programme_id: programme.id, code: "KDEP-A", name: "Alor Setar group", venue: "Dewan Contoh Seri Padi, Alor Setar", starts_on: day(-47), ends_on: day(-45), target_enrolment: 12 },
        { organisation_id: orgId, programme_id: programme.id, code: "KDEP-B", name: "Sungai Petani group", venue: "Pusat Komuniti Contoh, Sungai Petani", starts_on: day(-22), ends_on: day(-20), target_enrolment: 12 },
      ])
      .select("id, code"),
  );
  const cohortA = cohortRows.find((c) => c.code === "KDEP-A")!.id;
  const cohortB = cohortRows.find((c) => c.code === "KDEP-B")!.id;
  must(
    await manager
      .from("cohort_coaches")
      .insert([
        { organisation_id: orgId, cohort_id: cohortA, user_id: users.coachA },
        { organisation_id: orgId, cohort_id: cohortB, user_id: users.coachB },
      ])
      .select(),
  );

  step("24 fictional participants with their permissions");
  const a = await enrolAll(manager, cohortA, COHORT_A, day(-55), 1);
  const b = await enrolAll(manager, cohortB, COHORT_B, day(-30), 101);
  const w = await waves(manager, programme.id);
  const coachA = await signIn(ACCOUNTS.coachA.email, password);
  const coachB = await signIn(ACCOUNTS.coachB.email, password);

  step("Training sessions and attendance");
  const topics = ["Your shop on social media", "Product photographs and short videos", "Online payments and simple records"];
  const training = async (cohortId: string, first: number, venue: string, facilitator: string) => {
    const ids: string[] = [];
    for (const [i, title] of topics.entries()) {
      ids.push(
        must(
          await manager.rpc("create_session", {
            p_cohort: cohortId,
            p_kind: "training",
            p_title: title,
            p_session_date: day(first + i),
            p_objectives: ["Set up a business page and plan a week of posts.", "Take clear product photographs with a phone.", "Accept an online payment and record the sale."][i],
            p_facilitator: facilitator,
            p_starts_at: "09:00",
            p_ends_at: "13:00",
            p_venue: venue,
          }),
        ),
      );
    }
    return ids;
  };
  const sessionsA = await training(cohortA, -47, "Dewan Contoh Seri Padi, Alor Setar", users.coachA);
  const sessionsB = await training(cohortB, -22, "Pusat Komuniti Contoh, Sungai Petani", users.coachB);
  const mark = (refs: EnrolmentRef[], exceptions: Record<number, string>) =>
    Object.fromEntries(refs.map((r, i) => [r.enrolmentId, exceptions[i] ?? "present"]));
  // The eleventh person of A came on the first day only. The twelfth missed that day.
  await attend(coachA, sessionsA[0]!, mark(a, { 11: "absent" }));
  await attend(coachA, sessionsA[1]!, mark(a, { 3: "excused", 10: "absent" }));
  await attend(coachA, sessionsA[2]!, mark(a, { 7: "excused", 10: "absent" }));
  // The twelfth person of B never came. One mark was left out on the last day.
  await attend(coachB, sessionsB[0]!, mark(b, { 11: "absent" }));
  await attend(coachB, sessionsB[1]!, mark(b, { 4: "excused", 10: "absent", 11: "absent" }));
  await attend(coachB, sessionsB[2]!, mark(b, { 10: "excused", 11: "unmarked" }));

  step("Assessments before and after training, and after 30 days");
  for (const [refs, db, start] of [
    [a, coachA, -47],
    [b, coachB, -22],
  ] as const) {
    for (const { person, enrolmentId } of refs) {
      if (person.pre !== null) await score(db, enrolmentId, w.baseline!, version, day(start), person.pre);
      if (person.post !== null) await score(db, enrolmentId, w.post!, version, day(start + 2), person.post);
      if (person.later !== undefined) await score(db, enrolmentId, w.fu30!, version, day(-14), person.later);
    }
  }

  step("Business outcomes, with losses, zeros, refusals and gaps kept apart");
  const indicators = Object.fromEntries(must(await manager.from("outcome_indicators").select("id, code").eq("organisation_id", orgId)).map((i) => [i.code, i.id]));
  type Value = number | string[] | "declined" | "missing" | null | undefined;
  const entry = (code: string, value: Value, month: string | null, documented = false) => ({
    indicator_id: indicators[code]!,
    state: value === "declined" || value === "missing" ? value : "recorded",
    value: typeof value === "number" ? value : null,
    codes: Array.isArray(value) ? value : null,
    reference_month: month,
    source: value === "missing" || value === "declined" ? null : documented ? "documented" : "self_reported",
    evidence_note: documented ? "Sales book seen during the visit" : null,
  });
  const saveOutcomes = async (db: Db, enrolmentId: string, wave: string, askedOn: string, items: [string, Value, string | null, boolean?][]) => {
    const values = items.filter(([, value]) => value !== null && value !== undefined).map(([code, value, month, doc]) => ({ ...entry(code, value, month, doc), asked_on: askedOn }));
    if (values.length) must(await db.rpc("save_outcomes", { p_enrolment: enrolmentId, p_wave: wave, p_values: values }));
  };
  const lastMonth = monthStart(today, -1);
  for (const [i, { enrolmentId }] of a.entries()) {
    const before = monthStart(day(-47), -1);
    const documented = i === 2 || i === 6;
    await saveOutcomes(coachA, enrolmentId, w.baseline!, day(-47), [
      ["monthly_sales", SALES_A[i]![0], before, documented],
      ["monthly_net_profit", PROFIT_A[i]![0], before, documented],
      ["digital_practices", PRACTICES_A[i]![0], null],
      ["confidence", CONFIDENCE_A[i]![0], null],
      ["business_challenges", CHALLENGES_A[i]![0], null],
    ]);
    await saveOutcomes(coachA, enrolmentId, w.fu30!, day(-14), [
      ["monthly_sales", SALES_A[i]![1], lastMonth, documented],
      ["monthly_net_profit", PROFIT_A[i]![1], lastMonth, documented],
      ["digital_practices", PRACTICES_A[i]![1], null],
      ["confidence", CONFIDENCE_A[i]![1], null],
      ["business_challenges", CHALLENGES_A[i]![1], null],
    ]);
  }
  for (const [i, { enrolmentId }] of b.entries()) {
    const before = monthStart(day(-22), -1);
    await saveOutcomes(coachB, enrolmentId, w.baseline!, day(-22), [
      ["monthly_sales", SALES_B[i], before],
      ["monthly_net_profit", PROFIT_B[i], before],
      ["digital_practices", i < 11 ? (i * 2) % 5 : null, null],
    ]);
  }

  step("Coaching sessions and agreed actions");
  const coaching = async (db: Db, cohort: string, title: string, on: number, facilitator: string, more: { people?: string[]; online?: boolean; objectives: string; venue?: string }) =>
    must(
      await db.rpc("create_session", {
        p_cohort: cohort,
        p_kind: "coaching",
        p_title: title,
        p_session_date: day(on),
        p_format: more.people ? "individual" : "group",
        p_objectives: more.objectives,
        p_facilitator: facilitator,
        p_starts_at: "10:00",
        p_ends_at: more.people ? "11:00" : "12:00",
        p_mode: more.online ? "online" : "in_person",
        p_online_link: more.online ? "https://meet.example/kdep" : undefined,
        p_venue: more.online ? undefined : more.venue,
        p_enrolments: more.people,
      }),
    );

  const group1 = await coaching(coachA, cohortA, "Group coaching: first posts", -14, users.coachA, { objectives: "Review the first week of posts and choose one thing to change.", venue: "Dewan Contoh Seri Padi, Alor Setar" });
  await attend(coachA, group1, mark(a, { 3: "absent", 10: "absent", 11: "excused" }));
  maybe(
    await coachA.rpc("save_coaching_summary", {
      p_session: group1,
      p_summary: "The group compared replies to posts with prices and posts without prices. Posts that showed the price and a delivery area received more questions from buyers. Each person agreed one change to try before the next visit.",
      p_submit: true,
    }),
  );
  const visit = await coaching(coachA, cohortA, "Home visit: prices and records", -1, users.coachA, { people: [a[1]!.enrolmentId], objectives: "Check the price list and the sales book.", venue: "Participant's stall" });
  await attend(coachA, visit, { [a[1]!.enrolmentId]: "present" });
  const groupB = await coaching(coachB, cohortB, "Group coaching: product photographs", -6, users.coachB, { objectives: "Improve one product photograph each.", venue: "Pusat Komuniti Contoh, Sungai Petani" });
  await attend(coachB, groupB, mark(b, { 5: "absent", 11: "absent" }));
  await coaching(coachA, cohortA, "Phone coaching: online payments", 0, users.coachA, { people: [a[4]!.enrolmentId], online: true, objectives: "Set up a payment link." });
  await coaching(coachB, cohortB, "Group coaching: first week of posts", 5, users.coachB, { objectives: "Plan seven posts and agree who will check them.", venue: "Pusat Komuniti Contoh, Sungai Petani" });
  await coaching(coachA, cohortA, "Group coaching: delivery and packaging", 6, users.coachA, { objectives: "Compare delivery costs and choose packaging.", venue: "Dewan Contoh Seri Padi, Alor Setar" });

  must(
    await coachA
      .from("coaching_notes")
      .insert({ organisation_id: orgId, programme_id: programme.id, session_id: group1, enrolment_id: a[0]!.enrolmentId, note: "Prefers a call after evening prayers. Would like help with writing captions." })
      .select(),
  );

  const action = async (db: Db, ref: EnrolmentRef, challenge: string, agreed: string, due: number, more: { session?: string; responsible?: "participant" | "coach" | "organisation"; assignee?: string } = {}) =>
    must(
      await db.rpc("create_follow_up", {
        p_enrolment: ref.enrolmentId,
        p_challenge: challenge,
        p_action: agreed,
        p_due_on: day(due),
        p_responsible: more.responsible ?? "participant",
        p_session: more.session,
        p_assigned_to: more.assignee,
      }),
    );
  // Due yesterday, today and next week, as seen by each coach.
  await action(coachA, a[1]!, "Prices are set by guesswork", "List the cost of each product and set one price", -1, { session: visit });
  await action(coachB, b[1]!, "Few customers outside the village", "Post in two community groups and record the replies", -1, { session: groupB });
  const late = await action(coachA, a[2]!, "Orders are lost in chat messages", "Write every order in one notebook page a day", -4, { session: group1 });
  maybe(await coachA.rpc("update_follow_up", { p_follow_up: late, p_status: "in_progress", p_progress: "Notebook started. Four days recorded so far." }));
  await action(coachA, a[4]!, "Customers ask to pay online", "Open a payment link and test it with one customer", 0);
  await action(coachB, b[6]!, "Photographs are too dark", "Retake three product photographs beside a window", 0, { session: groupB });
  await action(coachA, a[5]!, "Not enough time to post", "Prepare three posts in one sitting", 3, { session: group1 });
  await action(coachA, a[8]!, "No records of sales", "Record sales for one full week", 5, { session: group1 });
  await action(coachB, b[3]!, "Unsure how to describe sizes", "Write a size guide and add it to the page", 6, { session: groupB });
  await action(coachB, b[8]!, "Delivery cost is unclear", "Ask two couriers for a price list", 7, { session: groupB, responsible: "coach" });
  await action(manager, a[10]!, "Missed two training days", "Offer a place in the next course", 10, { responsible: "organisation", assignee: users.manager });

  const first = await action(coachA, a[0]!, "Buyers do not see the price", "Add the price to every new post", -7, { session: group1 });
  must(
    await coachA.rpc("update_follow_up", {
      p_follow_up: first,
      p_status: "completed",
      p_result: "Price added to eight posts. Three buyers ordered without asking for the price first.",
      p_evidence_ref: "Screenshots shown on the participant's phone",
      p_next_action: "Add the delivery area to every new post",
      p_next_due_on: day(4),
    }),
  );
  const second = await action(coachB, b[0]!, "Page has no contact number", "Add a business phone number to the page", -3, { session: groupB });
  maybe(await coachB.rpc("update_follow_up", { p_follow_up: second, p_status: "completed", p_result: "Number added and tested with a call." }));

  const moveOutcomes = "update public.outcome_records set recorded_at = $1 where wave_id = $2 and enrolment_id = any ($3)";
  const moveCompletion = "update public.follow_ups set completed_at = $1 where id = $2";
  const ids = (refs: EnrolmentRef[]) => refs.map((r) => r.enrolmentId);
  await dateRecords([
    [moveOutcomes, [`${day(-47)}T11:00:00+08:00`, w.baseline, ids(a)]],
    [moveOutcomes, [`${day(-22)}T11:00:00+08:00`, w.baseline, ids(b)]],
    [moveOutcomes, [`${day(-14)}T11:00:00+08:00`, w.fu30, ids(a)]],
    // An action was agreed in its session. The others were agreed a week ago.
    [
      `update public.follow_ups f
          set created_at = (coalesce((select s.session_date from public.sessions s where s.id = f.session_id and f.previous_id is null), $2::date) + time '10:00') at time zone 'Asia/Kuala_Lumpur'
        where f.organisation_id = $1`,
      [orgId, day(-7)],
    ],
    [moveCompletion, [`${day(-7)}T16:00:00+08:00`, first]],
    [moveCompletion, [`${day(-3)}T16:00:00+08:00`, second]],
  ]);

  step("A finished course of the year before, for the comparison");
  await buildEarlier({ orgId, instrument: instrument.id, version, indicators, managerId: users.manager }, admin, manager, day);

  step("Reports: one approved and shared, one draft in Malay");
  await buildReports(orgId, programme.id, password, users);

  step("Second organisation, with separate people and records");
  const other = await buildOther(otherOrg, password, users, day);

  return {
    organisationId: orgId,
    programmeId: programme.id,
    cohortA,
    cohortB,
    otherOrganisationId: otherOrg,
    otherProgrammeId: other,
    users,
  };
}

/**
 * Everything above was typed in a moment ago. This gives records the day on
 * which they would have been made, so a timeline reads correctly. Only the
 * owner of this disposable database can do that, because the application never
 * changes a stored outcome. The change history is left alone.
 */
async function dateRecords(changes: [sql: string, values: unknown[]][]): Promise<void> {
  const owner = new pg.Client({ connectionString: setting("DATABASE_URL") });
  const tables = ["outcome_records", "follow_ups"];
  await owner.connect();
  try {
    await owner.query("begin");
    for (const table of tables) await owner.query(`alter table public.${table} disable trigger user`);
    for (const [sql, values] of changes) await owner.query(sql, values);
    for (const table of tables) await owner.query(`alter table public.${table} enable trigger user`);
    await owner.query("commit");
  } finally {
    await owner.end();
  }
}

/** An approved report for the funder and a draft in Malay, through the same steps as in the application. */
async function buildReports(orgId: string, programmeId: string, password: string, users: DemoResult["users"]): Promise<void> {
  const [manager, admin] = await Promise.all([signIn(ACCOUNTS.manager.email, password), signIn(ACCOUNTS.admin.email, password)]);
  const w = await waves(manager, programmeId);
  const version = must(await manager.from("instrument_versions").select("id, instruments!inner(code)").eq("organisation_id", orgId).eq("instruments.code", "KNOWLEDGE").eq("status", "published").single());
  const shared = { organisation_id: orgId, programme_id: programmeId, instrument_version_id: version.id, baseline_wave_id: w.baseline!, comparison_wave_id: w.post! };
  const [report] = must(
    await manager
      .from("reports")
      .insert([
        {
          ...shared,
          title: "Kedah Digital Enterprise Pilot: results report",
          language: "en" as const,
          next_steps: "Finish the 30-day calls for the Alor Setar group.\nHold one more class on product photographs for both groups.",
          limitations: "There is no comparison group of people who did not attend the course.",
        },
        {
          ...shared,
          title: "Kedah Digital Enterprise Pilot: laporan keputusan",
          language: "ms" as const,
          next_steps: "Selesaikan panggilan 30 hari bagi kumpulan Alor Setar.\nAdakan satu lagi kelas gambar produk bagi kedua-dua kumpulan.",
          limitations: "Tiada kumpulan perbandingan yang tidak mengikuti kursus ini.",
        },
      ])
      .select("id, language"),
  ).filter((r) => r.language === "en");
  maybe(await manager.rpc("submit_report", { p_report: report!.id }));
  const organisation = must(await admin.from("organisations").select("name, is_synthetic, min_group_size").eq("id", orgId).single());
  const submitted = (await loadReport(admin, orgId, report!.id))!;
  const live = await liveReport(admin, orgId, { name: organisation.name, isSynthetic: organisation.is_synthetic, minGroupSize: organisation.min_group_size }, submitted);
  await storeApproval(privileged(), report!.id, users.admin, live);
  maybe(await admin.rpc("share_report", { p_report: report!.id, p_viewer: users.funder }));
}

/** Ten people of the year before. The programme is archived, as a finished one would be. */
async function buildEarlier(
  org: { orgId: string; instrument: string; version: string; indicators: Record<string, string>; managerId: string },
  admin: Db,
  manager: Db,
  day: (offset: number) => string,
): Promise<void> {
  const { orgId, version } = org;
  const programme = must(
    await admin
      .from("programmes")
      .insert({
        organisation_id: orgId,
        code: "KDSC",
        name: "Kedah Digital Starter Course",
        objectives: "A two-day course on product photographs and social media posts, held before the Kedah Digital Enterprise Pilot.",
        location: "Kedah",
        venue: "Pusat Komuniti Contoh, Jitra",
        funder_name: "Tabung Komuniti Contoh",
        starts_on: day(-430),
        ends_on: day(-340),
        owner_id: org.managerId,
        target_enrolment: 10,
        instrument_id: org.instrument,
      })
      .select("id")
      .single(),
  );
  must(await admin.from("programme_managers").insert({ organisation_id: orgId, programme_id: programme.id, user_id: org.managerId }).select());
  const cohort = must(
    await manager
      .from("cohorts")
      .insert({ organisation_id: orgId, programme_id: programme.id, code: "KDSC-1", name: "Jitra group", venue: "Pusat Komuniti Contoh, Jitra", starts_on: day(-410), ends_on: day(-409), target_enrolment: 10 })
      .select("id")
      .single(),
  );
  const refs = await enrolAll(manager, cohort.id, EARLIER, day(-420), 301);
  const w = await waves(manager, programme.id);
  for (const [i, title] of ["Product photographs", "Social media posts"].entries()) {
    const session = must(
      await manager.rpc("create_session", {
        p_cohort: cohort.id,
        p_kind: "training",
        p_title: title,
        p_session_date: day(-410 + i),
        p_facilitator: org.managerId,
        p_starts_at: "09:00",
        p_ends_at: "13:00",
        p_venue: "Pusat Komuniti Contoh, Jitra",
      }),
    );
    // The last person never came, and the ninth missed the second day.
    await attend(manager, session, Object.fromEntries(refs.map((r, n) => [r.enrolmentId, n === 9 || (n === 8 && i === 1) ? "absent" : "present"])));
  }
  for (const { person, enrolmentId } of refs) {
    if (person.pre !== null) await score(manager, enrolmentId, w.baseline!, version, day(-410), person.pre);
    if (person.post !== null) await score(manager, enrolmentId, w.post!, version, day(-409), person.post);
  }
  const value = (code: string, amount: number, askedOn: string) => ({
    indicator_id: org.indicators[code]!,
    state: "recorded",
    value: amount,
    codes: null,
    reference_month: monthStart(askedOn, -1),
    source: "self_reported",
    evidence_note: null,
    asked_on: askedOn,
  });
  for (const [i, { sales, profit }] of EARLIER_VALUES.entries()) {
    for (const [at, wave, askedOn] of [
      [0, w.baseline!, day(-410)],
      [1, w.fu30!, day(-378)],
    ] as const) {
      must(
        await manager.rpc("save_outcomes", {
          p_enrolment: refs[i]!.enrolmentId,
          p_wave: wave,
          p_values: [value("monthly_sales", sales[at], askedOn), value("monthly_net_profit", profit[at], askedOn)],
        }),
      );
    }
  }
  const moveOutcomes = "update public.outcome_records set recorded_at = $1 where wave_id = $2";
  await dateRecords([
    [moveOutcomes, [`${day(-410)}T11:00:00+08:00`, w.baseline]],
    [moveOutcomes, [`${day(-378)}T11:00:00+08:00`, w.fu30]],
  ]);
  for (const { enrolmentId } of refs) maybe(await manager.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "completed", p_on: day(-340) }));
  must(await manager.from("programmes").update({ archived_at: new Date().toISOString() }).eq("id", programme.id).select("id"));
}

async function buildOther(orgId: string, password: string, users: DemoResult["users"], day: (offset: number) => string): Promise<string> {
  const admin = await signIn(ACCOUNTS.otherAdmin.email, password);
  users.otherManager = await addMember(admin, orgId, "programme_manager", { ...ACCOUNTS.otherManager, language: "ms" }, password);
  users.otherCoach = await addMember(admin, orgId, "coach", ACCOUNTS.otherCoach, password);
  // One person, two organisations, two roles.
  await addExistingMember(admin, orgId, "coach", ACCOUNTS.manager, users.manager);

  const instrument = must(await admin.from("instruments").select("id, instrument_versions(id)").eq("organisation_id", orgId).eq("code", "KNOWLEDGE").single());
  const programme = must(
    await admin
      .from("programmes")
      .insert({
        organisation_id: orgId,
        code: "KRAF",
        name: "Kursus Contoh Usahawan Kraf",
        objectives: "Membantu pengusaha kraf menetapkan harga dan menjual di pasar hujung minggu.",
        location: "Perlis",
        venue: "Balai Contoh Bayu, Kangar",
        starts_on: day(-40),
        ends_on: day(80),
        owner_id: users.otherManager,
        target_enrolment: 8,
        instrument_id: instrument.id,
      })
      .select("id")
      .single(),
  );
  must(await admin.from("programme_managers").insert({ organisation_id: orgId, programme_id: programme.id, user_id: users.otherManager }).select());
  const manager = await signIn(ACCOUNTS.otherManager.email, password);
  const [cohort] = must(
    await manager
      .from("cohorts")
      .insert({ organisation_id: orgId, programme_id: programme.id, code: "KRAF-1", name: "Kumpulan Kangar", starts_on: day(-28), ends_on: day(-27), target_enrolment: 8 })
      .select("id"),
  );
  must(
    await manager
      .from("cohort_coaches")
      .insert([users.otherCoach, users.manager].map((user_id) => ({ organisation_id: orgId, cohort_id: cohort!.id, user_id })))
      .select(),
  );
  const people: DemoPerson[] = [
    { name: "Mariam Yunus", district: "Kubang Pasu", age: "45-54", sector: "handicraft", stage: "growing", pre: 5, post: 7 },
    { name: "Rubiah Hashim", district: "Kubang Pasu", age: "55-64", sector: "handicraft", stage: "established", pre: 6, post: 8 },
    { name: "Chua Siew Lan", district: "Kota Setar", age: "35-44", sector: "handicraft", stage: "start_up", pre: 4, post: 6 },
    { name: "Zainab Musa", district: "Kota Setar", age: "35-44", sector: "fashion_textiles", stage: "start_up", pre: 7, post: 7 },
    { name: "Norhayati Din", district: "Padang Terap", age: "25-34", sector: "handicraft", stage: "idea", pre: 8, post: 6 },
    { name: "Vasantha Kumari", district: "Padang Terap", age: "45-54", sector: "retail", stage: "growing", pre: 0, post: 4 },
  ];
  const refs = await enrolAll(manager, cohort!.id, people, day(-35), 201);
  const w = await waves(manager, programme.id);
  const session = must(
    await manager.rpc("create_session", {
      p_cohort: cohort!.id,
      p_kind: "training",
      p_title: "Menetapkan harga kraf",
      p_session_date: day(-28),
      p_facilitator: users.otherCoach,
      p_venue: "Balai Contoh Bayu, Kangar",
    }),
  );
  await attend(manager, session, Object.fromEntries(refs.map((r) => [r.enrolmentId, "present"])));
  for (const { person, enrolmentId } of refs) {
    await score(manager, enrolmentId, w.baseline!, instrument.instrument_versions[0]!.id, day(-28), person.pre!);
    await score(manager, enrolmentId, w.post!, instrument.instrument_versions[0]!.id, day(-27), person.post!);
  }
  must(
    await manager.rpc("create_follow_up", {
      p_enrolment: refs[0]!.enrolmentId,
      p_challenge: "Harga terlalu rendah",
      p_action: "Kira semula kos bahan bagi tiga produk",
      p_due_on: day(2),
      p_assigned_to: users.otherCoach,
    }),
  );
  return programme.id;
}
