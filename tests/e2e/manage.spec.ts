import { expect, test, type Page } from "@playwright/test";
import { maybe, must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { addMember } from "../../scripts/lib/local";
import { PASSWORD, approve, createWorkspace, draftReport, enrol, score, type Workspace } from "../helpers/workspace";
import { accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, PHONE, saved } from "./helpers";

test.describe.configure({ mode: "serial" });

const today = malaysianDate();
let ws: Workspace;
let admin: Page;
let manager: Page;
let coachA: Page;
let coachB: Page;
let funder: Page;
let platform: Page;
let person: { participantId: string; enrolmentId: string };
const programmePage = () => `/programmes/${ws.programmeId}`;

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Urus");
  person = await enrol(ws, ws.cohortA, "Salmah binti Ujian", { phone: "+60123334444", reference: "REG-URUS-1" });
  admin = await openAs(browser, ws.admin.email);
  [manager, coachA, coachB] = await Promise.all([openAs(browser, ws.manager.email), openAs(browser, ws.coachA.email), openAs(browser, ws.coachB.email)]);
  [funder, platform] = await Promise.all([openAs(browser, ws.funder.email), openAs(browser, ws.platform.email)]);
});

test("a manager changes the follow-up schedule and the targets", async () => {
  await go(manager, programmePage());
  const schedule = manager.locator("#schedule");
  await schedule.getByLabel("Days after training").fill("60");
  await button(schedule, "Add a follow-up").click();
  await saved(manager, "Follow-up added.");
  await expect(schedule.getByRole("row", { name: /60-day follow-up/ })).toContainText("In use");
  await schedule.getByLabel("Days after training").fill("60");
  await button(schedule, "Add a follow-up").click();
  await expect(schedule.getByText("This already exists. Use a different name or code.")).toBeVisible();
  await button(schedule, "Stop using: 60-day follow-up").click();
  await saved(manager, "Saved.");
  await expect(schedule.getByRole("row", { name: /60-day follow-up/ })).toContainText("Not in use");
  await go(manager, `/assessments?programme=${ws.programmeId}`);
  await expect(manager.getByText("60-day follow-up"), "a point that is not in use disappears from the screens").toHaveCount(0);

  await go(manager, programmePage());
  const targets = manager.locator("#targets");
  const add = async () => {
    await button(targets, "Add target").click();
    const dialog = manager.getByRole("dialog");
    await dialog.getByLabel("Measure").selectOption("score_gain");
    await dialog.getByLabel("Condition").selectOption("at_least");
    await dialog.getByLabel("Value").fill("2.5");
    await dialog.getByLabel(/^Goal: share/).fill("80");
    await button(dialog, "Save").click();
    return dialog;
  };
  await add();
  await saved(manager, "Target added.");
  await expect(targets.getByText("Improved by at least 2.5 score points")).toBeVisible();
  await expect(targets.getByText("Goal: 80% of participants")).toBeVisible();
  const again = await add();
  await expect(again.getByText("This target is already in the list.")).toBeVisible();
  await button(again, "Cancel").click();
  await button(targets, "Remove: Improved by at least 2.5 score points").click();
  await saved(manager, "Removed.");
  await expect(targets.getByText("Improved by at least 2.5 score points")).toHaveCount(0);
});

test("cohorts, coaches and managers can be changed", async () => {
  await go(manager, programmePage());
  await button(manager, "Add cohort").click();
  let dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Cohort code").fill("UJ-C");
  await dialog.getByLabel("Cohort name").fill("Kumpulan Tiga");
  await dialog.getByLabel("First training day").fill(addDays(today, 10));
  await dialog.getByLabel("Last training day").fill(addDays(today, 5));
  await button(dialog, "Save").click();
  await expect(dialog.getByLabel("Last training day"), "the end cannot be before the start").toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Last training day").fill(addDays(today, 12));
  await button(dialog, "Save").click();
  await saved(manager, "Cohort saved.");
  const cohort = manager.getByRole("listitem").filter({ has: manager.getByRole("heading", { name: "UJ-C Kumpulan Tiga" }) });
  await expect(cohort).toContainText("No coach assigned");

  await button(manager, "Edit cohort: UJ-C").click();
  dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Venue").fill("Dewan Contoh Tiga");
  await button(dialog, "Save").click();
  await saved(manager, "Cohort saved.");
  await expect(cohort).toContainText("Dewan Contoh Tiga");

  await button(manager, "Assign coach: UJ-C").click();
  dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Coach").selectOption({ label: ws.coachB.name });
  await button(dialog, "Assign coach").click();
  await saved(manager, "Assigned.");
  await expect(cohort).toContainText(ws.coachB.name);
  await button(manager, `Remove ${ws.coachB.name} from UJ-C`).click();
  await saved(manager, "No longer assigned.");
  await expect(cohort).toContainText("No coach assigned");

  await button(manager, "Archive: UJ-C").click();
  await saved(manager, "Archived.");
  await expect(cohort).toContainText("Archived");
  await expect(button(manager, "Edit cohort: UJ-C")).toHaveCount(0);

  // Only an administrator decides who manages a programme.
  await expect(button(manager, `Remove ${ws.manager.name}`)).toHaveCount(0);
  await go(admin, programmePage());
  await button(admin, `Remove ${ws.manager.name}`).click();
  await saved(admin, "No longer assigned.");
  expect((await manager.goto(programmePage()))?.status(), "the manager loses the programme at once").toBe(404);
  await button(admin, "Add manager").click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Programme manager").selectOption({ label: ws.manager.name });
  await button(dialog, "Add manager").click();
  await saved(admin, "Assigned.");
  await go(manager, programmePage());

  await manager.getByRole("link", { name: "Edit", exact: true }).click();
  await manager.waitForURL(/\/edit$/);
  await expect(button(manager, "Save")).toBeEnabled();
  await manager.getByLabel("Venue").fill("Pusat Latihan Contoh");
  await button(manager, "Save").click();
  await manager.waitForURL(/\/programmes\/[0-9a-f-]+$/);
  await expect(manager.getByText("Pusat Latihan Contoh")).toBeVisible();
});

test("participant details can be corrected, and the phone number removed", async () => {
  await go(manager, `/participants/${person.participantId}/edit`);
  await manager.getByLabel("Full name").fill("Salmah binti Contoh");
  await manager.getByLabel("Mobile number").fill("12345");
  await button(manager, "Save").click();
  await expect(manager.getByLabel("Mobile number")).toHaveAttribute("aria-invalid", "true");
  await manager.getByLabel("Mobile number").fill("");
  await button(manager, "Save").click();
  await manager.waitForURL(/\/participants\/[0-9a-f-]+$/);
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Salmah binti Contoh");
  await expect(manager.locator("#about")).toContainText("No number stored");
});

test("one person's change is told in points, as a share of the scale and relative to the start", async () => {
  // Cohort B is not used for the figures of the tests that follow.
  const [from4, from0, noPermission] = [
    await enrol(ws, ws.cohortB, "Empat ke Tujuh"),
    await enrol(ws, ws.cohortB, "Sifar ke Empat"),
    await enrol(ws, ws.cohortB, "Tanpa Kebenaran", { consents: { programme_monitoring: "declined" } }),
  ];
  for (const [who, before, after] of [[from4, 4, 7], [from0, 0, 4], [noPermission, 4, 7]] as const) {
    await score(ws, who.enrolmentId, "baseline", before, -25);
    await score(ws, who.enrolmentId, "post", after, -20);
  }
  const cells = async (page: Page, who: { participantId: string }) => {
    await go(page, `/participants/${who.participantId}`);
    return page.locator("#change").getByRole("row").nth(1).locator("th, td");
  };
  // Name of the point, score, points, percentage points of the scale maximum, relative change.
  await expect(await cells(manager, from4)).toHaveText(["After training", "7", /^\+3\s*\(Improved\)$/, "+30", "+75%"]);
  await expect(await cells(manager, from0)).toHaveText(["After training", "4", /^\+4\s*\(Improved\)$/, "+40", "Relative change unavailable"]);
  // Without permission for monitoring there is no comparison, not even of one person.
  await go(manager, `/participants/${noPermission.participantId}`);
  await expect(manager.locator("#timeline")).toBeVisible();
  await expect(manager.locator("#change")).toHaveCount(0);
});

test("an open action is handed over when its coach leaves the cohort", async () => {
  const id = must(
    await ws.manager.db.rpc("create_follow_up", { p_enrolment: person.enrolmentId, p_challenge: "Gambar produk kabur", p_action: "Ambil tiga gambar baharu", p_due_on: today, p_assigned_to: ws.coachA.id }),
  );
  await go(coachA, "/today?show=today");
  await expect(coachA.getByText("Ambil tiga gambar baharu")).toBeVisible();
  maybe(await ws.manager.db.from("cohort_coaches").delete().eq("cohort_id", ws.cohortA).eq("user_id", ws.coachA.id));
  maybe(await ws.manager.db.from("cohort_coaches").insert({ organisation_id: ws.orgId, cohort_id: ws.cohortA, user_id: ws.coachB.id }));
  expect((await coachA.goto(`/follow-ups/${id}`))?.status()).toBe(404);

  await go(manager, `/follow-ups/${id}`);
  await expect(manager.getByText(`${ws.coachA.name} can no longer open this participant. Choose someone else to follow up.`)).toBeVisible();
  await button(manager, "Change who follows up").click();
  const dialog = manager.getByRole("dialog");
  const choices = dialog.getByLabel("Followed up by");
  await expect(choices.locator("option", { hasText: ws.coachA.name }), "only people who can open the participant").toHaveCount(0);
  expect(await accessibilityProblems(manager)).toEqual([]);
  await choices.selectOption({ label: ws.coachB.name });
  await button(dialog, "Save").click();
  await saved(manager, "Follow-up handed over.");
  await expect(manager.getByText(/can no longer open this participant/)).toHaveCount(0);
  await go(coachB, "/today?show=today");
  await expect(coachB.getByText("Ambil tiga gambar baharu")).toBeVisible();
});

test("a move to another cohort keeps its history", async () => {
  await go(manager, `/participants/${person.participantId}`);
  await button(manager, "Move to another cohort: UJ-A").click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("New cohort").selectOption({ label: "UJ-B Kumpulan Dua" });
  await dialog.getByLabel("Reason for the move").fill("Tempat lebih dekat");
  await button(dialog, "Move to another cohort").click();
  await saved(manager, "Moved to the new cohort.");
  await expect(manager.locator("#timeline")).toContainText("Moved from UJ-A to UJ-B. Reason: Tempat lebih dekat");
  await expect(manager.locator("#enrolments")).toContainText("UJ-B Kumpulan Dua");
});

test("an enrolment can end and start again, with the reason on the timeline", async () => {
  await go(manager, `/participants/${person.participantId}`);
  await button(manager, "Change enrolment status: UJ-B").click();
  let dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Status").selectOption("withdrawn");
  await dialog.getByLabel("Reason").fill("Berpindah ke Perlis");
  await button(dialog, "Save").click();
  await saved(manager, "Enrolment status changed.");
  await expect(manager.locator("#enrolments")).toContainText("Left the programme");
  await expect(manager.locator("#timeline")).toContainText("Berpindah ke Perlis");
  await expect(manager.getByRole("link", { name: "Record assessment" })).toHaveCount(0);
  await button(manager, "Change enrolment status: UJ-B").click();
  dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Status").selectOption("active");
  await button(dialog, "Save").click();
  await saved(manager, "Enrolment status changed.");
  await expect(manager.getByRole("link", { name: "Record assessment" })).toBeVisible();
});

test("a questionnaire is written, published, answered and then locked", async () => {
  await go(manager, "/assessments/templates");
  await button(manager, "New template").click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Template code").fill("KUIZ_DIGITAL");
  await dialog.getByLabel("Name in English").fill("Digital quiz");
  await dialog.getByLabel("Name in Bahasa Melayu").fill("Kuiz digital");
  await button(dialog, "Save").click();
  await manager.waitForURL(/\/assessments\/templates\/[0-9a-f-]+$/);
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Digital quiz, version 1");

  await manager.getByRole("radio", { name: "Total of required questions" }).check();
  const question = async (index: number, en: string, ms: string, max: string) => {
    await button(manager, "Add a question").click();
    const item = manager.getByRole("listitem").filter({ hasText: `Question ${index}` });
    await item.getByLabel("Question in English").fill(en);
    await item.getByLabel("Question in Bahasa Melayu").fill(ms);
    await item.getByLabel("Highest").fill(max);
  };
  await question(1, "I can post a product photo.", "Saya boleh memuat naik gambar produk.", "4");
  await question(2, "I can answer a customer online.", "Saya boleh menjawab pelanggan dalam talian.", "6");
  await expect(manager.getByText(/The total runs from 0 to 10/)).toBeVisible();
  await button(manager, "Save").click();
  await saved(manager, "Saved.");
  await button(manager, "Publish").click();
  await button(manager.getByRole("dialog"), "Publish").click();
  await saved(manager, "This version is in use.");
  await expect(manager.getByText("I can answer a customer online.")).toBeVisible();
  const template = new URL(manager.url()).pathname;

  // The programme switches to the new questionnaire and the coach answers it on a phone.
  await go(manager, `${programmePage()}/edit`);
  await manager.getByLabel("Main assessment").selectOption({ label: "Digital quiz" });
  await button(manager, "Save").click();
  await manager.waitForURL(/\/programmes\/[0-9a-f-]+$/);
  await coachB.setViewportSize(PHONE);
  await go(coachB, `/assessments/record?enrolment=${person.enrolmentId}&wave=baseline`);
  await expectNoSidewaysScroll(coachB);
  await coachB.getByRole("group", { name: /I can post a product photo/ }).getByRole("radio", { name: "3", exact: true }).check();
  await button(coachB, "Save as final").click();
  await expect(coachB.getByText("Answer every required question, or save a draft.").or(coachB.locator("[aria-invalid=true]")).first(), "an unanswered question is not a zero").toBeVisible();
  await coachB.getByRole("group", { name: /I can answer a customer online/ }).getByRole("radio", { name: "0", exact: true }).check();
  await button(coachB, "Save as final").click();
  await coachB.waitForURL(/\/participants\/[0-9a-f-]+$/);
  await expect(coachB.locator("#timeline")).toContainText("Before training: 3 / 10");

  await go(manager, template);
  await expect(manager.getByText("1 answer", { exact: true })).toBeVisible();
  await expect(manager.getByText("This version has answers, so its questions and scale are locked. Create a new version to change them.")).toBeVisible();
  await button(manager, "Create a new version").click();
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Digital quiz, version 2");
  await expect(manager.getByLabel("Question in English").first(), "the questions carry over").toHaveValue("I can post a product photo.");

  await go(manager, `${programmePage()}/edit`);
  await manager.getByLabel("Main assessment").selectOption({ index: 1 });
  await button(manager, "Save").click();
  await manager.waitForURL(/\/programmes\/[0-9a-f-]+$/);
});

test("an archived programme can be read but not changed until it is restored", async () => {
  await go(manager, programmePage());
  await button(manager, "Archive").click();
  await button(manager.getByRole("dialog"), "Archive").click();
  await saved(manager, "Archived.");
  await expect(manager.getByText("This programme is archived. Restore it to add or change records.")).toBeVisible();
  await expect(manager.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await go(manager, `/participants/${person.participantId}`);
  await expect(button(manager, /^Change enrolment status/)).toHaveCount(0);
  await expect(manager.getByRole("link", { name: "Record assessment" })).toHaveCount(0);
  await go(manager, `/overview?programme=${ws.programmeId}`);
  await go(manager, programmePage());
  await button(manager, "Restore").click();
  await saved(manager, "Restored.");
  await expect(manager.getByRole("link", { name: "Edit", exact: true })).toBeVisible();
});

test("sharing a report stops with one click", async () => {
  const people = [];
  for (let i = 1; i <= 5; i++) people.push(await enrol(ws, ws.cohortB, `Peserta Kongsi ${i}`));
  for (const [i, p] of people.entries()) {
    await score(ws, p.enrolmentId, "baseline", 3 + (i % 3), -40);
    await score(ws, p.enrolmentId, "post", 7 + (i % 3), -10);
  }
  const report = await draftReport(ws, { title: "Laporan kongsi" });
  await approve(ws, report);
  await go(admin, `/reports/${report}`);
  await admin.getByLabel("Share with").selectOption({ label: ws.funder.name });
  await button(admin, "Share").click();
  await saved(admin, "Report shared.");
  await go(funder, "/shared-reports");
  await funder.getByRole("link", { name: "Laporan kongsi" }).click();
  await funder.waitForURL(/\/shared-reports\/[0-9a-f-]+$/);
  await expect(funder.getByTestId("report-copy")).toBeVisible();

  await button(admin, `Stop sharing with ${ws.funder.name}`).click();
  await saved(admin, "Sharing stopped.");
  expect((await funder.reload())?.status()).toBe(404);
  await go(funder, "/shared-reports");
  await expect(funder.getByText("No reports have been shared with you")).toBeVisible();

  await button(admin, "Create a new version").click();
  await admin.waitForURL((url) => url.pathname.startsWith("/reports/") && !url.pathname.includes(report));
  await expect(admin.getByText("Version 2").first()).toBeVisible();
  await expect(admin.getByText("Draft. Nobody has approved these figures.")).toBeVisible();
});

test("an export is marked when somebody in it withdraws, until a person records what was done", async () => {
  await go(manager, `/outcomes/export?programme=${ws.programmeId}`);
  await manager.getByRole("radio", { name: /^Research/ }).check();
  const download = manager.waitForEvent("download");
  await button(manager, "Download data (CSV)").click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);

  await go(manager, `/participants/${person.participantId}`);
  await button(manager, "Change permission: Research use").click();
  let dialog = manager.getByRole("dialog");
  await dialog.getByLabel("New status").selectOption("withdrawn");
  await button(dialog, "Save").click();
  await saved(manager, "Permission recorded.");

  await go(admin, "/settings");
  await expect(admin.getByText(/to review/).first()).toBeVisible();
  await go(admin, "/settings/exports");
  await expect(admin.getByText("A permission was withdrawn")).toBeVisible();
  await button(admin, "Record what was done").click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("What was done").fill("The research team deleted the file and confirmed it by letter.");
  await button(dialog, "Save").click();
  await saved(admin, "Recorded.");
  await expect(admin.getByText(/The research team deleted the file/)).toBeVisible();
  await expect(admin.getByText("A permission was withdrawn")).toHaveCount(0);
});

test("the retention page discards an unfinished import and its names", async () => {
  await go(manager, `/participants/import?programme=${ws.programmeId}&cohort=${ws.cohortA}`);
  await manager.locator("input[type=file]").setInputFiles({ name: "tertinggal.csv", mimeType: "text/csv", buffer: Buffer.from("full_name\nNoraini binti Tertinggal\n") });
  await expect(manager.getByText("1 row found")).toBeVisible();
  await button(manager, "Check the file").click();
  await manager.waitForURL(/\/participants\/import\/[0-9a-f-]+$/);
  const address = manager.url();

  await go(admin, "/settings/retention");
  await button(admin, "Discard tertinggal.csv").click();
  await button(admin.getByRole("dialog"), "Discard").click();
  await expect(admin.getByRole("dialog")).toBeHidden();
  await expect(admin.getByText("No unfinished imports.")).toBeVisible();
  await manager.goto(address);
  await expect(manager.locator("main")).not.toContainText("Noraini");
  expect(must(await ws.manager.db.from("import_rows").select("data").eq("organisation_id", ws.orgId)).every((r) => r.data === null)).toBe(true);
});

test("a platform administrator suspends an administrator and closes an organisation", async ({ browser }) => {
  const email = `pentadbir2.${ws.tag}@ujian.example`;
  await addMember(ws.platform.db, ws.orgId, "org_admin", { email, fullName: "Ujian Pentadbir Dua" }, PASSWORD);
  const second = await openAs(browser, email);
  await go(platform, "/platform");
  const organisation = platform.locator(`#ujian-${ws.tag}`);
  await button(organisation, "Suspend Ujian Pentadbir Dua").click();
  await button(platform.getByRole("dialog"), "Suspend").click();
  await expect(platform.getByRole("dialog")).toBeHidden();
  await expect(organisation).toContainText("Suspended");
  await second.goto("/settings/members");
  await expect(second.getByRole("heading", { name: "Members and access" })).toHaveCount(0);
  await button(organisation, "Restore access for Ujian Pentadbir Dua").click();
  await button(platform.getByRole("dialog"), "Restore access").click();
  await expect(platform.getByRole("dialog")).toBeHidden();
  await go(second, "/settings/members");
  await second.context().close();

  await button(organisation, `Archive ${ws.orgName}`).click();
  await button(platform.getByRole("dialog"), "Archive").click();
  await saved(platform, `${ws.orgName} archived.`);
  await manager.goto(programmePage());
  await expect(manager.locator("body")).not.toContainText("Pusat Latihan Contoh");
  expect(must(await ws.manager.db.from("participants").select("id"))).toEqual([]);
  await button(organisation, `Restore ${ws.orgName}`).click();
  await button(platform.getByRole("dialog"), "Restore").click();
  await saved(platform, `${ws.orgName} restored.`);
  await go(manager, programmePage());
  await expect(manager.getByText("Pusat Latihan Contoh")).toBeVisible();
});
