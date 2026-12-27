import { expect, test, type Page } from "@playwright/test";
import { must } from "../../src/data/client";
import { addDays, malaysianDate } from "../../src/domain/dates";
import { createWorkspace, enrol, type Workspace } from "../helpers/workspace";
import { accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, PHONE } from "./helpers";

test.describe.configure({ mode: "serial" });

let ws: Workspace;
let manager: Page;
let heading: string;
const agreed = addDays(malaysianDate(), -10);

const file = (name: string, lines: string[]) => ({ name, mimeType: "text/csv", buffer: Buffer.from(`\ufeff${[heading, ...lines].join("\r\n")}\r\n`) });
const line = (name: string, phone = "", reference = "", more: { district?: string; research?: string } = {}) =>
  [name, phone, reference, more.district ?? "", "35-44", "Handicraft", "Idea", "ms", "yes", "yes", more.research ?? "no", "no", "", agreed].join(",");
const participants = async () => must(await ws.manager.db.from("participants").select("id").eq("organisation_id", ws.orgId)).length;

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Import");
  await enrol(ws, ws.cohortA, "Salmah Contoh", { phone: "+60121110001" });
  await enrol(ws, ws.cohortA, "Noraini Contoh");
  await enrol(ws, ws.cohortA, "Rokiah Contoh", { phone: "+60121110003" });
  manager = await openAs(browser, ws.manager.email);
});

test("the template can be downloaded and read back", async () => {
  await go(manager, "/participants/import");
  const [download] = await Promise.all([manager.waitForEvent("download"), manager.getByRole("link", { name: "Download the template" }).click()]);
  expect(download.suggestedFilename()).toBe("participant-template.csv");
  const text = Buffer.concat(await (await download.createReadStream()).toArray()).toString("utf8");
  expect(text.startsWith("\ufeffFull name,Mobile number,")).toBe(true);
  heading = text.slice(1).split("\r\n")[0]!;
});

test("a file with mistakes is refused, or previewed row by row", async () => {
  await go(manager, "/participants/import");
  await manager.getByLabel("CSV file").setInputFiles({ name: "old.csv", mimeType: "text/csv", buffer: Buffer.from([0x6e, 0x61, 0x6d, 0x61, 0x0a, 0xe9, 0x0a]) });
  await expect(manager.getByText("This file is not saved as UTF-8")).toBeVisible();
  await manager.getByLabel("CSV file").setInputFiles(file("broken.csv", [Array(20).fill("x").join(",")]));
  await expect(manager.getByText("Row 2 of the file has more columns than the header")).toBeVisible();

  await manager.getByLabel("Cohort").selectOption({ label: "UJ-B Kumpulan Dua" });
  await manager.getByLabel("CSV file").setInputFiles(
    file("list.csv", [
      line("Zainab Contoh", "012-111 0010", "R-10"),
      line("Salmah Contoh", "012-111 0001"),
      line("Noraini Contoh"),
      line("Another Contoh", "012-111 0003"),
      line("", "12345", "900101-02-5678", { district: "Atlantis", research: "perhaps" }),
      line("zainab  contoh", "+60 12 111 0010", "R-10"),
      line("=HYPERLINK(1)", "012-111 0011"),
      line("Zainab Contoh", "012-111 0012"),
      line("Siti 900101-02-5678"),
    ]),
  );
  await expect(manager.getByText("9 rows found")).toBeVisible();
  await expect(manager.getByLabel("Full name")).toHaveValue("0");
  await expect(manager.getByText("Example: Zainab Contoh")).toBeVisible();
  await button(manager, "Check the file").click();
  await expect(manager.getByRole("heading", { level: 1, name: "Check this import" })).toBeVisible();
  expect(await participants(), "nothing is saved before confirmation").toBe(3);
  expect(await accessibilityProblems(manager)).toEqual([]);

  const problems = manager.getByRole("table", { name: "Rows with errors" }).getByRole("row").nth(1);
  await expect(problems).toContainText("Row 6");
  for (const text of ["The name is missing.", "not a Malaysian number", "identity card", "district is not in the list", "must be yes, no or empty"]) await expect(problems).toContainText(text);
  const plan = manager.getByRole("table", { name: "What will happen" });
  await expect(plan.getByRole("row").filter({ hasText: "Row 3" })).toContainText("Already enrolled in this programme");
  await expect(plan.getByRole("row").filter({ hasText: "Row 7" })).toContainText("Repeats row 2 of this file");
  await expect(manager.getByRole("table", { name: "Rows with errors" }).getByRole("row").filter({ hasText: "Row 10" })).toContainText("The name contains what looks like an identity card number.");
});

test("a shared name or phone waits for a person to decide", async () => {
  await expect(button(manager, "Confirm import")).toBeHidden();
  const byName = manager.getByRole("listitem").filter({ hasText: "A name alone is not enough" });
  await expect(byName.getByRole("button", { name: /Enrol the existing person/ })).toHaveCount(0);
  await byName.getByRole("button", { name: /Create a new participant/ }).click();
  await expect(byName).toHaveCount(0);
  const byPhone = manager.getByRole("listitem").filter({ hasText: "Same phone number" });
  await expect(byPhone).toContainText("Rokiah Contoh");
  await expect(byPhone.getByRole("button", { name: /Enrol the existing person/ }), "already enrolled").toHaveCount(0);
  await byPhone.getByRole("button", { name: /Skip this row/ }).click();
  await expect(byPhone).toHaveCount(0);
  // The same name twice in one file. Both rows are shown, so the details can be compared.
  const inFile = manager.getByRole("listitem").filter({ hasText: "Same name or phone number as row 2 of this file" });
  for (const text of ["row 2", "012-111 0010, R-10", "row 9", "012-111 0012"]) await expect(inFile).toContainText(text);
  await expect(inFile.getByRole("button", { name: /Enrol the existing person/ })).toHaveCount(0);
  await inFile.getByRole("button", { name: /Create a new participant/ }).click();
  await expect(inFile).toHaveCount(0);
  await manager.setViewportSize(PHONE);
  await expectNoSidewaysScroll(manager);
  await manager.setViewportSize({ width: 1280, height: 800 });

  await button(manager, "Confirm import").click();
  await expect(manager.getByRole("heading", { level: 1, name: "This import is finished" })).toBeVisible();
  await expect(manager.getByText("4 created, 0 enrolled from existing records, 3 skipped, 2 with errors").first()).toBeVisible();
  expect(await participants()).toBe(7);
  const kept = must(await ws.manager.db.from("import_rows").select("data").eq("organisation_id", ws.orgId));
  expect(kept.every((r) => r.data === null), "uploaded details are deleted").toBe(true);
});

test("importing the same list again adds nobody, even with another file name and order", async () => {
  await go(manager, "/participants/import");
  await manager.getByLabel("Cohort").selectOption({ label: "UJ-A Kumpulan Satu" });
  await manager.getByLabel("CSV file").setInputFiles(file("renamed.csv", [line("=HYPERLINK(1)", "012-111 0011"), line("ZAINAB CONTOH", "0121110010", "R-10"), line("Noraini Contoh")]));
  await button(manager, "Check the file").click();
  const plan = manager.getByRole("table", { name: "What will happen" });
  await expect(plan.getByText("Already imported earlier")).toHaveCount(3);
  await expect(manager.getByText("No row in this file would add or enrol anyone.")).toBeVisible();
  await expect(button(manager, "Confirm import")).toBeHidden();
  await button(manager, "Discard this import").click();
  await button(manager.getByRole("dialog"), "Discard this import").click();
  await expect(manager.getByRole("heading", { level: 1, name: "This import was discarded" })).toBeVisible();
  expect(await participants()).toBe(7);
});

test("people added after the check are noticed before anything is imported", async () => {
  await go(manager, "/participants/import");
  await manager.getByLabel("Cohort").selectOption({ label: "UJ-A Kumpulan Satu" });
  await manager.getByLabel("CSV file").setInputFiles(file("waiting.csv", [line("Rohani Contoh", "012-111 0020", "R-20"), line("Suraya Contoh", "012-111 0021", "R-21")]));
  await button(manager, "Check the file").click();
  await expect(manager.getByRole("table", { name: "What will happen" }).getByText("New participant")).toHaveCount(2);

  await enrol(ws, ws.cohortB, "Rohani Contoh", { reference: "R-20" });
  await button(manager, "Confirm import").click();
  await expect(manager.getByText("Nothing was imported yet. One row changed")).toBeVisible();
  await expect(manager.getByRole("row").filter({ hasText: "Rohani Contoh" })).toContainText("Already enrolled in this programme");
  expect(await participants()).toBe(8);
  await button(manager, "Confirm import").click();
  await expect(manager.getByRole("heading", { level: 1, name: "This import is finished" })).toBeVisible();
  await expect(manager.getByText("1 created, 0 enrolled from existing records, 1 skipped, 0 with errors").first()).toBeVisible();
  await expect(manager.getByText("Nothing was imported yet")).toHaveCount(0);
  expect(await participants()).toBe(9);
});

test("a registration reference belongs to one person", async () => {
  const { participantId } = await enrol(ws, ws.cohortB, "Halimah Contoh", { reference: "R-30" });
  await go(manager, `/participants/${participantId}/edit`);
  await manager.getByLabel("Full name").fill("Halimah Contoh Baru");
  await manager.getByLabel("Registration reference").fill("r-20");
  await button(manager, "Save").click();
  await expect(manager.getByText("This registration reference already belongs to another participant.")).toBeVisible();
  expect(must(await ws.manager.db.from("participant_identities").select("full_name").eq("participant_id", participantId).single()).full_name, "nothing is half saved").toBe("Halimah Contoh");
});

test("a list of 2,000 people is checked and imported in reasonable time", async () => {
  await go(manager, "/participants/import");
  await manager.getByLabel("Cohort").selectOption({ label: "UJ-A Kumpulan Satu" });
  const rows = Array.from({ length: 2000 }, (_, i) => line(`Peserta Contoh ${i}`, `013${String(1_000_000 + i)}`, `B-${i}`));
  await manager.getByLabel("CSV file").setInputFiles(file("large.csv", rows));
  let start = Date.now();
  await button(manager, "Check the file").click();
  await expect(manager.getByRole("heading", { level: 1, name: "Check this import" })).toBeVisible({ timeout: 25_000 });
  const checked = Date.now() - start;
  start = Date.now();
  await button(manager, "Confirm import").click();
  await expect(manager.getByRole("heading", { level: 1, name: "This import is finished" })).toBeVisible({ timeout: 25_000 });
  test.info().annotations.push({ type: "time", description: `check ${checked} ms, confirm ${Date.now() - start} ms` });
  console.log(`2,000 rows: check ${checked} ms, confirm ${Date.now() - start} ms`);
  const { count } = await ws.manager.db.from("enrolments").select("id", { count: "exact", head: true }).eq("cohort_id", ws.cohortA);
  expect(count).toBe(2004);
});
