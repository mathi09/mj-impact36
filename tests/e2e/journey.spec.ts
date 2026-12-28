import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import Papa from "papaparse";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { createWorkspace, type Workspace } from "../helpers/workspace";
import { button, expectNoSidewaysScroll, go, idFrom, openAs, saved } from "./helpers";

/**
 * One programme from the first day to the funder's copy, entered through the
 * screens by four people. Later steps depend on earlier ones.
 */
test.describe.configure({ mode: "serial" });

const today = malaysianDate();
const day = (n: number) => addDays(today, n);

let ws: Workspace;
let admin: Page;
let manager: Page;
let coach: Page;
let funder: Page;
let programme: string;
let person: string;
let session: string;
let coaching: string;
let report: string;

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Perjalanan");
  [admin, manager, coach] = await Promise.all([openAs(browser, ws.admin.email), openAs(browser, ws.manager.email), openAs(browser, ws.coachA.email, { phone: true })]);
});

test("an administrator creates a programme with two cohorts and assigns people", async () => {
  await go(admin, "/programmes/new");
  await admin.getByLabel("Programme code").fill("KUIH-1");
  await admin.getByLabel("Programme name").fill("Kuih Online Pilot");
  await admin.getByLabel("Starts on").fill(day(-30));
  await admin.getByLabel("Ends on").fill(day(-40));
  await button(admin, "Save").click();
  await expect(admin.getByText("Some entries need attention. Nothing was saved.")).toBeVisible();
  await expect(admin.getByLabel("Programme name"), "entries stay in the form after an error").toHaveValue("Kuih Online Pilot");
  await admin.getByLabel("Ends on").fill(day(30));
  await admin.getByLabel("Programme owner").selectOption({ label: `${ws.manager.name} (Programme manager)` });
  await admin.getByLabel("Target enrolment").fill("24");
  await button(admin, "Save").click();
  await saved(admin, "Programme created.");
  await expect(admin.getByRole("heading", { level: 1, name: "Kuih Online Pilot" })).toBeVisible();
  programme = await idFrom(admin);

  for (const [code, name] of [
    ["PAGI", "Morning group"],
    ["PETANG", "Evening group"],
  ]) {
    await button(admin, "Add cohort").click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Cohort code").fill(code!);
    await dialog.getByLabel("Cohort name").fill(name!);
    await dialog.getByLabel("First training day").fill(day(-20));
    await dialog.getByLabel("Last training day").fill(day(-18));
    await button(dialog, "Save").click();
    await expect(dialog).toBeHidden();
    await expect(admin.getByText(name!)).toBeVisible();
  }

  await button(admin, /^Assign coach: /).first().click();
  await admin.getByRole("dialog").getByLabel("Coach").selectOption({ label: ws.coachA.name });
  await button(admin.getByRole("dialog"), "Assign coach").click();
  await expect(admin.getByRole("button", { name: `Remove ${ws.coachA.name} from PAGI` })).toBeVisible();
  await expect(admin.getByRole("button", { name: `Remove ${ws.manager.name}` }), "the owner manages the programme from the start").toBeVisible();
  await admin.reload();
  await expect(admin.getByText("Evening group")).toBeVisible();
});

test("a manager enrols a participant and records permissions", async () => {
  await go(manager, `/participants/new?programme=${programme}`);
  await manager.getByLabel("Full name").fill("Hasmah Contoh");
  await manager.getByLabel("Mobile number").fill("012-000 7788");
  await manager.getByLabel("Registration reference").fill("900101-02-5678");
  await manager.getByLabel("Cohort", { exact: true }).selectOption({ label: "PAGI Morning group" });
  await manager.getByLabel("Enrolment date").fill(day(-25));
  await manager.getByLabel("Date the permissions were given").fill(day(-25));
  const answer = (purpose: string, reply: string) => manager.getByRole("group", { name: new RegExp(`^${purpose}`) }).getByLabel(reply).check();
  await answer("Programme monitoring", "Agrees");
  await answer("Future contact", "Agrees");
  await answer("Research use", "Agrees");
  await answer("Identifiable stories", "Does not agree");
  await button(manager, "Enrol participant").click();
  await expect(manager.getByText("This looks like an identity card number. Do not store it here."), "an identity card number is refused").toBeVisible();
  await manager.getByLabel("Registration reference").fill("REG-001");
  await button(manager, "Enrol participant").click();
  await saved(manager, "Hasmah Contoh is enrolled.");
  await manager.getByRole("link", { name: "Open record" }).click();
  await expect(manager.getByRole("heading", { level: 1, name: "Hasmah Contoh" })).toBeVisible();
  person = await idFrom(manager);
  expect(await manager.title(), "names stay out of the browser tab and its history").not.toContain("Hasmah");
});

test("the same person is recognised, and a name alone never links two people", async () => {
  await go(manager, `/participants/new?programme=${programme}`);
  await manager.getByLabel("Full name").fill("HASMAH  CONTOH");
  await manager.getByLabel("Cohort", { exact: true }).selectOption({ label: "PETANG Evening group" });
  await button(manager, "Enrol participant").click();
  await expect(manager.getByText("Same name only. This may be a different person.")).toBeVisible();
  await expect(manager.getByRole("button", { name: /^Same person, enrol/ })).toHaveCount(0);
  await button(manager, "Different person, create a new record").click();
  await saved(manager, /is enrolled\./);
});

test("a coach marks attendance on a phone and corrects a mistake", async () => {
  await go(manager, `/sessions/new?programme=${programme}`);
  await manager.getByLabel("Cohort", { exact: true }).selectOption({ label: "PAGI Morning group" });
  await manager.getByLabel("Session title").fill("Selling through chat");
  await manager.getByLabel("Date", { exact: true }).fill(day(-19));
  // Safari shows the present time in an empty box, so words say whether a time was chosen.
  await expect(manager.getByText("No time chosen")).toHaveCount(2);
  await manager.getByLabel("Starts at").fill("09:00");
  await expect(manager.getByText("9.00 am", { exact: true })).toBeVisible();
  await expect(manager.getByText("No time chosen")).toHaveCount(1);
  await manager.getByLabel("Ends at").fill("08:00");
  await manager.getByLabel("Facilitator").selectOption({ label: ws.coachA.name });
  await button(manager, "Save").click();
  await expect(manager.getByText("The end time must be after the start time.")).toBeVisible();
  await manager.getByLabel("Ends at").fill("12:00");
  await button(manager, "Save").click();
  await saved(manager, "Session created.");
  await expect(manager.getByRole("heading", { level: 1, name: "Selling through chat" })).toBeVisible();
  session = await idFrom(manager);

  await go(coach, `/sessions/${session}`);
  await expect(coach.getByText("0 present, 0 absent, 0 excused, 1 unmarked")).toBeVisible();
  await button(coach, "Mark everyone unmarked as present").click();
  await button(coach, "Save attendance").click();
  await saved(coach, "Attendance saved.");
  await expect(coach.getByText("Delivered")).toBeVisible();
  await coach.getByRole("group", { name: /Hasmah Contoh/ }).getByLabel("Absent").check();
  await button(coach, "Save attendance").click();
  await expect(coach.getByText("Give a reason for the correction."), "a saved mark cannot be changed without a reason").toBeVisible();
  await coach.getByLabel("Reason for the correction").fill("Marked the wrong person");
  await button(coach, "Save attendance").click();
  await expect(coach.getByText("0 present, 1 absent, 0 excused, 0 unmarked")).toBeVisible();
  await coach.reload();
  await expect(coach.getByRole("group", { name: /Hasmah Contoh/ }).getByLabel("Absent")).toBeChecked();
  await coach.getByRole("group", { name: /Hasmah Contoh/ }).getByLabel("Present").check();
  await coach.getByLabel("Reason for the correction").fill("The first mark was right");
  await button(coach, "Save attendance").click();
  await expect(coach.getByText("1 present, 0 absent, 0 excused, 0 unmarked")).toBeVisible();
  await expectNoSidewaysScroll(coach);
});

test("a coach writes up a coaching visit with a private note and an action", async () => {
  await go(coach, "/sessions/new?kind=coaching");
  await coach.getByLabel("Cohort", { exact: true }).selectOption({ label: "PAGI Morning group" });
  await coach.getByLabel("Individual").check();
  await coach.getByLabel(/Hasmah Contoh/).check();
  await coach.getByLabel("Session title").fill("Visit to the stall");
  await coach.getByLabel("Date", { exact: true }).fill(day(-2));
  await button(coach, "Save").click();
  await saved(coach, "Session created.");
  coaching = await idFrom(coach);
  await button(coach, "Mark everyone unmarked as present").click();
  await button(coach, "Save attendance").click();
  await saved(coach, "Attendance saved.");

  await go(coach, "/today");
  await expect(coach.getByText("1 coaching report to finish")).toBeVisible();
  await coach.getByRole("link", { name: "Visit to the stall" }).click();
  await coach.getByLabel("What the group worked on and decided").fill("Reviewed the price list.");
  await button(coach, "Submit report").click();
  await saved(coach, "Coaching report submitted.");
  await button(coach, "Write a note").click();
  await coach.getByRole("dialog").getByRole("textbox").fill("RAHSIA-7788 prefers a call in the evening.");
  await button(coach.getByRole("dialog"), "Save").click();
  await expect(coach.getByText("RAHSIA-7788")).toBeVisible();

  await coach.getByRole("link", { name: "Add action" }).click();
  await expect(coach.getByLabel("Participant")).toBeVisible();
  await coach.getByLabel("Participant").selectOption({ index: 1 });
  await coach.getByLabel("Challenge").fill("Prices are guessed");
  await coach.getByLabel("Action agreed").fill("Write down the cost of three products");
  await coach.getByLabel("Due date").fill(today);
  await button(coach, "Save").click();
  await expect(coach.getByRole("link", { name: "Write down the cost of three products" })).toBeVisible();

  await go(coach, `/sessions/${coaching}/report`);
  await expect(coach.getByText("Write down the cost of three products")).toBeVisible();
  await expect(coach.getByText("RAHSIA-7788"), "private notes stay out of the printed report").toHaveCount(0);
  await expectNoSidewaysScroll(coach);
});

test("a coach completes a follow-up and plans the next without retyping", async () => {
  await go(coach, "/today");
  await coach.getByRole("link", { name: "Hasmah Contoh", exact: true }).click();
  await expect(coach.getByRole("heading", { level: 1, name: "Write down the cost of three products" })).toBeVisible();
  await expect(coach.getByRole("link", { name: "Call 012-000 7788" })).toHaveAttribute("href", "tel:+60120007788");
  await button(coach, "Save follow-up").click();
  await expect(coach.getByText("Enter the result before you complete this action.")).toBeVisible();
  await coach.getByLabel("Result", { exact: true }).fill("Costs written for three products.");
  await coach.getByLabel("Plan a next action").check();
  await expect(coach.getByLabel("Challenge")).toHaveValue("Prices are guessed");
  await coach.getByRole("textbox", { name: "Next action" }).fill("Set one price for each product");
  await coach.getByLabel("Due date").fill(day(6));
  await button(coach, "Save follow-up").click();
  await saved(coach, "Follow-up saved.");
  await expect(coach.getByRole("link", { name: "Set one price for each product" })).toBeVisible();
  await go(coach, "/today?show=completed");
  await expect(coach.getByText("Costs written for three products.")).toBeVisible();
  await go(coach, "/today?show=week");
  await expect(coach.getByText("Set one price for each product")).toBeVisible();

  await go(coach, `/participants/${person}`);
  await expect(coach.getByText("Action completed: Write down the cost of three products")).toBeVisible();
  await expectNoSidewaysScroll(coach);
});

test("a coach records scores before and after, and the dashboard follows", async () => {
  const list = `/assessments/record?programme=${programme}`;
  await go(coach, "/record");
  await coach.getByRole("link", { name: /Record an assessment|Assessment/ }).first().click();
  await expect(coach.getByRole("heading", { name: "Still to assess: Before training" })).toBeVisible();
  await coach.getByRole("link", { name: /Hasmah Contoh/ }).click();
  await coach.getByLabel("Score", { exact: true }).fill("12");
  await button(coach, "Save as final").click();
  await expect(coach.getByText("Enter a value inside the allowed range.")).toBeVisible();
  await coach.getByLabel("Score", { exact: true }).fill("5");
  await coach.getByLabel("Date of assessment").fill(day(-20));
  await button(coach, "Save as final").click();
  await saved(coach, "Assessment saved.");
  await expect(coach.getByText("Everyone in this selection has an answer for this point."), "the list shrinks as work is done").toBeVisible();

  await go(coach, `${list}&wave=post`);
  await coach.getByRole("link", { name: /Hasmah Contoh/ }).click();
  await coach.getByLabel("Score", { exact: true }).fill("9");
  await coach.getByLabel("Date of assessment").fill(day(-18));
  await button(coach, "Save draft").click();
  await saved(coach, "Draft saved.");
  await expect(coach.getByText("Draft", { exact: true })).toBeVisible();
  await go(manager, `/overview?programme=${programme}`);
  await expect(manager.getByText("No matched assessments").first(), "a draft is not counted").toBeVisible();
  await expect(manager.getByText(/NaN|Infinity/)).toHaveCount(0);

  await coach.getByRole("link", { name: /Hasmah Contoh/ }).click();
  await expect(coach.getByLabel("Score", { exact: true })).toHaveValue("9");
  await button(coach, "Save as final").click();
  await saved(coach, "Assessment saved.");
  await manager.reload();
  await expect(manager.getByText("1 of 1 eligible participants", { exact: true })).toBeVisible();
  await expect(manager.getByText("+4.00 points")).toBeVisible();
  await expectNoSidewaysScroll(coach);
});

test("a correction needs a reason and keeps the earlier answer", async () => {
  await go(coach, `/assessments?programme=${programme}`);
  await coach.getByRole("link", { name: "Hasmah Contoh, After training: 9" }).click();
  await coach.getByRole("link", { name: "Correct this answer" }).click();
  await coach.getByLabel("Score", { exact: true }).fill("10");
  await button(coach, "Save correction").click();
  await expect(coach.getByText("Give a reason for the correction.")).toBeVisible();
  await coach.getByLabel("Reason for the correction").fill("The paper form shows 10");
  await button(coach, "Save correction").click();
  await saved(coach, "Assessment saved.");
  await go(coach, `/assessments?programme=${programme}`);
  await coach.getByRole("link", { name: "Hasmah Contoh, After training: 10" }).click();
  await expect(coach.getByText("Version 2 of this answer: 10 / 10 points")).toBeVisible();
  await expect(coach.getByText("Version 1 of this answer: 9 / 10 points")).toBeVisible();
  await expect(coach.getByText("Reason for the correction: The paper form shows 10")).toBeVisible();
  await manager.reload();
  await expect(manager.getByText("+5.00 points")).toBeVisible();
});

test("a coach records business outcomes, a loss included, and leaves the rest blank", async () => {
  await go(coach, `/outcomes/record?programme=${programme}`);
  await coach.getByRole("link", { name: /Hasmah Contoh/ }).click();
  const measure = (name: string) => coach.locator("section.card", { has: coach.getByRole("heading", { name, exact: true }) });
  await button(coach, "Save").click();
  await expect(coach.getByText("Nothing was entered. Fill in at least one measure.")).toBeVisible();
  await measure("Monthly sales").getByLabel("Amount in ringgit").fill("1,200.50");
  await measure("Monthly net profit").getByLabel("Amount in ringgit").fill("-150");
  await measure("Confidence in selling online").getByLabel("Declined to answer").check();
  const asked = coach.getByLabel("Date asked");
  await expect(asked, "one date for the whole form, today unless changed").toHaveValue(day(0));
  await asked.fill(day(1));
  await button(coach, "Save").click();
  await expect(coach.getByText("The date cannot be in the future.")).toBeVisible();
  await asked.fill(day(-3));
  await button(coach, "Save").click();
  await saved(coach, "Outcomes saved.");

  await go(coach, `/participants/${person}`);
  await coach.getByRole("link", { name: "Record outcomes" }).click();
  await coach.getByRole("navigation", { name: "Measurement point" }).getByRole("link", { name: "Before training" }).click();
  await expect(measure("Monthly net profit").getByLabel("Amount in ringgit")).toHaveValue("-150");
  await expect(measure("Confidence in selling online").getByLabel("Declined to answer")).toBeChecked();
  await expect(measure("Digital practices adopted").getByRole("textbox").first(), "a blank answer is not stored as zero").toHaveValue("");
  await expect(measure("Monthly sales").getByLabel("Date asked"), "a saved value keeps its own date").toHaveValue(day(-3));
  await measure("Monthly sales").getByLabel("Amount in ringgit").fill("1300");
  await button(coach, "Save").click();
  await expect(coach.getByText("Give a reason for the correction.")).toBeVisible();
  await coach.getByLabel("Reason for the correction").fill("Read from the sales notebook");
  await button(coach, "Save").click();
  await saved(coach, "Outcomes saved.");
});

const copy = (page: Page) => page.getByTestId("report-copy");

test("a manager drafts a report from the dashboard and sends it for review", async () => {
  await go(manager, `/overview?programme=${programme}`);
  await manager.getByRole("link", { name: "Create a report" }).click();
  await expect(manager.getByLabel("Report title")).toHaveValue("Kuih Online Pilot: results report");
  await manager.getByLabel("Report language").selectOption("ms");
  await expect(manager.getByLabel("Report title"), "a suggested title follows the language").toHaveValue("Kuih Online Pilot: laporan keputusan");
  await manager.getByLabel("Report language").selectOption("en");
  await manager.getByLabel("Next steps").fill("Hold one more class on product photos.");
  await button(manager, "Create draft").click();
  report = await idFrom(manager);
  const internal = copy(manager);
  await expect(internal.getByText("Draft. Nobody has approved these figures.")).toBeVisible();
  await expect(internal.getByText("+5.00 points")).toBeVisible();
  await expect(internal.getByText("1 of 1 eligible participants", { exact: true })).toBeVisible();
  await expect(internal.getByText("Hold one more class on product photos.")).toBeVisible();
  await expect(internal.getByText(/Hasmah/), "a report never names a participant").toHaveCount(0);
  await expect(internal.getByText(/kept from the shared summary|private/i)).toHaveCount(0);

  await manager.getByRole("link", { name: "Funder copy" }).click();
  await expect(copy(manager).getByText("Score results are left out, because they could point to fewer than 5 people.").first()).toBeVisible();
  await expect(copy(manager).getByText("+5.00")).toHaveCount(0);

  await button(manager, "Send for review").click();
  await saved(manager, "Sent for review.");
  await expect(manager.getByText("Waiting for an organisation administrator to check it.")).toBeVisible();
  await expect(button(manager, "Approve")).toHaveCount(0);
});

test("an administrator sends the report back, then approves exactly what was on the screen", async () => {
  await go(admin, "/reports");
  await admin.getByRole("link", { name: "Kuih Online Pilot: results report" }).click();
  await button(admin, "Send back").click();
  let dialog = admin.getByRole("dialog");
  await button(dialog, "Send back").click();
  await expect(dialog.getByText("Enter this.")).toBeVisible();
  await dialog.getByLabel("What needs to change").fill("Say when the class will be.");
  await button(dialog, "Send back").click();
  await saved(admin, "Sent back to draft.");

  await go(manager, `/reports/${report}`);
  await expect(manager.getByText("Sent back with this note: Say when the class will be.")).toBeVisible();
  await manager.getByRole("link", { name: "Edit" }).click();
  await manager.getByLabel("Next steps").fill("Hold one more class on product photos in March.");
  await button(manager, "Save").click();
  await saved(manager, "Report updated.");
  await button(manager, "Send for review").click();
  await saved(manager, "Sent for review.");

  // A record changes while the administrator is reading.
  await go(admin, `/reports/${report}`);
  await go(coach, `/sessions/${session}`);
  await coach.getByRole("group", { name: /Hasmah Contoh/ }).getByLabel("Excused").check();
  await coach.getByLabel("Reason for the correction").fill("Left early for a clinic visit");
  await button(coach, "Save attendance").click();
  await expect(coach.getByText("0 present, 0 absent, 1 excused, 0 unmarked")).toBeVisible();
  await button(admin, "Approve").click();
  dialog = admin.getByRole("dialog");
  await button(dialog, "Approve").click();
  await expect(admin.getByText("The figures changed after this page was opened. Check them again before you approve.").first()).toBeVisible();
  await expect(admin.getByText("In review").first(), "nothing was approved").toBeVisible();

  await button(admin, "Approve").click();
  await button(admin.getByRole("dialog"), "Approve").click();
  await saved(admin, "Report approved. You can share it now.");
  await expect(copy(admin).getByText(/Approved on/)).toBeVisible();
  await expect(copy(admin).getByText("Draft. Nobody has approved these figures.")).toHaveCount(0);
  await admin.reload();
  await expect(admin.getByText("Stored copy checked: it matches the approved one.")).toBeVisible();
});

test("a funder sees the shared copy and nothing else", async ({ browser }) => {
  funder = await openAs(browser, ws.funder.email);
  await expect(funder.getByText("No reports have been shared with you")).toBeVisible();
  const direct = await funder.goto(`/shared-reports/${report}`);
  expect(direct?.status(), "an approved report stays closed until it is shared").toBe(404);

  await admin.getByLabel("Share with").selectOption({ label: ws.funder.name });
  await button(admin, "Share").click();
  await saved(admin, "Report shared.");

  await go(funder, "/shared-reports");
  await funder.getByRole("link", { name: "Kuih Online Pilot: results report" }).click();
  await expect(funder.getByRole("heading", { level: 1, name: "Kuih Online Pilot: results report" })).toBeVisible();
  await expect(copy(funder).getByText("Hold one more class on product photos in March.")).toBeVisible();
  await expect(funder.getByText(/Hasmah|\+5\.00/)).toHaveCount(0);
  for (const path of ["/overview", "/participants", `/participants/${person}`, "/reports", `/reports/${report}`, "/assessments", "/outcomes", "/outcomes/export", "/sessions", `/programmes/${programme}`]) {
    const response = await funder.goto(path);
    expect([403, 404], path).toContain(response?.status());
    await expect(funder.getByText(/Hasmah/)).toHaveCount(0);
  }
});

test("a correction after approval changes the dashboard but not the approved report", async () => {
  await go(manager, `/assessments?programme=${programme}`);
  await manager.getByRole("link", { name: "Hasmah Contoh, After training: 10" }).click();
  await manager.getByRole("link", { name: "Correct this answer" }).click();
  await manager.getByLabel("Score", { exact: true }).fill("8");
  await manager.getByLabel("Reason for the correction").fill("Marked against the wrong key");
  await button(manager, "Save correction").click();
  await saved(manager, "Assessment saved.");
  await go(manager, `/overview?programme=${programme}`);
  await expect(manager.getByText("+3.00 points")).toBeVisible();

  await go(manager, `/reports/${report}`);
  await expect(copy(manager).getByText("+5.00 points"), "the approved figure stays").toBeVisible();
  await expect(manager.getByText("The records have changed since then.", { exact: false })).toBeVisible();
  await button(manager, "Create a new version").click();
  await manager.waitForURL((url) => /\/reports\/[0-9a-f-]{36}$/.test(url.pathname) && !url.pathname.endsWith(report));
  await expect(copy(manager).getByText("+3.00 points")).toBeVisible();
  await expect(copy(manager).getByText("Version 2.", { exact: false })).toBeVisible();
  await go(manager, `/reports/${report}`);
  await expect(copy(manager).getByText("+5.00 points")).toBeVisible();
});

async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).click()]);
  const text = await readFile(await file.path(), "utf8");
  return { name: file.suggestedFilename(), text, rows: Papa.parse<Record<string, string>>(text.replace(/^\ufeff/, ""), { header: true, skipEmptyLines: true }).data };
}

test("a manager downloads outcomes without names, and a coach cannot", async () => {
  await go(manager, `/outcomes?programme=${programme}`);
  await manager.getByRole("link", { name: "Export data" }).click();
  await expect(manager.getByText("1 of 2 enrolled")).toBeVisible();
  await expect(manager.getByText("1 person is left out because there is no permission for programme monitoring.")).toBeVisible();
  const data = await download(manager, "Download data (CSV)");
  expect(data.name).toBe(`KUIH-1-monitoring-long-${today}.csv`);
  expect(data.text).not.toMatch(/hasmah|7788|REG-001|RAHSIA|Costs written|UJI?-\d{4}/i);
  const find = (variable: string, wave: string) => data.rows.find((r) => r.variable === variable && r.wave === wave);
  expect(find("score_knowledge", "baseline")).toMatchObject({ status: "recorded", value: "5" });
  expect(find("score_knowledge", "post")).toMatchObject({ status: "recorded", value: "8" });
  expect(find("monthly_net_profit", "baseline")).toMatchObject({ status: "recorded", value: "-150", unit: "MYR_PER_MONTH" });
  expect(find("confidence", "baseline")).toMatchObject({ status: "declined", value: "" });
  expect(find("digital_practices", "baseline")).toMatchObject({ status: "missing", value: "" });

  await manager.getByText("One row for each participant").click();
  await manager.getByLabel("Language of the data dictionary").selectOption("ms");
  const dictionary = await download(manager, "Download data dictionary (CSV)");
  expect(dictionary.name).toBe("KUIH-1-kamus-data-wide-ms.csv");
  expect(dictionary.text).toContain("Skor pengetahuan");
  await manager.getByRole("radio", { name: /^Research/ }).check();
  const wide = await download(manager, "Download data (CSV)");
  expect(wide.rows).toHaveLength(1);
  expect(wide.rows[0]).toMatchObject({ score_knowledge_v1_baseline: "5", score_knowledge_v1_post: "8", monthly_net_profit_baseline: "-150" });
  expect(dictionary.rows.map((r) => r.lajur)).toEqual(Object.keys(wide.rows[0]!));
  await expect(manager.getByRole("table", { name: "Earlier exports" }).getByRole("row")).toHaveCount(3);

  expect((await coach.goto("/outcomes/export"))?.status()).toBe(403);
});

test("a withdrawn permission pauses sharing until an administrator decides", async () => {
  await go(funder, `/shared-reports/${report}`);
  await go(coach, `/participants/${person}`);
  await button(coach, "Record withdrawal: Programme monitoring").click();
  await button(coach.getByRole("dialog"), "Save").click();
  await expect(coach.getByRole("dialog")).toBeHidden();

  expect((await funder.goto(`/shared-reports/${report}`))?.status(), "the shared copy closes at once").toBe(404);
  await go(admin, `/reports/${report}`);
  await expect(admin.getByText("Sharing is paused")).toBeVisible();
  await button(admin, "Continue sharing").click();
  await admin.getByRole("dialog").getByLabel("Why the report may still be used").fill("The person agreed that approved totals may stay.");
  await button(admin.getByRole("dialog"), "Continue sharing").click();
  await saved(admin, "Decision recorded. Sharing continues.");
  await go(funder, `/shared-reports/${report}`);

  await go(manager, `/overview?programme=${programme}`);
  await expect(manager.getByText("No matched assessments").first(), "the person is no longer counted").toBeVisible();
  await go(manager, `/outcomes/export?programme=${programme}`);
  await expect(manager.getByText("0 of 2 enrolled")).toBeVisible();
  await expect(button(manager, "Download data (CSV)")).toBeDisabled();
  await expect(manager.getByText("A permission was withdrawn")).toHaveCount(2);

  await button(admin, "Withdraw report").click();
  await admin.getByRole("dialog").getByLabel("Reason").fill("Replaced by a newer version");
  await button(admin.getByRole("dialog"), "Withdraw report").click();
  await saved(admin, "Report withdrawn. Nobody outside can open it.");
  expect((await funder.goto(`/shared-reports/${report}`))?.status()).toBe(404);
});
