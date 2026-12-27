import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { addExistingMember } from "../../scripts/lib/local";
import { codeFor, wrongCodeFor } from "../helpers/two-step";
import { createWorkspace, PASSWORD, stored, type Workspace } from "../helpers/workspace";
import { accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, ready, saved } from "./helpers";

/** Two-step sign-in, from switching it on to a lost phone. */
test.describe.configure({ mode: "serial" });

let ws: Workspace;
let other: Workspace;
let admin: Page;
let coach: Page;
let coachKey: string;

test.beforeAll(async ({ browser }) => {
  [ws, other] = await Promise.all([createWorkspace("Langkah"), createWorkspace("Langkah Kedua")]);
  await addExistingMember(other.admin.db, other.orgId, "programme_manager", { email: ws.manager.email, fullName: ws.manager.name }, ws.manager.id);
  [admin, coach] = await Promise.all([openAs(browser, ws.admin.email), openAs(browser, ws.coachA.email, { phone: true })]);
});

/** Goes through the set-up form and returns the key that the app on the phone would hold. */
async function setUp(page: Page, texts: { next: string; wrong: RegExp; on: string }): Promise<string> {
  await ready(page);
  await page.locator("input[name=current]").fill("salah-sama-sekali-1");
  await button(page, texts.next).click();
  await expect(page.locator("input[name=current]")).toHaveAttribute("aria-invalid", "true");
  await page.locator("input[name=current]").fill(PASSWORD);
  await button(page, texts.next).click();
  const key = (await page.getByTestId("two-step-key").innerText()).replaceAll(" ", "");
  expect(key).toMatch(/^[A-Z2-7]{32}$/);
  // The picture is drawn, and the link would open an app on this phone.
  await expect(page.getByRole("img")).toBeVisible();
  expect(await page.getByRole("img").evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(await page.locator("a[href^='otpauth:']").getAttribute("href")).toContain(key);
  expect(await accessibilityProblems(page)).toEqual([]);
  await expectNoSidewaysScroll(page);

  await page.locator("input[name=code]").fill(wrongCodeFor(key));
  await button(page, texts.on).click();
  await expect(page.getByText(texts.wrong)).toBeVisible();
  const code = codeFor(key);
  await page.locator("input[name=code]").fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await button(page, texts.on).click();
  return key;
}

async function rule(who: string): Promise<void> {
  await go(admin, "/settings/organisation");
  await admin.getByLabel("Who must use two-step sign-in").selectOption(who);
  await button(admin, "Save").click();
}

test("an administrator sets it up before making it a rule", async () => {
  await rule("staff");
  await expect(admin.getByRole("alert").filter({ hasText: "Set up two-step sign-in for your own account first." })).toBeVisible();

  await go(admin, "/account");
  const section = admin.locator("#two-step");
  await expect(section.getByText("Off", { exact: true })).toBeVisible();
  await section.getByRole("link", { name: "Set up two-step sign-in" }).click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Set up two-step sign-in");
  await setUp(admin, { next: "Next", wrong: /This code is not correct/, on: "Switch on" });
  await admin.waitForURL(/\/account/);
  await saved(admin, "Two-step sign-in is on.");
  await expect(section.getByText("On", { exact: true })).toBeVisible();
  await expect(section.getByRole("listitem")).toContainText("My phone");
  expect(await accessibilityProblems(admin)).toEqual([]);

  await rule("staff");
  await saved(admin, "Saved.");
  await go(admin, "/settings/members");
  const people = admin.getByRole("row");
  await expect(people.filter({ hasText: ws.admin.name })).toContainText("On");
  await expect(people.filter({ hasText: ws.coachA.name })).toContainText("Off");
});

test("a coach with an open page has to set it up on the phone before going on", async () => {
  await go(coach, "/more").catch(() => {});
  for (const path of ["/today", "/participants", "/account", "/"]) {
    await coach.goto(path);
    await expect(coach, path).toHaveURL(/\/two-step$/);
  }
  await button(coach, "Bahasa Melayu").click();
  await expect(coach.getByRole("heading", { level: 1 })).toHaveText("Sediakan log masuk dua langkah");
  await expect(coach.getByText(`Ditutup sehingga anda menyediakan log masuk dua langkah: ${ws.orgName}.`)).toBeVisible();
  coachKey = await setUp(coach, { next: "Seterusnya", wrong: /Kod ini tidak betul/, on: "Hidupkan" });
  await coach.waitForURL(/\/today/);
  await saved(coach, "Log masuk dua langkah telah dihidupkan.");
  await expect(coach.getByTestId("active-organisation")).toHaveText(ws.orgName);
});

test("signing in then asks for the code, and nothing opens without it", async () => {
  await go(coach, "/more");
  await button(coach, "Log keluar").last().click();
  await coach.waitForURL(/\/sign-in$/);
  await ready(coach);
  await coach.locator("input[name=email]").fill(ws.coachA.email);
  await coach.locator("input[name=password]").fill(PASSWORD);
  await coach.locator("form button[type=submit]").first().click();
  await coach.waitForURL(/\/sign-in\/code$/);
  await expect(coach.getByRole("heading", { level: 1 })).toHaveText("Masukkan kod daripada telefon anda");
  await ready(coach);
  expect(await accessibilityProblems(coach)).toEqual([]);
  await expectNoSidewaysScroll(coach);
  for (const path of ["/today", "/participants", "/two-step", "/account", "/sign-in", "/"]) {
    await coach.goto(path);
    await expect(coach, path).toHaveURL(/\/sign-in\/code$/);
  }

  await ready(coach);
  const code = coach.locator("input[name=code]");
  await code.fill("12345");
  await button(coach, "Teruskan").click();
  await expect(coach.getByText("Taip enam digit yang dipaparkan oleh aplikasi.")).toBeVisible();
  await code.fill(wrongCodeFor(coachKey));
  await button(coach, "Teruskan").click();
  await expect(coach.getByText(/Kod ini tidak betul/)).toBeVisible();
  await code.fill(codeFor(coachKey));
  await button(coach, "Teruskan").click();
  await coach.waitForURL(/\/today/);
});

test("guessing the code stops after five", async ({ browser }) => {
  const thief = await (await browser.newContext()).newPage();
  await thief.goto("/sign-in");
  await ready(thief);
  await thief.locator("input[name=email]").fill(ws.coachA.email);
  await thief.locator("input[name=password]").fill(PASSWORD);
  await thief.locator("form button[type=submit]").first().click();
  await thief.waitForURL(/\/sign-in\/code$/);
  await ready(thief);
  const attempt = async (code: string) => {
    await thief.locator("input[name=code]").fill(code);
    await button(thief, "Teruskan").click();
    await expect(button(thief, "Teruskan")).toBeEnabled();
    return thief.getByRole("alert").filter({ hasText: /\w/ }).first().innerText();
  };
  for (let i = 0; i < 5; i += 1) expect(await attempt(wrongCodeFor(coachKey))).toContain("Kod tidak diterima.");
  expect(await attempt(codeFor(coachKey))).toMatch(/Terlalu banyak kod yang salah\. Tunggu 1[45] minit/);
  // Whoever is signed in already is not disturbed.
  await go(coach, "/today");
  await thief.context().close();
});

test("the rule of one organisation leaves the others open", async ({ browser }) => {
  const manager = await openAs(browser, ws.manager.email);
  await expect(manager.getByTestId("active-organisation")).toHaveText(other.orgName);
  await expect(manager.getByText(`Closed until you set up two-step sign-in: ${ws.orgName}.`)).toBeVisible();
  expect(await accessibilityProblems(manager)).toEqual([]);
  expect((await manager.goto(`/programmes/${ws.programmeId}`))?.status()).toBe(404);
  await go(manager, "/overview");
  await manager.getByRole("link", { name: "Set up two-step sign-in" }).click();
  await setUp(manager, { next: "Next", wrong: /This code is not correct/, on: "Switch on" });
  await manager.waitForURL(/\/overview/);
  await expect(manager.getByTestId("active-organisation")).toHaveText(ws.orgName);
  await manager.context().close();
});

test("a lost phone is dealt with by whoever runs the server", async ({ browser }) => {
  const answer = execFileSync("npx", ["tsx", "scripts/two-step-off.ts", ws.coachA.email, "--yes"]).toString();
  expect(answer).toContain('This removes "Telefon saya"');
  expect(answer).toContain(`Two-step sign-in is off for ${ws.coachA.email}.`);
  // Every open page is signed out, and the password is enough to start again.
  await coach.goto("/today");
  await expect(coach).toHaveURL(/\/sign-in$/);
  const again = await (await browser.newContext()).newPage();
  await again.goto("/sign-in");
  await ready(again);
  await again.locator("input[name=email]").fill(ws.coachA.email);
  await again.locator("input[name=password]").fill(PASSWORD);
  await again.locator("form button[type=submit]").first().click();
  await again.waitForURL(/\/two-step$/);
  await again.context().close();
  await go(admin, "/settings/audit?group=access");
  await expect(admin.getByText("Two-step sign-in: Yes to No").first()).toBeVisible();
});

test("removing the only device needs the password and closes what asks for it", async () => {
  await go(admin, "/account");
  await button(admin, "Remove My phone").click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog).toContainText("This is your only device");
  await dialog.locator("input[name=current]").fill("salah-sama-sekali-1");
  await button(dialog, "Remove").click();
  await expect(dialog.locator("input[name=current]")).toHaveAttribute("aria-invalid", "true");
  await dialog.locator("input[name=current]").fill(PASSWORD);
  await button(dialog, "Remove").click();
  await admin.waitForURL(/\/two-step$/);
  expect(await stored("select id from auth.mfa_factors where user_id = $1", [ws.admin.id])).toEqual([]);
});

test("the health address answers without saying more", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(response.headers()["set-cookie"]).toBeUndefined();
});
