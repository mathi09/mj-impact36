import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { maybe, must } from "../../src/data/client";
import { addDays, malaysianDate, monthStart } from "../../src/domain/dates";
import { sha256 } from "../../src/lib/tokens";
import { ALL_GRANTED, createWorkspace, enrol, score, stored, type Workspace } from "../helpers/workspace";
import { accessibilityProblems, button, chooseFile, expectNoSidewaysScroll, go, openAs, PHONE, saved } from "./helpers";

/** Scores and business values from a file: template, check, conflicts and confirmation. */
test.describe.configure({ mode: "serial" });

let ws: Workspace;
let manager: Page;
let heading: string;
const people = {} as Record<"aminah" | "betty" | "chong" | "devi" | "farid", { code: string; enrolmentId: string }>;
const PAGE = "/assessments/import";
const asked = addDays(malaysianDate(), -12);
const month = monthStart(asked, -1).slice(0, 7);
/** The date as somebody in Malaysia types it. */
const typed = asked.split("-").map(Number).reverse().join("/");

const file = (name: string, lines: string[], head = heading) => ({ name, mimeType: "text/csv", buffer: Buffer.from(`\ufeff${[head, ...lines].join("\r\n")}\r\n`) });
const fact = (page: Page, label: string) => page.locator("dl > div").filter({ hasText: label }).locator("dd");
const post = async (who: keyof typeof people) =>
  must(await ws.manager.db.from("assessments").select("state, total_score").eq("enrolment_id", people[who].enrolmentId).eq("wave_id", ws.waves.post!).eq("status", "finalised")).map((a) => a.total_score ?? a.state);

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("Fail Jawapan");
  const add = async (key: keyof typeof people, name: string, cohort: string, more = {}) => {
    const { participantId, enrolmentId } = await enrol(ws, cohort, name, more);
    people[key] = { enrolmentId, code: must(await ws.manager.db.from("participants").select("code").eq("id", participantId).single()).code };
  };
  await add("aminah", "Aminah Contoh", ws.cohortA);
  await add("betty", "Betty Contoh", ws.cohortA);
  await add("chong", "Chong Contoh", ws.cohortB);
  await add("devi", "Devi Contoh", ws.cohortB, { consents: { ...ALL_GRANTED, programme_monitoring: "declined" } });
  await add("farid", "Farid Contoh", ws.cohortB);
  for (const [who, before] of [["aminah", 4], ["betty", 5], ["chong", 3]] as const) await score(ws, people[who].enrolmentId, "baseline", before, -40);
  await score(ws, people.betty.enrolmentId, "post", 6, -12);
  await score(ws, people.chong.enrolmentId, "post", 7, -12);
  manager = await openAs(browser, ws.manager.email);
});

test("the template lists the people whose answers may be used, by code and without names", async () => {
  await go(manager, "/assessments");
  await manager.getByRole("link", { name: "Import from a file" }).click();
  await expect(manager.getByRole("heading", { level: 1, name: "Import answers" })).toBeVisible();
  const [download] = await Promise.all([manager.waitForEvent("download"), manager.getByRole("link", { name: "Download the template" }).click()]);
  expect(download.suggestedFilename()).toBe("answer-template-UJIAN.csv");
  const text = Buffer.concat(await (await download.createReadStream()).toArray()).toString("utf8");
  const [first, ...rows] = text.slice(1).trimEnd().split("\r\n");
  expect(first).toBe(
    "Participant code,Cohort,Date of the answers,Score,Monthly sales,Monthly net profit,Digital practices adopted,Confidence in selling online,Business challenges,Month of the business values,Source of the business values,Evidence note",
  );
  expect(rows.map((r) => r.split(",").slice(0, 2))).toEqual([
    [people.aminah.code, "UJ-A"],
    [people.betty.code, "UJ-A"],
    [people.chong.code, "UJ-B"],
    [people.farid.code, "UJ-B"],
  ]);
  expect(text).not.toContain("Contoh");
  heading = first!;
});

const answers = () => [
  `${people.aminah.code},UJ-A,${typed},8,"1,200.50",-50,3,7,Finding customers|Pricing and costs,${month},Self-reported,Sales book`,
  `${people.betty.code},UJ-A,${typed},9`,
  `${people.chong.code},UJ-B,${typed},7`,
  `${people.devi.code},UJ-B,${typed},5`,
  `UJ-9999,UJ-B,${typed},5`,
  `${people.farid.code},UJ-B,${typed},seven,,,,,,soon`,
  `${people.farid.code},UJ-B`,
  `${people.aminah.code},UJ-A,${typed},9`,
];

test("a file is checked row by row, and nothing is saved yet", async () => {
  await go(manager, PAGE);
  await expect(button(manager, "Check the file")).toHaveCount(0);
  await manager.getByLabel("CSV file").setInputFiles(file("answers.csv", answers()));
  await expect(manager.getByText("8 rows found")).toBeVisible();
  await expect(manager.getByLabel("Participant code")).toHaveValue("0");
  await expect(manager.getByLabel("Date of the answers")).toHaveValue("2");
  await expect(manager.getByText(`Example: ${typed}`)).toBeVisible();
  // The point is asked for, and never guessed.
  await button(manager, "Check the file").click();
  await expect(manager.getByText("Choose one.", { exact: true })).toBeVisible();
  await manager.getByLabel("Measurement point").selectOption({ label: "After training" });
  await button(manager, "Check the file").click();

  await expect(manager.getByText("Result for After training. Nothing is saved yet.")).toBeVisible();
  for (const [label, value] of [["New scores", "2"], ["New business values", "5"], ["Already on record, the same", "1"], ["On record, but different", "1"], ["Rows with errors", "3"]] as const) {
    await expect(fact(manager, label), label).toHaveText(value);
  }
  await expect(manager.getByText("1 row has no answers in the chosen columns. It is skipped.")).toBeVisible();
  await expect(manager.getByText(`1 person has not given permission for programme monitoring. The answers can be saved, but they are left out of every calculation: Devi Contoh (${people.devi.code}).`)).toBeVisible();
  const wrong = manager.getByRole("table", { name: "Rows with errors" }).getByRole("row");
  await expect(wrong.nth(1)).toContainText("Nobody with this code is enrolled in this programme.");
  await expect(wrong.nth(2)).toContainText("Score: This is not a number.");
  await expect(wrong.nth(2)).toContainText("In the file: seven");
  await expect(wrong.nth(3)).toContainText("Row 2 already has an answer from the same person for the same question.");
  await expect(manager.getByRole("table", { name: "Answers that differ from the record" }).getByRole("row").nth(1)).toHaveText(/3\s*Betty Contoh \(UJ-\d+\)\s*Score\s*6\s*9/);
  expect([await post("aminah"), await post("betty"), await post("farid")]).toEqual([[], [6], []]);

  expect(await accessibilityProblems(manager)).toEqual([]);
  await manager.setViewportSize(PHONE);
  await expectNoSidewaysScroll(manager);
  await manager.setViewportSize({ width: 1280, height: 800 });
});

test("only new answers are saved, and the figures follow", async () => {
  await button(manager, "Save the answers").click();
  await saved(manager, "Saved: 2 scores and 5 business values.");
  await expect(manager.getByText("Saved for After training")).toBeVisible();
  expect([await post("aminah"), await post("betty"), await post("chong"), await post("devi"), await post("farid")]).toEqual([[8], [6], [7], [5], []]);
  const values = must(await ws.manager.db.from("outcome_records").select("value, codes, reference_month, source, evidence_note, asked_on, indicator:outcome_indicators(code)").eq("enrolment_id", people.aminah.enrolmentId));
  const kept = { source: "self_reported", evidence_note: "Sales book", asked_on: asked };
  expect(Object.fromEntries(values.map(({ indicator, ...v }) => [indicator.code, v]))).toEqual({
    monthly_sales: { ...kept, value: 1200.5, codes: null, reference_month: `${month}-01` },
    monthly_net_profit: { ...kept, value: -50, codes: null, reference_month: `${month}-01` },
    digital_practices: { ...kept, value: 3, codes: null, reference_month: null },
    confidence: { ...kept, value: 7, codes: null, reference_month: null },
    business_challenges: { ...kept, value: null, codes: ["customers", "pricing"], reference_month: null },
  });
  await go(manager, "/overview");
  // Three of the four people who gave permission now have both scores: 4 to 8, 5 to 6 and 3 to 7.
  await expect(manager.getByText("3 of 4 eligible participants", { exact: true })).toBeVisible();
  await expect(manager.locator("main")).toContainText("+3.00");
  await go(manager, PAGE);
  await expect(manager.getByRole("table", { name: "Earlier imports" }).getByRole("row").nth(1)).toContainText("2 scores, 5 business values");
});

test("the same file again adds nothing, and replacing an answer needs a reason", async () => {
  await manager.getByLabel("Measurement point").selectOption({ label: "After training" });
  await manager.getByLabel("CSV file").setInputFiles(file("answers.csv", answers()));
  await button(manager, "Check the file").click();
  await expect(fact(manager, "New scores")).toHaveText("0");
  await expect(fact(manager, "Already on record, the same")).toHaveText("8");
  await expect(button(manager, "Save the answers")).toBeDisabled();
  await manager.getByLabel("Replace the answers on record with those in the file").check();
  await button(manager, "Save the answers").click();
  await expect(manager.getByText("Enter a reason.")).toBeVisible();
  expect(await post("betty")).toEqual([6]);
  await manager.getByRole("textbox", { name: "Reason for the correction" }).fill("The paper form says 9");
  // Enter saves. It does not start another check.
  await manager.keyboard.press("Enter");
  await saved(manager, "Saved: 1 score.");
  await expect(manager.getByText("1 score. 1 of them replaced an earlier answer.")).toBeVisible();
  await expect(manager.getByRole("table", { name: "Earlier imports" }).getByRole("row").nth(1)).toContainText("1 score, 1 of them replaced an earlier answer");
  expect(await post("betty")).toEqual([9]);
  const [reason] = await stored("select correction_reason from public.assessments where enrolment_id = $1 and total_score = 9", [people.betty.enrolmentId]);
  expect(reason).toEqual({ correction_reason: "The paper form says 9" });
});

test("an answer that somebody records in the meantime is not overwritten", async () => {
  await go(manager, PAGE);
  await manager.getByLabel("Measurement point").selectOption({ label: "After training" });
  await manager.getByLabel("CSV file").setInputFiles(file("one.csv", [`${people.farid.code},6`], "Participant code,Score"));
  // This file has no column for the date, so one date is asked for the whole file.
  await expect(manager.getByLabel("Date of the answers")).toHaveValue("same");
  await button(manager, "Check the file").click();
  await expect(manager.getByText("Enter this.")).toBeVisible();
  await manager.locator("input[name='shared.date']").fill(asked);
  await button(manager, "Check the file").click();
  await expect(fact(manager, "New scores")).toHaveText("1");
  await score(ws, people.farid.enrolmentId, "post", 2, -12);
  await button(manager, "Save the answers").click();
  await expect(manager.getByText("Nothing was saved. The file or the record changed after the check.")).toBeVisible();
  await expect(manager.getByRole("table", { name: "Answers that differ from the record" }).getByRole("row").nth(1)).toContainText("Farid Contoh");
  expect(await post("farid")).toEqual([2]);
});

test("a file that changed on the computer after it was chosen never puts answers in the wrong place", async () => {
  const folder = await mkdtemp(join(tmpdir(), "jawapan-"));
  const path = join(folder, "changed.csv");
  const start = Math.floor(Date.now() / 1000);
  // Browsers compare the time in whole seconds, or only the length. A change that keeps both is sent, and the server has to notice it.
  const write = async (seconds: number, ...lines: string[]) => {
    await writeFile(path, `${lines.join("\n")}\n`);
    await utimes(path, start + seconds, start + seconds);
  };
  const again = manager.getByText("This file was changed or moved after you chose it. Choose it again.");
  const { farid, betty } = people;
  try {
    await write(0, "Participant code,Score", `${farid.code},2`);
    await go(manager, PAGE);
    await manager.getByLabel("Measurement point").selectOption({ label: "30-day follow-up" });
    await chooseFile(manager, "CSV file", path);
    await manager.locator("input[name='shared.date']").fill(asked);
    // The columns were matched, and now they are the other way round.
    await write(0, "Score,Participant code", `3,${farid.code}`);
    await button(manager, "Check the file").click();
    await expect(again).toBeVisible();
    // The same name can be chosen again. The date entered above is still there.
    await chooseFile(manager, "CSV file", path);
    await expect(manager.getByLabel("Participant code")).toHaveValue("1");
    await expect(again).toHaveCount(0);
    await expect(manager.locator("input[name='shared.date']")).toHaveValue(asked);
    // Closing the dialog without a choice keeps the file.
    const dialog = manager.waitForEvent("filechooser");
    await manager.getByLabel("CSV file").click();
    await dialog;
    await manager.getByLabel("CSV file").dispatchEvent("cancel");
    await button(manager, "Check the file").click();
    await expect(fact(manager, "New scores")).toHaveText("1");
    // Another score than the person has seen is not saved, and neither are more scores.
    await write(0, "Score,Participant code", `4,${farid.code}`);
    await button(manager, "Save the answers").click();
    await expect(manager.getByText("Nothing was saved. The file or the record changed after the check.")).toBeVisible();
    await expect(again).toHaveCount(0);
    await write(5, "Score,Participant code", `4,${farid.code}`, `5,${betty.code}`);
    await button(manager, "Save the answers").click();
    await expect(again).toBeVisible();
    await chooseFile(manager, "CSV file", path);
    await expect(again).toHaveCount(0);
    await expect(manager.getByText("2 rows found")).toBeVisible();
    await rm(path);
    await button(manager, "Check the file").click();
    await expect(again).toBeVisible();
    expect(must(await ws.manager.db.from("assessments").select("id").eq("wave_id", ws.waves.fu30!))).toEqual([]);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("a result names the point it was made for, even if the form shows another one by then", async () => {
  await go(manager, PAGE);
  const point = manager.getByLabel("Measurement point");
  await point.selectOption({ label: "30-day follow-up" });
  await manager.getByLabel("CSV file").setInputFiles(file("one.csv", [`${people.farid.code},UJ-B,${typed},3`]));
  // Only a score was filled in, so nobody is asked for the month of a business value.
  await expect(manager.getByText("1 row found")).toBeVisible();
  await expect(manager.getByLabel("Month of the business values")).toHaveCount(0);
  // Somebody changes the form while the answer is on its way.
  await manager.route(`**${PAGE}`, async (route) => {
    await point.selectOption({ label: "90-day follow-up" });
    await route.continue();
  });
  await button(manager, "Check the file").click();
  await expect(manager.getByText("Result for 30-day follow-up.")).toBeVisible();
  await manager.unroute(`**${PAGE}`);
  // The person looked at another point than the form shows now, so nothing is saved.
  await button(manager, "Save the answers").click();
  await expect(manager.getByText("Result for 90-day follow-up.")).toBeVisible();
  await expect(manager.getByText("Nothing was saved. The file or the record changed after the check.")).toBeVisible();
  expect(must(await ws.manager.db.from("assessments").select("id").in("wave_id", [ws.waves.fu30!, ws.waves.fu90!]))).toEqual([]);
});

test("a phone in Bahasa Melayu reads a file with Malay headings and answers", async ({ browser }) => {
  const phone = await openAs(browser, ws.manager.email, { phone: true });
  await phone.context().addCookies([{ name: "mji_lang", value: "ms", url: new URL("/", phone.url()).href }]);
  await go(phone, PAGE);
  await phone.getByLabel("Tempoh pengukuran").selectOption({ label: "Susulan 30 hari" });
  await phone.getByLabel("Fail CSV").setInputFiles(
    file(
      "jawapan.csv",
      [`${people.aminah.code};${typed};enggan;RM 900;tiada jawapan;Tiada cabaran utama;${month};Dilihat dalam dokumen`, `${people.betty.code};${typed};tiada;;;hujan;;`],
      "Kod peserta;Tarikh jawapan;Skor;Jualan bulanan;Untung bersih bulanan;Cabaran perniagaan;Bulan nilai perniagaan;Sumber nilai perniagaan",
    ),
  );
  await button(phone, "Semak fail").click();
  await expect(fact(phone, "Skor baharu")).toHaveText("1");
  await expect(fact(phone, "Nilai perniagaan baharu")).toHaveText("3");
  const wrong = phone.getByRole("table", { name: "Baris dengan ralat" });
  await expect(wrong).toContainText("Ini bukan nombor. Jika tiada nombor, tulis Enggan atau Tiada jawapan.");
  await expect(wrong).toContainText("Ini bukan salah satu jawapan bagi ukuran ini.");
  await expectNoSidewaysScroll(phone);
  expect(await accessibilityProblems(phone)).toEqual([]);
  await button(phone, "Simpan jawapan").click();
  await saved(phone, "Disimpan: 1 skor dan 3 nilai perniagaan.");
  await phone.context().close();
});

test("a file with 2,000 people is checked and saved in reasonable time", async () => {
  test.setTimeout(100_000);
  const rows = Array.from({ length: 1995 }, (_, i) => ({
    row_number: i + 2,
    fingerprint: sha256(`${ws.tag} ${i}`),
    errors: [],
    data: { full_name: `Peserta Contoh ${i}`, consents: { programme_monitoring: "granted" }, consent_date: asked },
  }));
  const batch = must(await ws.manager.db.rpc("stage_import", { p_cohort: ws.cohortA, p_file_name: "senarai.csv", p_file_hash: sha256(ws.tag), p_mapping: {}, p_rows: rows }));
  maybe(await ws.manager.db.rpc("commit_import", { p_batch: batch }));
  const codes = (await stored<{ code: string }>("select code from public.participants where organisation_id = $1 order by code", [ws.orgId])).map((r) => r.code);
  expect(codes).toHaveLength(2000);

  await go(manager, PAGE);
  await manager.getByLabel("Measurement point").selectOption({ label: "90-day follow-up" });
  await manager.getByLabel("CSV file").setInputFiles(file("large.csv", codes.map((code, i) => `${code},,${typed},${i % 11},${i},${i - 1000},${i % 50},${i % 11},capital,${month},documented,`)));
  let start = Date.now();
  await button(manager, "Check the file").click();
  await expect(fact(manager, "New scores")).toHaveText("2,000", { timeout: 30_000 });
  const checked = Date.now() - start;
  await expect(fact(manager, "New business values")).toHaveText("10,000");
  start = Date.now();
  await button(manager, "Save the answers").click();
  await expect(manager.getByText("Saved for 90-day follow-up")).toBeVisible({ timeout: 50_000 });
  console.log(`2,000 rows with 12,000 answers: check ${checked} ms, save ${Date.now() - start} ms`);
  const { count } = await ws.manager.db.from("outcome_records").select("id", { count: "exact", head: true }).eq("wave_id", ws.waves.fu90!);
  expect(count).toBe(10_000);
});
