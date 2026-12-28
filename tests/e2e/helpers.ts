import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { PASSWORD } from "../helpers/workspace";

export const PHONE = { width: 360, height: 780 };

/** Signs in through the form. The page starts working once its buttons are switched on. */
export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto("/sign-in");
  const submit = page.locator("form button[type=submit]").first();
  await expect(submit).toBeEnabled();
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await submit.click();
  // Signing in lands on "/", which leads on to the first page of that role.
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in") && url.pathname !== "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** A separate browser for each person, so nobody shares a session. */
export async function openAs(browser: Browser, email: string, options: { password?: string; phone?: boolean } = {}): Promise<Page> {
  const context = await browser.newContext(options.phone ? { viewport: PHONE, hasTouch: true, isMobile: true } : {});
  const page = await context.newPage();
  await signIn(page, email, options.password);
  return page;
}

export async function go(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  await ready(page);
}

/** Buttons stay off until the page can handle them. One that must stay off does not hold up the test. */
export async function ready(page: Page): Promise<void> {
  const buttons = page.locator("main button[type=submit], main button.btn");
  if (await buttons.count()) await expect(buttons.and(page.locator(":enabled")).first()).toBeVisible();
}

export const button = (scope: Page | Locator, name: string | RegExp): Locator => scope.getByRole("button", { name, exact: typeof name === "string" });

/** Waits for the confirmation at the bottom of the screen and closes it, so that the next step cannot take it for its own. */
export async function saved(page: Page, message: string | RegExp): Promise<void> {
  const confirmation = page.getByTestId("confirmation");
  await expect(confirmation.getByText(message, { exact: typeof message === "string" })).toBeVisible();
  // It also goes away by itself after a few seconds.
  await confirmation.getByRole("button").click({ timeout: 2_000 }).catch(() => {});
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0);
}

/** What an automatic check can find in the page as it is now, an open dialog included. It does not replace a person with a screen reader. */
export async function accessibilityProblems(page: Page): Promise<string[]> {
  // The title of a new page arrives a moment after its content.
  await expect(page).toHaveTitle(/\w/);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.map((v) => `${new URL(page.url()).pathname} ${v.id}: ${v.nodes[0]?.html.slice(0, 180)}`);
}

/** Chooses a file through the dialog, as a person does. `setInputFiles` skips the click on the field. */
export async function chooseFile(page: Page, label: string, path: string): Promise<void> {
  const dialog = page.waitForEvent("filechooser");
  await page.getByLabel(label).click();
  await (await dialog).setFiles(path);
}

/** The record a form opened after saving. */
export async function idFrom(page: Page): Promise<string> {
  await page.waitForURL(/\/[0-9a-f]{8}-[0-9a-f-]{27}$/);
  return new URL(page.url()).pathname.split("/").at(-1)!;
}
