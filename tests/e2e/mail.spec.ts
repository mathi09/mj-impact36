import { expect, test, type Browser, type Page } from "@playwright/test";
import type { CaughtMail } from "../../scripts/lib/mail-catcher";
import { codeFor } from "../helpers/two-step";
import { createWorkspace, PASSWORD, stored, type Workspace } from "../helpers/workspace";
import { PHONE, accessibilityProblems, button, expectNoSidewaysScroll, go, openAs, ready, saved, signIn } from "./helpers";

/** With a mail server: invitations, a forgotten password and notices about changes. A mail catcher takes every message. */
test.describe.configure({ mode: "serial" });

let ws: Workspace;
let admin: Page;
const NEW_PASSWORD = "Kata-Laluan-Baharu-8";

test.beforeAll(async ({ browser }) => {
  ws = await createWorkspace("E-mel");
  admin = await openAs(browser, ws.admin.email);
});

const messagesTo = async (address: string): Promise<CaughtMail[]> => (await fetch(`${process.env.E2E_CAUGHT_URL}/messages?to=${encodeURIComponent(address)}`)).json();

/** Waits for the next message to this address and gives the newest one. */
async function mailTo(address: string, count = 1): Promise<CaughtMail> {
  await expect.poll(async () => (await messagesTo(address)).length, { message: `messages to ${address}` }).toBe(count);
  return (await messagesTo(address)).at(-1)!;
}
const linkIn = (mail: CaughtMail) => new URL(/^https?:\/\/\S+$/m.exec(mail.text)![0]);
const onPhone = async (browser: Browser) => (await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true })).newPage();

async function askForLink(page: Page, email: string): Promise<void> {
  await go(page, "/sign-in");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
  await ready(page);
  await page.locator("input[name=email]").fill(email);
  await button(page, "Send the link").click();
}

test("an invitation arrives by email in both languages, and its link opens the workspace", async ({ browser, baseURL }) => {
  const email = `surat.${ws.tag}@ujian.example`;
  await go(admin, "/settings/members");
  await admin.getByLabel("Email address").fill(email);
  await admin.getByRole("radio", { name: /^Coach/ }).check();
  await button(admin, "Send invitation").click();
  await saved(admin, "Invitation created.");
  await expect(admin.getByText("The invitation was sent to this address.")).toBeVisible();
  const shown = await admin.getByTestId("invitation-link").inputValue();

  const mail = await mailTo(email);
  expect(mail.subject).toBe(`Invitation to ${ws.orgName}`);
  expect(mail.text).toContain(`Ujian Pentadbir invites you to work with ${ws.orgName} in MJ Impact360. Your role: Coach.`);
  expect(mail.text).toContain("Peranan anda: Pembimbing.");
  expect(linkIn(mail).href).toBe(shown);
  expect(linkIn(mail).origin).toBe(baseURL);

  const newcomer = await onPhone(browser);
  await go(newcomer, linkIn(mail).pathname);
  await newcomer.getByLabel("Full name").fill("Ujian Pembimbing Surat");
  await newcomer.locator("input[name=password]").fill(PASSWORD);
  await newcomer.locator("input[name=repeat]").fill(PASSWORD);
  await button(newcomer, "Accept invitation").click();
  await newcomer.waitForURL(/\/today/);
  await newcomer.context().close();
});

test("a refused address is reported, and the link can still be passed on by hand", async ({ browser }) => {
  const email = `refused.${ws.tag}@ujian.example`;
  await go(admin, "/settings/members");
  await admin.getByLabel("Email address").fill(email);
  await admin.getByRole("radio", { name: /^Funder or viewer/ }).check();
  await button(admin, "Send invitation").click();
  await saved(admin, "Invitation created.");
  await expect(admin.getByText("The email could not be sent. Check the address, or pass the link on yourself.")).toBeVisible();
  expect(await accessibilityProblems(admin)).toEqual([]);
  expect(await messagesTo(email)).toEqual([]);
  const visitor = await (await browser.newContext()).newPage();
  await go(visitor, new URL(await admin.getByTestId("invitation-link").inputValue()).pathname);
  await expect(visitor.getByRole("heading", { name: `Join ${ws.orgName}` })).toBeVisible();
  await visitor.context().close();
});

test("a coach chooses a new password with the link from an email", async ({ browser }) => {
  const [open, phone] = [await openAs(browser, ws.coachA.email), await onPhone(browser)];

  // The answer does not tell whether somebody has the address.
  const nobody = `tiada.${ws.tag}@ujian.example`;
  await askForLink(phone, nobody);
  await expect(phone.getByText(`If ${nobody} has an account here, a message with a link is on its way.`, { exact: false })).toBeVisible();
  expect(await accessibilityProblems(phone)).toEqual([]);
  await expectNoSidewaysScroll(phone);
  await askForLink(phone, ws.coachA.email.toUpperCase());
  await expect(phone.getByText(`If ${ws.coachA.email} has an account here, a message with a link is on its way.`, { exact: false })).toBeVisible();

  const mail = await mailTo(ws.coachA.email);
  expect(mail.subject).toBe("New password for MJ Impact360");
  expect(await messagesTo(nobody)).toEqual([]);
  const { pathname } = linkIn(mail);
  // Some mail programs look at a link before the person does.
  await go(phone, pathname);
  await go(phone, pathname);
  await expect(phone.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  expect(await accessibilityProblems(phone)).toEqual([]);
  await expectNoSidewaysScroll(phone);
  await phone.locator("input[name=password]").fill(NEW_PASSWORD);
  await phone.locator("input[name=repeat]").fill(`${NEW_PASSWORD}x`);
  await button(phone, "Save the password").click();
  await expect(phone.getByText("The two passwords are not the same.")).toBeVisible();
  await phone.locator("input[name=repeat]").fill(NEW_PASSWORD);
  await button(phone, "Save the password").click();
  await phone.waitForURL(/\/sign-in$/);
  await saved(phone, "Password saved. Sign in with the new one.");

  // Signed out everywhere. The old password and the link no longer work.
  await open.goto("/today");
  await open.waitForURL(/\/sign-in$/);
  await ready(open);
  await open.locator("input[name=email]").fill(ws.coachA.email);
  await open.locator("input[name=password]").fill(PASSWORD);
  await button(open, "Sign in").click();
  await expect(open.getByText("The email address or password is not correct.")).toBeVisible();
  await open.goto(pathname);
  await expect(open.getByRole("heading", { name: "This link cannot be used" })).toBeVisible();
  expect(await accessibilityProblems(open)).toEqual([]);
  await open.getByRole("link", { name: "Ask for a new link" }).click();
  await open.waitForURL(/\/forgot$/);
  await signIn(phone, ws.coachA.email, NEW_PASSWORD);
  await expect(phone).toHaveURL(/\/today/);
  await Promise.all([open.context().close(), phone.context().close()]);

  const notice = await mailTo(ws.coachA.email, 2);
  expect(notice.subject).toBe("Your MJ Impact360 account was changed");
  expect(notice.text).toContain("The password of your account was changed on");
  await go(admin, "/settings/audit");
  await expect(admin.getByRole("row", { name: /Password changed/ }).first()).toContainText("Ujian Pembimbing Satu");
});

test("changes made in the account are reported to its owner, and a new password does not replace the code", async ({ browser }) => {
  await stored("update public.profiles set preferred_language = 'ms' where user_id = $1", [ws.coachB.id]);
  const coach = await openAs(browser, ws.coachB.email);
  await go(coach, "/two-step");
  await coach.locator("input[name=name]").fill("Telefon Balqis");
  await coach.locator("input[name=current]").fill(PASSWORD);
  await button(coach, "Seterusnya").click();
  const key = (await coach.getByTestId("two-step-key").innerText()).replaceAll(" ", "");
  await coach.locator("input[name=code]").fill(codeFor(key));
  await button(coach, "Hidupkan").click();
  await saved(coach, "Log masuk dua langkah telah dihidupkan.");
  const added = await mailTo(ws.coachB.email);
  expect(added.subject).toBe("Akaun MJ Impact360 anda telah diubah");
  expect(added.text).toContain('peranti "Telefon Balqis" telah ditambah');

  const visitor = await (await browser.newContext()).newPage();
  await askForLink(visitor, ws.coachB.email);
  const mail = await mailTo(ws.coachB.email, 2);
  expect(mail.subject).toBe("Kata laluan baharu untuk MJ Impact360");
  await go(visitor, linkIn(mail).pathname);
  await visitor.locator("input[name=password]").fill(NEW_PASSWORD);
  await visitor.locator("input[name=repeat]").fill(NEW_PASSWORD);
  await button(visitor, "Save the password").click();
  await visitor.waitForURL(/\/sign-in$/);
  await ready(visitor);
  await visitor.locator("input[name=email]").fill(ws.coachB.email);
  await visitor.locator("input[name=password]").fill(NEW_PASSWORD);
  await visitor.locator("form button[type=submit]").first().click();
  await visitor.waitForURL(/\/sign-in\/code$/);
  await Promise.all([visitor.context().close(), coach.context().close()]);
});

test("asking again and again is stopped after three messages", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  for (let i = 0; i < 3; i += 1) {
    await askForLink(visitor, ws.funder.email);
    await expect(visitor.getByText("Look at your email")).toBeVisible();
  }
  await askForLink(visitor, ws.funder.email);
  await expect(visitor.getByRole("alert").filter({ hasText: "Too many attempts. Wait 60 minutes, then try again." })).toBeVisible();
  await mailTo(ws.funder.email, 3);
  await visitor.context().close();
});
