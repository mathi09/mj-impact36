import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, DEFAULT_PASSWORD } from "../../scripts/demo/data";
import { signIn as signInToDatabase } from "../../scripts/lib/local";
import { expectNoSidewaysScroll, go, openAs, PHONE } from "./helpers";

/**
 * Reads the specified results of the 24-person demonstration off the screen:
 * dashboard, report, funder copy and print, in both languages.
 * Changes nothing. Needs: npm run seed:demo
 */
test.describe.configure({ mode: "serial" });

const password = process.env.DEMO_PASSWORD ?? DEFAULT_PASSWORD;
const PAIRS = [
  ["2", "3 → 9", "+6"],
  ["4", "4 → 8", "+4"],
  ["1", "4 → 9", "+5"],
  ["3", "5 → 9", "+4"],
  ["8", "5 → 10", "+5"],
  ["2", "6 → 9", "+3"],
] as const;

let programme: string;
let approved: string;
let draft: string;
let manager: Page;
let admin: Page;

test.beforeAll(async ({ browser }) => {
  const db = await signInToDatabase(ACCOUNTS.manager.email, password).catch(() => {
    throw new Error("The demonstration is missing. Run: npm run seed:demo");
  });
  programme = (await db.from("programmes").select("id").eq("code", "KDEP").single()).data!.id;
  const reports = (await db.from("reports").select("id, status, language").eq("programme_id", programme)).data!;
  approved = reports.find((r) => r.status === "approved" && r.language === "en")!.id;
  draft = reports.find((r) => r.status === "draft" && r.language === "ms")!.id;
  [manager, admin] = await Promise.all([openAs(browser, ACCOUNTS.manager.email, { password }), openAs(browser, ACCOUNTS.admin.email, { password })]);
});

const language = (page: Page, value: "en" | "ms") => page.context().addCookies([{ name: "mji_lang", value, url: new URL("/", page.url()).href }]);

/** One headline number, found by its label. The whole tile opens the records behind it. */
const tile = (page: Page, label: string) => page.locator("main .card").filter({ has: page.getByRole("heading", { name: label, exact: true }) }).filter({ has: page.getByRole("link", { name: label, exact: true }) });

async function expectPairs(page: Page): Promise<void> {
  const rows = page.getByRole("table", { name: /^(Scores before and after|Skor sebelum dan selepas)$/ }).getByRole("row");
  for (const [people, scores, gain] of PAIRS) {
    const row = rows.filter({ hasText: scores });
    await expect(row, scores).toHaveCount(1);
    await expect(row.getByRole("rowheader"), scores).toHaveText(new RegExp(`^${people}\\b`));
    await expect(row, scores).toContainText(gain);
  }
}

test("the dashboard shows the specified results in English and Bahasa Melayu", async () => {
  const main = manager.locator("main");
  await language(manager, "en");
  await go(manager, `/overview?programme=${programme}`);
  for (const text of [
    "Target 24",
    "83.33%",
    "20 of 24 eligible participants",
    "+4.55 points",
    "From 4.65 to 9.20, for the same 20 people",
    "20 of 20 (100.00%)",
    "18 of 20 (90.00%) met this target.",
    "20 of 20 (100.00%) met this target.",
    "2 people have a score before but not after.",
    "1 person has a score after but not before.",
    "1 person has neither score.",
  ]) {
    await expect(main.getByText(text).first(), text).toBeVisible();
  }
  await expect(tile(manager, "Enrolled")).toContainText(/^Enrolled\s*24\s*Target 24$/);
  await expectPairs(manager);

  await language(manager, "ms");
  await manager.setViewportSize(PHONE);
  await go(manager, `/overview?programme=${programme}`);
  for (const text of ["83.33%", "20 daripada 24 peserta yang layak", "+4.55 mata", "Daripada 4.65 kepada 9.20, bagi 20 orang yang sama"]) {
    await expect(main.getByText(text).first(), text).toBeVisible();
  }
  await expectPairs(manager);
  await expectNoSidewaysScroll(manager);
  await manager.setViewportSize({ width: 1280, height: 800 });
  await language(manager, "en");
});

test("every count on the dashboard opens a list with exactly that many people", async () => {
  await go(manager, `/overview?programme=${programme}`);
  await expect(tile(manager, "Enrolled")).toBeVisible();
  const counts = await manager
    .locator('main a[href^="/participants?"]')
    .evaluateAll((links) => links.map((a) => ({ href: a.getAttribute("href")!, text: (a as HTMLElement).innerText.trim().replace(/^\d+-day follow-up: /, "") })).filter((l) => /^\d/.test(l.text)));
  expect(counts.length).toBeGreaterThan(8);
  // On the tiles the link is the label, with the number beside it.
  for (const [label, people] of [["Enrolled", 24], ["Matched assessments", 20], ["Mean gain", 20]] as const) {
    counts.push({ href: (await tile(manager, label).getByRole("link").getAttribute("href"))!, text: `${people} (${label})` });
  }
  const wrong: string[] = [];
  for (const { href, text } of counts) {
    await go(manager, href);
    const expected = Number(/^\d+/.exec(text)![0]);
    const shown = expected === 0 ? 0 : Number(/^\d+/.exec((await manager.getByRole("status").filter({ hasText: /^\d+ participants?$/ }).textContent()) ?? "")?.[0]);
    const rows = await manager.locator("main table tbody tr").count();
    if (shown !== expected || rows !== expected) wrong.push(`${text}: ${href} shows ${shown} with ${rows} rows`);
  }
  expect(wrong).toEqual([]);
});

test("the approved report and the funder copy show the same results", async ({ browser }) => {
  const funder = await openAs(browser, ACCOUNTS.funder.email, { password });
  await language(admin, "en");
  for (const [page, path, internal] of [
    [admin, `/reports/${approved}`, true],
    [admin, `/reports/${approved}?copy=funder`, false],
    [funder, `/shared-reports/${approved}`, false],
  ] as const) {
    await go(page, path);
    const copy = page.getByTestId("report-copy");
    for (const text of [
      "20 of 24 eligible participants",
      "83.33%",
      "+4.55 points",
      "From 4.65 to 9.20, for the same 20 people",
      "18 of 20 (90.00%)",
      "20 of 20 (100.00%)",
      "A before and after comparison alone does not show that the programme caused it.",
    ]) {
      await expect(copy.getByText(text).first(), `${path}: ${text}`).toBeVisible();
    }
    // Pairs of one, two or three people stay inside the organisation.
    if (internal) await expectPairs(page);
    else await expect(copy.getByText("3 → 9")).toHaveCount(0);
  }
  await funder.context().close();
});

test("a draft in Bahasa Melayu shows the same results, whatever the language of the screen", async () => {
  await go(admin, `/reports/${draft}`);
  const copy = admin.getByTestId("report-copy");
  for (const text of ["20 daripada 24 peserta yang layak", "83.33%", "+4.55 mata", "18 daripada 20 (90.00%)", "20 daripada 20 (100.00%)"]) {
    await expect(copy.getByText(text).first(), text).toBeVisible();
  }
  await expect(copy).not.toContainText(/\b(Enrolled|Matched|Mean|Before|After)\b/);
});

test("a report prints on A4 without the controls of the screen", async () => {
  await go(admin, `/reports/${approved}?copy=funder`);
  await admin.emulateMedia({ media: "print" });
  await expect(admin.getByRole("navigation").first()).toBeHidden();
  await expect(admin.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  // Safari keeps the layout of a wide window while it prints. The report has to use the whole width all the same.
  expect((await admin.getByTestId("report-copy").boundingBox())!.width, "the whole width").toBe(admin.viewportSize()!.width);
  await expect(admin.getByTestId("report-copy").getByText("+4.55 points").first()).toBeVisible();
  await expect(admin.getByRole("table").first(), "digits that can be copied from the file").toHaveCSS("font-variant-numeric", "normal");
  const pdf = (await admin.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
  await admin.emulateMedia({ media: null });
  const sizes = [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => `${Math.round(Number(m[1]))}x${Math.round(Number(m[2]))}`);
  expect(new Set(sizes), "A4 in points").toEqual(new Set(["595x842"]));
  expect(sizes.length, "pages").toBeGreaterThan(2);
  expect(sizes.length, "pages").toBeLessThan(10);
});
