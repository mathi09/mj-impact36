import { expect, test, type Page } from "@playwright/test";
import { must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { PASSWORD, createWorkspace, draftReport, enrol, stored, type Workspace } from "../helpers/workspace";
import { PHONE, accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, ready, saved, signIn } from "./helpers";

test.describe.configure({ mode: "serial" });

let ws: Workspace;
let admin: Page;
let platform: Page;
let newcomer: Page;
const NEW_PASSWORD = "Kata-Laluan-Baharu-7";

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Tetapan");
  [admin, platform] = await Promise.all([openAs(browser, ws.admin.email), openAs(browser, ws.platform.email)]);
});

/** The link names the address of the running application. The tests need only the path. */
const invitationPath = async (page: Page) => new URL(await page.getByTestId("invitation-link").inputValue()).pathname;

test("an administrator invites a coach, who chooses a password and starts work", async ({ browser }) => {
  const email = `baharu.${ws.tag}@ujian.example`;
  await go(admin, "/settings/members");
  await admin.getByLabel("Email address").fill(email);
  await admin.getByRole("radio", { name: /^Coach/ }).check();
  await button(admin, "Create invitation link").click();
  await saved(admin, "Invitation created.");
  await expect(admin.getByRole("listitem").filter({ hasText: email })).toContainText("Invited by: Ujian Pentadbir");
  const path = await invitationPath(admin);

  newcomer = await (await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true })).newPage();
  await go(newcomer, path);
  await expect(newcomer.getByRole("heading", { name: `Join ${ws.orgName}` })).toBeVisible();
  await newcomer.getByLabel("Full name").fill("Ujian Pembimbing Tiga");
  await newcomer.locator("input[name=password]").fill("pendek");
  await newcomer.locator("input[name=repeat]").fill("pendek");
  await button(newcomer, "Accept invitation").click();
  await expect(newcomer.locator("input[name=password]")).toHaveAttribute("aria-invalid", "true");
  expect(await accessibilityProblems(newcomer)).toEqual([]);
  await expectNoSidewaysScroll(newcomer);
  await newcomer.locator("input[name=password]").fill(PASSWORD);
  await newcomer.locator("input[name=repeat]").fill(PASSWORD);
  await button(newcomer, "Accept invitation").click();
  await newcomer.waitForURL(/\/today/);
  await expect(newcomer.getByTestId("active-organisation")).toHaveText(ws.orgName);

  // The link works once.
  const other = await (await browser.newContext()).newPage();
  await other.goto(path);
  await expect(other.getByRole("heading", { name: "This invitation cannot be used" })).toBeVisible();
  expect(await accessibilityProblems(other)).toEqual([]);
  await other.context().close();
  await go(admin, "/settings/members");
  await expect(admin.getByRole("row", { name: /Ujian Pembimbing Tiga/ })).toContainText("Nothing assigned yet");
});

test("a withdrawn invitation stops working at once", async ({ browser }) => {
  const email = `batal.${ws.tag}@ujian.example`;
  await admin.getByLabel("Email address").fill(email);
  await admin.getByRole("radio", { name: /^Funder or viewer/ }).check();
  await button(admin, "Create invitation link").click();
  await saved(admin, "Invitation created.");
  const path = await invitationPath(admin);
  await button(admin, `Withdraw the invitation for ${email}`).click();
  await button(admin.getByRole("dialog"), "Withdraw").click();
  await saved(admin, "Invitation withdrawn.");
  const other = await (await browser.newContext()).newPage();
  await other.goto(path);
  await expect(other.getByRole("heading", { name: "This invitation cannot be used" })).toBeVisible();
  await other.context().close();
});

test("without a mail server nothing promises an email", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  await go(visitor, "/sign-in");
  await expect(visitor.getByText("Forgot your password? Ask", { exact: false })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Forgot your password?" })).toHaveCount(0);
  await visitor.goto("/forgot");
  await visitor.waitForURL(/\/sign-in$/);
  await visitor.goto(`/reset/${"x".repeat(43)}`);
  await expect(visitor.getByRole("heading", { name: "This link cannot be used" })).toBeVisible();
  expect(await accessibilityProblems(visitor)).toEqual([]);
  await visitor.context().close();
});

test("a language choice and a new password last after signing out", async ({ browser }) => {
  const otherDevice = await openAs(browser, `baharu.${ws.tag}@ujian.example`);
  await go(newcomer, "/more");
  await button(newcomer, "Bahasa Melayu").last().click();
  await expect(newcomer.getByRole("heading", { level: 1 })).toHaveText("Lagi");
  await go(newcomer, "/account");
  await newcomer.locator("input[name=current]").fill("salah-sama-sekali-1");
  await newcomer.locator("input[name=password]").fill(NEW_PASSWORD);
  await newcomer.locator("input[name=repeat]").fill(NEW_PASSWORD);
  await button(newcomer, "Tukar kata laluan").click();
  await expect(newcomer.locator("input[name=current]")).toHaveAttribute("aria-invalid", "true");
  await newcomer.locator("input[name=current]").fill(PASSWORD);
  await button(newcomer, "Tukar kata laluan").click();
  await saved(newcomer, "Kata laluan anda telah ditukar.");
  // Every other device has to sign in again with the new password.
  await otherDevice.goto("/today");
  await otherDevice.waitForURL(/\/sign-in/);
  await otherDevice.context().close();
  await go(newcomer, "/more");
  await button(newcomer, "Log keluar").last().click();
  await newcomer.waitForURL(/\/sign-in/);
  // Going back shows nothing that was open before.
  await newcomer.goto("/today");
  await newcomer.waitForURL(/\/sign-in/);
  await signIn(newcomer, `baharu.${ws.tag}@ujian.example`, NEW_PASSWORD);
  await expect(newcomer.getByRole("heading", { level: 1 })).toHaveText("Hari Ini");
});

test("a platform administrator sees when the last backup was made", async () => {
  const [before] = await stored<{ at: Date | null; encrypted: boolean | null }>("select last_backup_at as at, last_backup_encrypted as encrypted from app.platform_settings");
  const section = platform.locator("#backups");
  try {
    await stored("update app.platform_settings set last_backup_at = null, last_backup_encrypted = null");
    await go(platform, "/platform");
    await expect(section).toContainText("No backup has been made yet.");
    await stored("select app.record_backup(now() - interval '1 day', true)");
    await go(platform, "/platform");
    await expect(section).toContainText("It is encrypted.");
    await expect(section).not.toContainText("overdue");
    await stored("select app.record_backup(now() - interval '3 days', false)");
    await go(platform, "/platform");
    await expect(section).toContainText("It is not encrypted.");
    await expect(section).toContainText("A new backup is overdue.");
  } finally {
    await stored("update app.platform_settings set last_backup_at = $1, last_backup_encrypted = $2", [before?.at ?? null, before?.encrypted ?? null]);
  }
});

test("a platform administrator adds an organisation and sees no participants", async () => {
  await go(platform, "/platform");
  await button(platform, "Add an organisation").click();
  const dialog = platform.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(`Organisasi Ujian Kedua ${ws.tag}`);
  await dialog.getByLabel("Short name").fill("Ujian Dua");
  await dialog.getByLabel("Demonstration only").check();
  await button(dialog, "Save").click();
  await expect(dialog.getByLabel("Short name")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Short name").fill(`ujian-dua-${ws.tag}`);
  await button(dialog, "Save").click();
  await saved(platform, /added. Invite its first administrator now/);

  const second = platform.locator(`#ujian-dua-${ws.tag}`);
  await second.getByText("Invite an administrator").click();
  await second.getByLabel("Email address").fill(ws.admin.email);
  await button(second, "Create invitation link").click();
  await expect(second.getByTestId("invitation-link")).toBeVisible();
  const path = await invitationPath(platform);

  for (const address of ["/participants", "/overview", "/settings", "/settings/members", "/reports", `/programmes/${ws.programmeId}`]) {
    expect((await platform.goto(address))?.status(), address).toBe(403);
  }

  // Somebody with an account joins with the same link, without a second account.
  await go(admin, path);
  await button(admin, "Accept invitation").click();
  await admin.waitForURL(/\/overview/);
  await expect(admin.getByTestId("active-organisation")).toHaveText(`Organisasi Ujian Kedua ${ws.tag}`);
});

test("a new organisation tells its administrator on every page what comes first", async () => {
  const pages = ["/overview", "/programmes", "/programmes/compare", "/participants", "/participants/new", "/participants/import", "/sessions", "/sessions/new", "/coaching", "/assessments", "/assessments/record", "/assessments/import", "/outcomes", "/outcomes/record", "/outcomes/export", "/follow-ups/new", "/reports/new"];
  for (const path of pages) {
    await go(admin, path);
    await expect(admin.getByText("No programmes yet"), path).toBeVisible();
    await expect(admin.getByRole("link", { name: "New programme" }), path).toHaveCount(1);
  }
  expect(await accessibilityProblems(admin)).toEqual([]);
});

test("switching the organisation changes everything on the screen", async () => {
  await enrol(ws, ws.cohortA, "Zainab binti Ujian");
  await go(admin, "/participants");
  await expect(admin.getByText("Zainab binti Ujian")).toHaveCount(0);
  await admin.getByTestId("active-organisation").click();
  await button(admin, new RegExp(ws.orgName)).click();
  await admin.waitForURL(/\/overview/);
  await expect(admin.getByTestId("active-organisation")).toHaveText(ws.orgName);
  await go(admin, "/participants");
  await expect(admin.getByText("Zainab binti Ujian").first()).toBeVisible();
});

test("a suspended coach is shut out while the page is still open", async () => {
  await go(admin, "/settings/members");
  await button(admin, "Change access for Ujian Pembimbing Tiga").click();
  await admin.getByRole("dialog").getByLabel("Access").selectOption("suspended");
  await button(admin.getByRole("dialog"), "Save").click();
  await saved(admin, "Access changed for Ujian Pembimbing Tiga.");
  expect((await newcomer.goto("/today"))?.status()).toBe(403);

  await button(admin, "Change access for Ujian Pentadbir").click();
  await admin.getByRole("dialog").getByLabel("Role").selectOption("coach");
  await button(admin.getByRole("dialog"), "Save").click();
  await expect(admin.getByRole("dialog").getByText("The organisation needs at least one active administrator.")).toBeVisible();
  await button(admin.getByRole("dialog"), "Cancel").click();
});

test("organisation settings are checked before they are saved", async () => {
  await go(admin, "/settings/organisation");
  await admin.getByLabel("Smallest group shown to funders").fill("2");
  await button(admin, "Save").click();
  await expect(admin.getByText("Enter a whole number from 3 to 50.")).toBeVisible();
  await admin.getByLabel("Smallest group shown to funders").fill("6");
  await admin.getByLabel("Districts or areas").fill("Sik\nYan\nPekan Ujian");
  await button(admin, "Save").click();
  await saved(admin, "Saved.");
  await admin.reload();
  await expect(admin.getByLabel("Smallest group shown to funders")).toHaveValue("6");
  await go(admin, `/participants/new?programme=${ws.programmeId}`);
  await expect(admin.getByLabel("District").locator("option", { hasText: "Pekan Ujian" })).toHaveCount(1);
});

test("a new measure and a new notice are used from now on", async () => {
  await go(admin, "/settings/measures");
  await admin.getByRole("link", { name: "Add a measure" }).click();
  await ready(admin);
  await admin.getByLabel("Code").fill("online_orders");
  await admin.getByLabel("Name in English").fill("Online orders");
  await admin.getByLabel("Name in Bahasa Melayu").fill("Pesanan dalam talian");
  await admin.getByRole("radio", { name: /^Count/ }).check();
  await admin.getByLabel("Unit").fill("orders");
  await admin.getByRole("textbox", { name: /^Lowest value/ }).fill("0");
  await button(admin, "Save").click();
  await admin.waitForURL(/\/settings\/measures$/);
  await expect(admin.getByRole("row", { name: /Online orders/ })).toContainText("In use");

  await go(admin, "/settings/notices");
  await button(admin, "Write a new version: Photographs").click();
  const dialog = admin.getByRole("dialog");
  await button(dialog, "Save").click();
  await expect(dialog.getByText("This is the same as the current version.")).toBeVisible();
  await dialog.getByLabel("Text in English").fill("We take photographs only after you say yes on the day itself.");
  await dialog.getByLabel("Text in Bahasa Melayu").fill("Kami mengambil gambar hanya selepas anda bersetuju pada hari itu sendiri.");
  await button(dialog, "Save").click();
  await saved(admin, "New version in use.");
  await expect(admin.locator("#photographs")).toContainText("Version 2");

  const { participantId } = await enrol(ws, ws.cohortA, "Rokiah binti Ujian");
  await go(admin, `/participants/${participantId}`);
  await admin.getByText("Permission history", { exact: true }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "Photographs." })).toContainText("version 2");
  await expect(admin.getByRole("listitem").filter({ hasText: "Future contact." })).toContainText("version 1");
});

test("personal details are removed for good, and the history shows it without the name", async () => {
  const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, "Halimah binti Ujian", { phone: "+60123450000", reference: "REG-HAPUS" });
  await go(admin, `/participants/${participantId}`);
  const code = (await admin.getByText(/^UJ-\d{4}$/).first().textContent())!;
  await button(admin, `Remove personal details of ${code}`).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog).toContainText("This cannot be undone.");
  await dialog.getByLabel("Reason").fill("The person asked for it.");
  await button(dialog, "Remove personal details").click();
  await expect(dialog.getByText("This person is still enrolled in a cohort that has not ended.")).toBeVisible();

  await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_on: malaysianDate(), p_reason: "Halimah moved away" });
  await button(dialog, "Remove personal details").click();
  await saved(admin, "Personal details removed.");
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText(code);
  for (const gone of ["Halimah", "012-345 0000", "REG-HAPUS", "moved away"]) await expect(admin.locator("main").getByText(gone)).toHaveCount(0);

  await go(admin, "/settings/audit?kind=participants");
  const row = admin.getByRole("row", { name: /Participant: changed/ }).first();
  await expect(row).toContainText(code);
  await expect(row).toContainText("Reason: The person asked for it.");
  await expect(admin.locator("main")).not.toContainText("Halimah");
  await go(admin, "/settings/audit?kind=participants&page=99");
  await expect(admin.getByRole("row", { name: /Participant: changed/ }).first()).toBeVisible();
});

test("a decision to keep details longer stops their removal until it ends", async () => {
  const { participantId, enrolmentId } = await enrol(ws, ws.cohortA, "Zaleha binti Ujian");
  await ws.manager.db.rpc("set_enrolment_status", { p_enrolment: enrolmentId, p_status: "withdrawn", p_on: malaysianDate(), p_reason: "Moved away" });
  await go(admin, `/participants/${participantId}`);
  const code = (await admin.getByText(/^UJ-\d{4}$/).first().textContent())!;
  await button(admin, `Keep longer: details of ${code}`).click();
  let dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Keep until").fill(addDays(malaysianDate(), 200));
  await button(dialog, "Save").click();
  await expect(dialog.getByText("Enter this.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("An open question about the report");
  expect(await accessibilityProblems(admin)).toEqual([]);
  await button(dialog, "Save").click();
  await saved(admin, /^The details are kept until /);
  await expect(button(admin, `Remove personal details of ${code}`)).toHaveCount(0);

  await go(admin, "/settings/retention");
  const row = admin.getByRole("table", { name: "Kept longer" }).getByRole("row", { name: /Zaleha/ });
  await expect(row).toContainText("An open question about the report");
  await expect(row).toContainText("Ujian Pentadbir");
  await button(row, `End the decision for ${code}`).click();
  dialog = admin.getByRole("dialog");
  await button(dialog, "End").click();
  await saved(admin, "The usual review date counts again.");
  await go(admin, `/participants/${participantId}`);
  await expect(button(admin, `Remove personal details of ${code}`)).toBeVisible();
});

test("a second person approves, once the organisation asks for it", async () => {
  await go(admin, "/settings/organisation");
  await admin.getByLabel("A second person approves each report").check();
  await admin.getByLabel("Keep a record of who opens a participant").check();
  await button(admin, "Save").click();
  await saved(admin, "Saved.");
  const report = await draftReport(ws, { title: "Laporan orang kedua" });
  await go(admin, `/reports/${report}`);
  await button(admin, "Send for review").click();
  await saved(admin, "Sent for review.");
  await expect(admin.getByText(/In this organisation another administrator has to approve it/)).toBeVisible();
  await expect(button(admin, "Approve")).toHaveCount(0);
  await expect(button(admin, "Send back")).toBeVisible();
  expect(await accessibilityProblems(admin)).toEqual([]);
});

test("the record of who opened a participant names the reader and the day", async ({ browser }) => {
  expect(must(await ws.admin.db.from("organisations").select("record_reading").eq("id", ws.orgId).single()), "switched on in the settings by the test before").toEqual({ record_reading: true });
  const { participantId } = await enrol(ws, ws.cohortA, "Mariam binti Ujian");
  const coach = await openAs(browser, ws.coachA.email);
  for (const path of [`/participants/${participantId}`, `/participants/${participantId}`]) await go(coach, path);
  await coach.context().close();
  await go(admin, `/participants/${participantId}`);
  await admin.getByRole("link", { name: "Who opened this participant" }).click();
  await admin.waitForURL(/\/settings\/audit\/reading/);
  await ready(admin);
  const lines = admin.getByRole("table", { name: "Participants opened" }).getByRole("row");
  await expect(lines).toHaveCount(3);
  await expect(lines.filter({ hasText: "Ujian Pembimbing Satu" })).toHaveCount(1);
  await expect(lines.filter({ hasText: "Ujian Pentadbir" })).toHaveCount(1);
  await expect(admin.locator("main"), "the list shows codes, not names").not.toContainText("Mariam");
  for (const name of ["From", "To"]) await expect(admin.getByLabel(name, { exact: true })).toHaveAccessibleDescription("no limit");
  // The second date is entered while the page still loads for the first one, and both count.
  await admin.getByLabel("From").fill(addDays(malaysianDate(), -9));
  await admin.getByLabel("To", { exact: true }).fill(addDays(malaysianDate(), -8));
  await admin.getByLabel("To", { exact: true }).blur();
  await admin.waitForURL((url) => ["participant", "from", "to"].every((name) => url.searchParams.has(name)));
  await expect(admin.getByText("No lines match these filters.")).toBeVisible();
  const kept = must(await ws.admin.db.from("reading_log").select("read_on").eq("participant_id", participantId));
  expect(kept).toEqual([{ read_on: malaysianDate() }, { read_on: malaysianDate() }]);
});

test("settings are usable on a phone, in Malay and with a screen reader", async () => {
  for (const path of ["/settings", "/settings/organisation", "/settings/members", "/settings/notices", "/settings/measures", "/settings/measures/new", "/settings/exports", "/settings/audit", "/settings/audit/reading", "/settings/retention"]) {
    await go(admin, path);
    expect(await accessibilityProblems(admin)).toEqual([]);
  }
  await admin.setViewportSize(PHONE);
  await go(admin, "/more");
  await button(admin, "Bahasa Melayu").last().click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Lagi");
  for (const path of ["/settings", "/settings/organisation", "/settings/members", "/settings/notices", "/settings/measures", "/settings/audit", "/settings/audit/reading", "/settings/retention"]) {
    await go(admin, path);
    await expectNoSidewaysScroll(admin);
  }
});
