import { expect, test, type Page } from "@playwright/test";
import { must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { createWorkspace, enrol, score, type Workspace } from "../helpers/workspace";
import { accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, saved } from "./helpers";

/** Programmes and years side by side: the same figures as the Overview, and nothing from a programme that is not one's own. */
test.describe.configure({ mode: "serial" });

const PAGE = "/programmes/compare";
const today = malaysianDate();
let ws: Workspace;
let other: Workspace;
let admin: Page;
let manager: Page;

/** Adds a programme with one cohort and gives back a workspace that points to it. */
async function addProgramme(code: string, name: string, start: string, managed: boolean): Promise<Workspace> {
  const { id } = must(
    await ws.admin.db
      .from("programmes")
      .insert({ organisation_id: ws.orgId, code, name, starts_on: start, ends_on: addDays(start, 60), owner_id: ws.admin.id })
      .select("id")
      .single(),
  );
  if (managed) must(await ws.admin.db.from("programme_managers").insert({ organisation_id: ws.orgId, programme_id: id, user_id: ws.manager.id }).select());
  const cohort = must(
    await ws.admin.db
      .from("cohorts")
      .insert({ organisation_id: ws.orgId, programme_id: id, code: `${code}-1`, name: `Kumpulan ${code}`, starts_on: start, ends_on: addDays(start, 60) })
      .select("id")
      .single(),
  );
  const waves = must(await ws.admin.db.from("programme_waves").select("id, code").eq("programme_id", id));
  return { ...ws, programmeId: id, cohortA: cohort.id, waves: Object.fromEntries(waves.map((w) => [w.code, w.id])) };
}

const section = (page: Page, title: string | RegExp) => page.locator("section").filter({ has: page.getByRole("heading", { name: title }) });
/** The cells of one row, without the first one. */
const cells = async (page: Page, title: string | RegExp, row: string) => {
  const found = section(page, title).getByRole("table").last().getByRole("row").filter({ hasText: row });
  await expect(found).toHaveCount(1);
  return (await found.getByRole("cell").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
};

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Banding");
  const pairs: [number, number | null][] = [[4, 7], [5, 5], [6, null]];
  for (const [i, [pre, post]] of pairs.entries()) {
    const { enrolmentId } = await enrol(ws, ws.cohortA, `Peserta Banding ${i + 1}`);
    await score(ws, enrolmentId, "baseline", pre, -40);
    if (post !== null) await score(ws, enrolmentId, "post", post, -20);
  }
  [admin, manager] = await Promise.all([openAs(browser, ws.admin.email), openAs(browser, ws.manager.email)]);
});

test("one programme alone is said to need a second one", async () => {
  await go(manager, "/programmes");
  await manager.getByRole("link", { name: "Compare programmes" }).click();
  await manager.waitForURL(new RegExp(`${PAGE}$`));
  await expect(manager.getByText("There is only one row so far. A comparison needs a second programme or year.")).toBeVisible();
  await expect(manager.getByText(/programme shown\. Choose which ones/)).toHaveCount(0);
});

test("two programmes stand side by side with the figures of their Overview", async () => {
  other = await addProgramme("LAMA", "Program Tahun Lalu", addDays(today, -400), true);
  for (const [i, [pre, post]] of ([[2, 8], [3, 7]] as const).entries()) {
    const { enrolmentId } = await enrol(other, other.cohortA, `Peserta Lama ${i + 1}`, { on: -400, db: ws.admin.db });
    await score(other, enrolmentId, "baseline", pre, -399, { db: ws.admin.db });
    await score(other, enrolmentId, "post", post, -390, { db: ws.admin.db });
  }
  await go(manager, PAGE);
  // Matched, median gain, improved, unchanged, went down.
  expect(await cells(manager, "Knowledge score, version 1", "UJIAN")).toEqual(["2 of 3 (66.67%) Fewer than 5 people", "+1.5", "1 of 2 (50.00%)", "1", "0"]);
  expect(await cells(manager, "Knowledge score, version 1", "LAMA")).toEqual(["2 of 2 (100.00%) Fewer than 5 people", "+5", "2 of 2 (100.00%)", "0", "0"]);
  // The programme that started first comes first.
  const chart = section(manager, "Knowledge score, version 1").getByRole("table").first();
  await expect(chart).toContainText(/LAMA Program Tahun Lalu2 people.*2\.50 → 7\.50.*\+5\.00UJIAN Program Ujian \w+2 people.*4\.50 → 6\.00.*\+1\.50$/);
  await expect(section(manager, "Business values")).toContainText("No business values to compare yet.");
  expect(await accessibilityProblems(manager)).toEqual([]);

  await section(manager, "Knowledge score, version 1").getByRole("link", { name: /^UJIAN/ }).click();
  await manager.waitForURL(/\/overview\?/);
  for (const text of ["2 of 3 eligible participants", "+1.50 points", "From 4.50 to 6.00, for the same 2 people"]) await expect(manager.locator("main").getByText(text).first(), text).toBeVisible();
});

test("years count people by the start of their cohort, and the choice stays in the address", async () => {
  await go(manager, PAGE);
  await manager.getByLabel("Compare", { exact: true }).selectOption("year");
  await manager.waitForURL(/by=year/);
  const lastYear = addDays(today, -400).slice(0, 4);
  const thisYear = addDays(today, -60).slice(0, 4);
  expect(await cells(manager, "Enrolment and attendance", lastYear)).toEqual(["2", "2", "0", "–", "–"]);
  expect(await cells(manager, "Enrolment and attendance", thisYear)).toEqual(["3", "3", "0", "–", "–"]);
  await expect(manager.getByText("People count in the year in which their cohort started.")).toBeVisible();
  await expectNoSidewaysScroll(manager);

  await manager.getByText("2 programmes shown. Choose which ones").click();
  await manager.getByRole("checkbox", { name: /^LAMA/ }).uncheck();
  await button(manager, "Show these programmes").click();
  await manager.waitForURL(/p=/);
  expect(new URL(manager.url()).searchParams.get("by")).toBe("year");
  await expect(manager.getByText("1 programme shown. Choose which ones")).toBeVisible();
  await expect(section(manager, "Enrolment and attendance").getByRole("row")).toHaveCount(2);
});

test("a point without second scores shows no matched assessments, never a zero", async () => {
  await go(manager, `${PAGE}?wave=fu30`);
  expect(await cells(manager, "Knowledge score, version 1", "UJIAN")).toEqual(["0 of 3 (0.00%)", "No matched assessments", "–", "–", "–"]);
  await expect(section(manager, "Knowledge score, version 1").getByRole("table")).toHaveCount(1);
});

test("a manager compares only their own programmes, also with a changed address", async () => {
  const hidden = await addProgramme("LAIN", "Program Orang Lain", addDays(today, -100), false);
  await go(admin, PAGE);
  await expect(admin.getByText("3 programmes shown. Choose which ones")).toBeVisible();
  await expect(admin.getByText("No score to show yet: LAIN Program Orang Lain.")).toBeVisible();
  await go(manager, PAGE);
  await expect(manager.getByText("2 programmes shown. Choose which ones")).toBeVisible();
  await expect(manager.getByText("LAIN")).toHaveCount(0);
  expect((await manager.goto(`${PAGE}?p=${ws.programmeId}&p=${hidden.programmeId}`))?.status()).toBe(404);
  expect((await manager.goto(`${PAGE}?p=not-an-id`))?.status()).toBe(404);
});

test("an archived programme can still be compared", async () => {
  await go(admin, `/programmes/${other.programmeId}`);
  await button(admin, "Archive").click();
  await button(admin.getByRole("dialog"), "Archive").click();
  await saved(admin, "Archived.");
  await go(manager, PAGE);
  await expect(section(manager, "Enrolment and attendance").getByRole("row").filter({ hasText: "LAMA" })).toContainText("Archived");
});
