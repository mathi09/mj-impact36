import { expect, test, type Page } from "@playwright/test";
import { must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { createWorkspace, enrol, type Workspace } from "../helpers/workspace";
import { button, go, idFrom, openAs, saved } from "./helpers";

// What was planned, written or invited can be changed afterwards, and taken back.
test.describe.configure({ mode: "serial" });

const today = malaysianDate();
let ws: Workspace;
let admin: Page;
let manager: Page;
let coach: Page;
let platform: Page;
let person: { participantId: string; enrolmentId: string };

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Ubah");
  person = await enrol(ws, ws.cohortA, "Zaleha binti Ujian");
  [admin, manager, coach, platform] = await Promise.all([ws.admin, ws.manager, ws.coachA, ws.platform].map((who) => openAs(browser, who.email)));
});

test("a session can be changed, cancelled and planned again", async () => {
  await go(manager, `/sessions/new?programme=${ws.programmeId}`);
  await manager.getByLabel("Cohort", { exact: true }).selectOption({ label: "UJ-A Kumpulan Satu" });
  await manager.getByLabel("Session title").fill("Gambar produk");
  await manager.getByLabel("Date", { exact: true }).fill(today);
  await button(manager, "Save").click();
  await saved(manager, "Session created.");
  const session = `/sessions/${await idFrom(manager)}`;
  await expect(manager.getByText("Planned", { exact: true })).toBeVisible();

  await manager.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Edit session");
  await expect(manager.getByLabel("Session title"), "the form starts with what is stored").toHaveValue("Gambar produk");
  await manager.getByLabel("Session title").fill("Gambar produk dengan telefon");
  // Copied from another program, together with characters that nobody can see.
  await manager.getByLabel("Venue").fill("Balai\u0000 raya\u0007");
  await manager.getByLabel("Starts at").fill("10:00");
  await manager.getByLabel("Ends at").fill("09:00");
  await button(manager, "Save").click();
  await expect(manager.getByText("The end time must be after the start time.")).toBeVisible();
  await manager.getByLabel("Ends at").fill("12:30");
  await button(manager, "Save").click();
  await saved(manager, "Session updated.");
  await expect(manager).toHaveURL(new RegExp(`${session}$`));
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Gambar produk dengan telefon");
  await expect(manager.locator("#details")).toContainText("VenueBalai raya");
  await expect(manager.locator("#details")).toContainText("10.00 am to 12.30 pm");

  await button(manager, "Cancel session").click();
  await button(manager.getByRole("dialog"), "Cancel session").click();
  await saved(manager, "Session cancelled.");
  await expect(manager.getByText("This session was cancelled. It is left out of every count.")).toBeVisible();
  await expect(manager.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  expect((await manager.goto(`${session}/edit`))?.status(), "a cancelled session cannot be edited through its address").toBe(404);
  await go(manager, session);
  await button(manager, "Plan it again").click();
  await saved(manager, "Session updated.");
  await expect(manager.getByText("Planned", { exact: true })).toBeVisible();

  // Once somebody was marked, the session took place.
  await go(coach, session);
  await button(coach, "Mark everyone unmarked as present").click();
  await button(coach, "Save attendance").click();
  await saved(coach, "Attendance saved.");
  await go(manager, `${session}/edit`);
  await manager.getByLabel("Date", { exact: true }).fill(addDays(today, 3));
  await button(manager, "Save").click();
  await expect(manager.getByText("Attendance is already marked, so this session cannot move to a future date.")).toBeVisible();
  await go(manager, session);
  await button(manager, "Cancel session").click();
  await button(manager.getByRole("dialog"), "Cancel session").click();
  await saved(manager, "Session cancelled.");
  await button(manager, "Plan it again").click();
  await saved(manager, "Session updated.");
  await expect(manager.getByText("Delivered", { exact: true }), "its marks are still there").toBeVisible();
  await expect(manager.getByText("1 present, 0 absent, 0 excused, 0 unmarked")).toBeVisible();
});

test("a coach corrects and deletes a private note, and nobody else can", async () => {
  await go(coach, "/sessions/new?kind=coaching");
  await coach.getByLabel("Cohort", { exact: true }).selectOption({ label: "UJ-A Kumpulan Satu" });
  await coach.getByLabel("Session title").fill("Lawatan ke gerai");
  await coach.getByLabel("Date", { exact: true }).fill(today);
  await button(coach, "Save").click();
  await saved(coach, "Session created.");
  const session = `/sessions/${await idFrom(coach)}`;
  const notes = coach.locator("#notes");
  const write = async (name: string, text: string) => {
    await button(notes, name).click();
    await coach.getByRole("dialog").getByRole("textbox").fill(text);
    await button(coach.getByRole("dialog"), "Save").click();
    await expect(coach.getByRole("dialog")).toBeHidden();
  };
  await write("Write a note", "Mahu mencuba bayaran dalam talian.");
  await write("Edit note", "Sudah mencuba bayaran dalam talian.");
  await expect(notes).toContainText("Sudah mencuba bayaran dalam talian.");
  await expect(notes).not.toContainText("Mahu mencuba");

  await go(manager, session);
  await expect(button(manager.locator("#notes"), /^Delete/), "a manager has no button for the note of a coach").toHaveCount(0);

  await button(notes, "Delete: Private note about Zaleha binti Ujian").click();
  await saved(coach, "Note deleted.");
  await expect(notes).toContainText("No private note");
  await coach.reload();
  await expect(coach.locator("#notes")).not.toContainText("bayaran dalam talian");
});

test("a person the organisation knows joins a second programme with the same record", async () => {
  const { db } = ws.admin;
  const second = must(
    await db
      .from("programmes")
      .insert({ organisation_id: ws.orgId, code: "LANJUT", name: "Kursus Lanjutan", starts_on: addDays(today, -5), ends_on: addDays(today, 60), owner_id: ws.manager.id, target_enrolment: 10 })
      .select("id")
      .single(),
  );
  must(await db.from("programme_managers").insert({ organisation_id: ws.orgId, programme_id: second.id, user_id: ws.manager.id }).select());
  must(
    await ws.manager.db
      .from("cohorts")
      .insert({ organisation_id: ws.orgId, programme_id: second.id, code: "LJ-1", name: "Kumpulan Lanjutan", starts_on: addDays(today, -5), ends_on: addDays(today, 60), target_enrolment: 10 })
      .select(),
  );
  const people = must(await ws.manager.db.from("participants").select("id")).length;

  await go(manager, `/participants/${person.participantId}`);
  await button(manager, "Enrol in another programme").click();
  const dialog = manager.getByRole("dialog");
  await expect(dialog.getByLabel("Cohort").getByRole("option"), "only programmes without this person").toHaveText(["Kursus Lanjutan: LJ-1 Kumpulan Lanjutan"]);
  await button(dialog, "Enrol participant").click();
  await saved(manager, "Enrolled in the programme.");
  await expect(manager.locator("#enrolments")).toContainText("Kursus Lanjutan");
  await expect(manager.locator("#enrolments")).toContainText("Kumpulan Satu");
  await expect(button(manager, "Enrol in another programme"), "there is no third programme").toHaveCount(0);
  expect(must(await ws.manager.db.from("participants").select("id")).length, "no second record of the same person").toBe(people);
});

test("a version of a questionnaire is retired and used again", async () => {
  const versionInUse = async () => {
    await go(manager, `/assessments/record?enrolment=${person.enrolmentId}&wave=baseline`);
    return manager.getByRole("main").getByText(/^Knowledge score, version \d$/).textContent();
  };
  await go(manager, `/assessments/templates/${ws.versionId}`);
  await button(manager, "Create a new version").click();
  await expect(manager.getByRole("heading", { level: 1 })).toHaveText("Knowledge score, version 2");
  await button(manager, "Publish").click();
  await button(manager.getByRole("dialog"), "Publish").click();
  await saved(manager, "This version is in use.");
  const second = new URL(manager.url()).pathname;
  expect(await versionInUse()).toBe("Knowledge score, version 2");

  await go(manager, second);
  await button(manager, "Retire").click();
  await saved(manager, "This version is retired. Its answers stay available.");
  await expect(manager.getByText("Retired", { exact: true })).toBeVisible();
  expect(await versionInUse(), "new answers go to the version that is still in use").toBe("Knowledge score, version 1");
  await go(manager, second);
  await button(manager, "Use again").click();
  await saved(manager, "This version is in use.");
  expect(await versionInUse()).toBe("Knowledge score, version 2");
});

test("a measure gets another name and is switched off and on", async () => {
  const form = `/outcomes/record?enrolment=${person.enrolmentId}`;
  await go(admin, "/settings/measures");
  await button(admin, "Rename Monthly sales").click();
  let dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Name in English").fill("Sales in the month");
  await dialog.getByLabel("Name in Bahasa Melayu").fill("Jualan dalam sebulan");
  await button(dialog, "Save").click();
  await saved(admin, "Saved.");
  await go(coach, form);
  await expect(coach.getByText("Sales in the month").first()).toBeVisible();

  await button(admin, "Switch off Sales in the month").click();
  dialog = admin.getByRole("dialog");
  await expect(dialog).toContainText("Answers already recorded are kept.");
  await button(dialog, "Switch off").click();
  await saved(admin, "Measure switched off.");
  await expect(admin.getByRole("row", { name: /Sales in the month/ })).toContainText("Switched off");
  await go(coach, form);
  await expect(coach.getByText("Monthly net profit").first()).toBeVisible();
  await expect(coach.getByText("Sales in the month"), "a measure that is off is not asked").toHaveCount(0);

  await button(admin, "Switch on Sales in the month").click();
  await button(admin.getByRole("dialog"), "Switch on").click();
  await saved(admin, "Measure switched on.");
  await go(coach, form);
  await expect(coach.getByText("Sales in the month").first()).toBeVisible();
});

test("a platform administrator takes an invitation back, and cannot demand two steps without using them", async ({ browser }) => {
  const email = `salah.${ws.tag}@ujian.example`;
  await go(platform, "/platform");
  const organisation = platform.locator(`#ujian-${ws.tag}`);
  await organisation.getByText("Invite an administrator").click();
  await organisation.getByLabel("Email address").fill(email);
  await button(organisation, "Create invitation link").click();
  const link = new URL(await organisation.getByTestId("invitation-link").inputValue()).pathname;
  const visitor = await (await browser.newContext()).newPage();
  await go(visitor, link);
  await expect(visitor.getByLabel("Full name")).toBeVisible();

  await button(organisation, `Withdraw the invitation for ${email}`).click();
  await button(platform.getByRole("dialog"), "Withdraw").click();
  await saved(platform, "Invitation withdrawn.");
  await expect(button(organisation, `Withdraw the invitation for ${email}`)).toHaveCount(0);
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("This invitation cannot be used");
  await expect(visitor.getByLabel("Full name")).toHaveCount(0);
  await visitor.context().close();

  // Otherwise this person would be the first one locked out. The rule itself is tried in the integration tests, because it holds for everyone.
  await button(platform, "Make it a rule").click();
  await button(platform.getByRole("dialog"), "Make it a rule").click();
  await expect(platform.getByRole("dialog").getByText("Set up two-step sign-in for your own account first. After that you can make it a rule for others.")).toBeVisible();
});
