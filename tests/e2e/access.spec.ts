import { expect, test, type Page } from "@playwright/test";
import { maybe, must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { sha256 } from "../../src/lib/tokens";
import { answer, approve, createWorkspace, draftReport, enrol, score, stored, type Workspace } from "../helpers/workspace";
import { button, go, openAs } from "./helpers";

/**
 * Opens every page as every role, then again with the IDs of another
 * organisation. docs/ROLE_MATRIX.md describes what this file proves.
 */
test.describe.configure({ mode: "serial" });

type Role = "admin" | "manager" | "coach" | "viewer" | "platform";
const ROLES: Role[] = ["admin", "manager", "coach", "viewer", "platform"];

interface Records {
  ws: Workspace;
  participant: string;
  enrolment: string;
  assessment: string;
  session: string;
  followUp: string;
  report: string;
  importId: string;
}

let mine: Records;
let other: Records;
const pages = {} as Record<Role, Page>;

async function fill(label: string): Promise<Records> {
  const ws = await createWorkspace(label);
  const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, `Peserta ${label}`);
  const today = malaysianDate();
  const assessment = await score(ws, enrolmentId, "baseline", 4);
  const session = must(
    await ws.manager.db.rpc("create_session", {
      p_cohort: ws.cohortA,
      p_kind: "coaching",
      p_title: `Lawatan ${label}`,
      p_session_date: today,
      p_facilitator: ws.coachA.id,
    }),
  );
  const followUp = must(
    await ws.manager.db.rpc("create_follow_up", {
      p_enrolment: enrolmentId,
      p_challenge: "Cabaran ujian",
      p_action: "Tindakan ujian",
      p_due_on: addDays(today, 3),
      p_assigned_to: ws.coachA.id,
    }),
  );
  const importId = must(
    await ws.manager.db.rpc("stage_import", {
      p_cohort: ws.cohortA,
      p_file_name: "senarai.csv",
      p_file_hash: sha256(label),
      p_mapping: {},
      p_rows: [{ row_number: 2, fingerprint: sha256(`${label} 2`), errors: [], data: { full_name: "Baris Ujian" } }],
    }),
  );
  return { ws, participant: participantId, enrolment: enrolmentId, assessment, session, followUp, report: await draftReport(ws), importId };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  [mine, other] = await Promise.all([fill("Sendiri"), fill("Lain")]);
  await approve(mine.ws, mine.report);
  await approve(other.ws, other.report);
  maybe(await mine.ws.admin.db.rpc("share_report", { p_report: mine.report, p_viewer: mine.ws.funder.id }));
  maybe(await other.ws.admin.db.rpc("share_report", { p_report: other.report, p_viewer: other.ws.funder.id }));
  const people = { admin: mine.ws.admin, manager: mine.ws.manager, coach: mine.ws.coachA, viewer: mine.ws.funder, platform: mine.ws.platform };
  for (const role of ROLES) pages[role] = await openAs(browser, people[role].email);
});

const EVERYONE: Role[] = [...ROLES];
const STAFF: Role[] = ["admin", "manager", "coach"];
const MANAGERS: Role[] = ["admin", "manager"];

/** Pages without an ID. */
const PLAIN: [string, Role[]][] = [
  ["/more", EVERYONE],
  ["/account", EVERYONE],
  ["/platform", ["platform"]],
  ["/overview", MANAGERS],
  ["/programmes", MANAGERS],
  ["/programmes/compare", MANAGERS],
  ["/programmes/new", ["admin"]],
  ["/participants", STAFF],
  ["/participants/new", MANAGERS],
  ["/participants/import", MANAGERS],
  ["/participants/import/template", MANAGERS],
  ["/today", STAFF],
  ["/record", STAFF],
  ["/sessions", STAFF],
  ["/sessions/new", STAFF],
  ["/coaching", STAFF],
  ["/follow-ups/new", STAFF],
  ["/assessments", STAFF],
  ["/assessments/record", STAFF],
  ["/assessments/import", MANAGERS],
  ["/assessments/import/template", MANAGERS],
  ["/assessments/templates", MANAGERS],
  ["/outcomes", STAFF],
  ["/outcomes/record", STAFF],
  ["/outcomes/export", MANAGERS],
  ["/reports", MANAGERS],
  ["/reports/new", MANAGERS],
  ["/shared-reports", ["viewer"]],
  ["/settings", MANAGERS],
  ["/settings/notices", MANAGERS],
  ["/settings/measures", MANAGERS],
  ["/settings/exports", MANAGERS],
  ["/settings/organisation", ["admin"]],
  ["/settings/members", ["admin"]],
  ["/settings/measures/new", ["admin"]],
  ["/settings/audit", ["admin"]],
  ["/settings/audit/reading", ["admin"]],
  ["/settings/retention", ["admin"]],
];

/** Pages about one record. */
const DETAIL: [(r: Records) => string, Role[]][] = [
  [(r) => `/programmes/${r.ws.programmeId}`, MANAGERS],
  [(r) => `/programmes/${r.ws.programmeId}/edit`, MANAGERS],
  [(r) => `/participants/${r.participant}`, STAFF],
  [(r) => `/participants/${r.participant}/edit`, MANAGERS],
  [(r) => `/participants/import/${r.importId}`, MANAGERS],
  [(r) => `/sessions/${r.session}`, STAFF],
  [(r) => `/sessions/${r.session}/edit`, STAFF],
  [(r) => `/sessions/${r.session}/report`, STAFF],
  [(r) => `/follow-ups/${r.followUp}`, STAFF],
  [(r) => `/follow-ups/new?enrolment=${r.enrolment}`, STAFF],
  [(r) => `/assessments/${r.assessment}`, STAFF],
  [(r) => `/assessments/record?enrolment=${r.enrolment}`, STAFF],
  [(r) => `/assessments/templates/${r.ws.versionId}`, MANAGERS],
  [(r) => `/outcomes/record?enrolment=${r.enrolment}`, STAFF],
  [(r) => `/reports/${r.report}`, MANAGERS],
  [(r) => `/reports/${r.report}?copy=funder`, MANAGERS],
  [(r) => `/shared-reports/${r.report}`, ["viewer"]],
];

const status = async (page: Page, path: string) => (await page.request.get(path, { maxRedirects: 0 })).status();

test("every page opens for the roles that need it and answers 403 to the others", async () => {
  test.setTimeout(180_000);
  const wrong: string[] = [];
  await Promise.all(
    ROLES.map(async (role) => {
      const paths = [...PLAIN, ...DETAIL.map(([path, roles]): [string, Role[]] => [path(mine), roles])];
      for (const [path, roles] of paths) {
        const expected = roles.includes(role) ? 200 : 403;
        const got = await status(pages[role], path);
        if (got !== expected) wrong.push(`${role} ${path}: ${got} instead of ${expected}`);
      }
    }),
  );
  expect(wrong).toEqual([]);
});

test("the address of a record in another organisation shows nothing", async () => {
  test.setTimeout(120_000);
  const wrong: string[] = [];
  const addresses: [string, Role[]][] = [
    ...DETAIL.map(([path, roles]): [string, Role[]] => [path(other), roles]),
    [`/overview?programme=${other.ws.programmeId}`, MANAGERS],
    [`/participants?programme=${other.ws.programmeId}`, STAFF],
    [`/sessions?programme=${other.ws.programmeId}`, STAFF],
    [`/assessments?programme=${other.ws.programmeId}`, STAFF],
    [`/outcomes?programme=${other.ws.programmeId}`, STAFF],
    [`/outcomes/export?programme=${other.ws.programmeId}`, MANAGERS],
    [`/reports/new?programme=${other.ws.programmeId}`, MANAGERS],
  ];
  await Promise.all(
    ROLES.map(async (role) => {
      for (const [path, roles] of addresses) {
        const expected = roles.includes(role) ? 404 : 403;
        const response = await pages[role].request.get(path, { maxRedirects: 0 });
        if (response.status() !== expected) wrong.push(`${role} ${path}: ${response.status()} instead of ${expected}`);
        const text = await response.text();
        for (const secret of [other.ws.orgName, "Peserta Lain", "Lawatan Lain"]) if (text.includes(secret)) wrong.push(`${role} ${path}: shows ${secret}`);
      }
    }),
  );
  expect(wrong).toEqual([]);
});

test("no address, however odd, ends in an error", async () => {
  test.setTimeout(120_000);
  // A line break, an empty byte and an emoji: headers, dates and the database cannot hold all of these.
  const odd = "a%0A%00%F0%9F%98%80'";
  const names = ["cohort", "enrolment", "session", "person", "participant", "version", "wave", "from", "to", "page", "q", "when", "show", "list", "kind", "by", "target", "group", "due", "values", "kept", "tab", "copy", "p"];
  const all = (value: string) => names.map((name) => `${name}=${value}`).join("&");
  const wrong: string[] = [];
  await Promise.all(
    (["admin", "viewer", "platform"] as Role[]).map(async (role) => {
      const paths = [...PLAIN, ...DETAIL.map(([path, roles]): [string, Role[]] => [path(mine), roles])].filter(([, roles]) => roles.includes(role)).map(([path]) => path);
      for (const path of paths) {
        for (const query of [`programme=${odd}`, all(odd), all("-1"), all("9999999999999999999"), all("9999-12-31")]) {
          const response = await pages[role].request.get(`${path}${path.includes("?") ? "&" : "?"}${query}`, { maxRedirects: 0 });
          // A page with a loading screen has already answered 200 when a part of it fails. The failure is then a number in the text.
          if (response.status() >= 500 || /digest\\?":\\?"\d/.test(await response.text())) wrong.push(`${role} ${path} ${query.slice(0, 40)}: ${response.status()}`);
        }
      }
    }),
  );
  expect(wrong).toEqual([]);
  // Bytes that are not text, in place of an ID.
  for (const path of ["/programmes/%ff%fe", "/shared-reports/%ff", "/invite/%ff", "/reset/%ff"]) expect(await status(pages.admin, path), path).toBe(404);
});

test("a coach gets nothing about a cohort that somebody else looks after", async () => {
  const hidden = await enrol(mine.ws, mine.ws.cohortB, "Peserta Kumpulan Dua");
  const assessment = await score(mine.ws, hidden.enrolmentId, "baseline", 5);
  for (const path of [
    `/participants/${hidden.participantId}`,
    `/assessments/${assessment}`,
    `/assessments/record?enrolment=${hidden.enrolmentId}`,
    `/outcomes/record?enrolment=${hidden.enrolmentId}`,
    `/follow-ups/new?enrolment=${hidden.enrolmentId}`,
    `/participants?programme=${mine.ws.programmeId}&cohort=${mine.ws.cohortB}`,
  ]) {
    const response = await pages.coach.request.get(path);
    expect(await response.text(), path).not.toContain("Peserta Kumpulan Dua");
    if (!path.includes("cohort=")) expect(response.status(), path).toBe(404);
  }
});

test("a visitor without an account is sent to the sign-in page", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  for (const [path] of [...PLAIN, ...DETAIL.map(([path]): [string] => [path(mine)])]) {
    const response = await visitor.request.get(path, { maxRedirects: 0 });
    expect([303, 307], path).toContain(response.status());
    expect(response.headers().location, path).toContain("/sign-in");
  }
  await visitor.context().close();
});

test("a form with the ID of another organisation is refused and changes nothing", async () => {
  const { manager, coach } = pages;
  const statusOf = async () => (await stored("select status::text from public.enrolments where id = $1", [other.enrolment]))[0]!.status;

  await go(manager, `/participants/${mine.participant}`);
  await button(manager, "Change enrolment status: UJ-A").click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Status").selectOption("withdrawn");
  await dialog.locator("input[name=enrolment_id]").evaluate((input: HTMLInputElement, id) => (input.value = id), other.enrolment);
  await button(dialog, "Save").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(await statusOf()).toBe("active");
  await button(dialog, "Cancel").click();

  await go(coach, `/follow-ups/${mine.followUp}`);
  await coach.locator("main input[name=id]").first().evaluate((input: HTMLInputElement, id) => (input.value = id), other.followUp);
  await coach.getByRole("radio", { name: "Completed" }).check();
  await coach.getByLabel("Result").fill("Percubaan");
  await button(coach, "Save follow-up").click();
  await expect(coach.locator("main").getByRole("alert").first()).toBeVisible();
  expect((await stored("select status::text, result from public.follow_ups where id = $1", [other.followUp]))[0]).toEqual({ status: "open", result: null });

  // The same through the database's own address, without the application in between.
  expect(await answer(mine.ws.manager.db.rpc("set_enrolment_status", { p_enrolment: other.enrolment, p_status: "withdrawn", p_on: malaysianDate() }))).not.toBe("allowed");
  expect(await statusOf()).toBe("active");
});
