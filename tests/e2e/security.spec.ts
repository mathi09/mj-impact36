import { expect, test } from "@playwright/test";
import { privileged, setting } from "../../scripts/lib/local";
import { createWorkspace, enrol, PASSWORD, type Workspace } from "../helpers/workspace";
import { button, go, openAs, saved, signIn } from "./helpers";

/** What somebody without an account, or with a copied cookie or address, can find out or do. */
test.describe.configure({ mode: "serial" });

let ws: Workspace;
test.beforeAll(async () => {
  ws = await createWorkspace("Selamat");
});

test("pages are private, cannot be framed and run only their own scripts", async ({ request }) => {
  const headers = (await request.get("/sign-in")).headers();
  const policy = Object.fromEntries(headers["content-security-policy"]!.split("; ").map((part) => [part.split(" ")[0]!, part]));
  expect(policy["script-src"]).toMatch(/'nonce-[\w+/=]+' 'strict-dynamic'/);
  expect(policy["script-src"]).not.toContain("unsafe-inline");
  if (!process.env.E2E_BASE_URL) expect(policy["script-src"]).not.toContain("unsafe-eval");
  expect(policy["frame-ancestors"]).toBe("frame-ancestors 'none'");
  expect(policy["form-action"]).toBe("form-action 'self'");
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("same-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("a site with HTTPS tells the browser to use nothing else, on pages, scripts and pictures", async ({ request, baseURL }) => {
  const script = (await (await request.get("/sign-in")).text()).match(/\/_next\/static\/[^"]+\.js/)![0];
  const expected = baseURL!.startsWith("https:") ? "max-age=31536000" : undefined;
  for (const path of ["/sign-in", script, "/icons/icon-192.png"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["strict-transport-security"], path).toBe(expected);
  }
});

test("nobody can make an account without an invitation", async ({ request }) => {
  const api = setting("SUPABASE_URL");
  const headers = { apikey: setting("SUPABASE_PUBLISHABLE_KEY") };
  const stranger = `orang-luar-${Date.now()}@ujian.example`;
  for (const [path, data] of [
    ["signup", { email: stranger, password: PASSWORD }],
    ["signup", {}],
    ["otp", { email: stranger, create_user: true }],
  ] as const) {
    const response = await request.post(`${api}/auth/v1/${path}`, { headers, data });
    expect(response.status(), `${path} ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(response.status(), `${path} ${JSON.stringify(data)}`).toBeLessThan(500);
  }
  const { data } = await privileged().auth.admin.listUsers({ perPage: 1000 });
  expect(data.users.some((u) => u.email === stranger || !u.email)).toBe(false);
  await expect((await request.get("/invite/not-a-real-invitation")).text()).resolves.not.toContain("type=\"password\"");
});

test("the sign-in page does not tell who has an account, and stops guessing", async ({ page }) => {
  const attempt = async (email: string) => {
    await page.locator("input[name=email]").fill(email);
    await page.locator("input[name=password]").fill("Teka-Teki-123");
    await page.locator("form button[type=submit]").first().click();
    await expect(page.locator("form button[type=submit]").first()).toBeEnabled();
    return page.getByRole("alert").filter({ hasText: /\w/ }).first().innerText();
  };
  await page.goto("/sign-in");
  await expect(page.locator("form button[type=submit]").first()).toBeEnabled();
  const known = await attempt(ws.coachB.email);
  const nobody = `tiada-${Date.now()}@ujian.example`;
  const unknown = await attempt(nobody);
  expect(unknown).toBe(known);
  for (let i = 0; i < 7; i += 1) await attempt(nobody);
  expect(await attempt(nobody)).toContain("Too many attempts");
});

test("the browser gets no key, no database address and no readable session", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const hosts = new Set<string>();
  const texts: Promise<string>[] = [];
  page.on("request", (r) => hosts.add(new URL(r.url()).host));
  page.on("response", (r) => {
    if (/javascript|html|x-component/.test(r.headers()["content-type"] ?? "")) texts.push(r.text().catch(() => ""));
  });
  await signIn(page, ws.manager.email);
  for (const path of ["/overview", "/participants", "/sessions", "/reports", "/settings"]) await page.goto(path, { waitUntil: "networkidle" });

  expect([...hosts]).toEqual([new URL(page.url()).host]);
  const sent = (await Promise.all(texts)).join("\n");
  expect(sent.length).toBeGreaterThan(100_000);
  for (const name of ["SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_URL", "DATABASE_URL"]) {
    expect(sent.includes(setting(name)), `${name} reached the browser`).toBe(false);
  }
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  for (const cookie of await context.cookies()) expect(cookie, cookie.name).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  await context.close();
});

test("a searched name stays out of every address, where logs and a shared phone would keep it", async ({ browser }) => {
  await enrol(ws, ws.cohortA, "Siti Rahsia");
  await enrol(ws, ws.cohortA, "Puan Lain");
  const page = await openAs(browser, ws.manager.email);
  await go(page, "/participants");
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  const box = page.getByRole("searchbox");
  const listed = page.getByRole("main").getByRole("rowheader");
  await expect(listed).toHaveCount(2);

  await box.fill("rahsia");
  await box.press("Enter");
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText("Siti Rahsia");
  await expect(box).toHaveValue("rahsia");
  await expect(page).toHaveURL(/\?.*q=[\w-]{30,}/);
  const found = page.url();
  await page.reload();
  await expect(listed).toHaveCount(1);

  await box.fill("");
  await button(page, "Search").click();
  await expect(listed).toHaveCount(2);
  await page.goBack();
  await expect(listed).toHaveCount(1);
  expect(asked.length).toBeGreaterThan(3);
  expect(asked.filter((address) => /rahsia/i.test(decodeURIComponent(address)))).toEqual([]);

  // An address that was typed by hand or changed shows the whole list.
  for (const q of ["rahsia", new URL(found).searchParams.get("q")!.slice(0, -4) + "AAAA"]) {
    await go(page, `/participants?q=${q}`);
    await expect(listed).toHaveCount(2);
    await expect(box).toHaveValue("");
  }
  await page.context().close();
});

test("a copied cookie stops working after signing out", async ({ browser }) => {
  const page = await openAs(browser, ws.manager.email);
  const copied = await page.context().cookies();
  const thief = await browser.newContext();
  await thief.addCookies(copied);
  const other = await thief.newPage();
  await other.goto("/participants");
  await expect(other).toHaveURL(/\/participants/);

  await button(page, "Sign out").first().click();
  await page.waitForURL(/\/sign-in/);
  await thief.addCookies(copied);
  await other.goto("/participants");
  await expect(other).toHaveURL(/\/sign-in/);
  await Promise.all([page.context().close(), thief.close()]);
});

test("a form sent from another website changes nothing", async ({ browser }) => {
  const page = await openAs(browser, ws.manager.email);
  await page.goto("/account");
  const name = page.getByLabel("Full name");
  await expect(name).toBeEnabled();
  const sent = page.waitForRequest((r) => r.method() === "POST" && "next-action" in r.headers());
  await name.fill("Nama Sah");
  await page.locator("form", { has: name }).locator("button[type=submit]").click();
  const original = await sent;
  await saved(page, /./);

  const stored = async () => (await privileged().from("profiles").select("full_name").eq("user_id", ws.manager.id).single()).data!.full_name;
  expect(await stored()).toBe("Nama Sah");
  const body = Buffer.from(original.postDataBuffer()!.toString("latin1").replace("Nama Sah", "Nama Jah"), "latin1");
  const replay = async (origin: string) => {
    const { "next-action": action, "content-type": type } = await original.allHeaders();
    return page.context().request.post(original.url(), { headers: { "next-action": action!, "content-type": type!, origin }, data: body });
  };
  expect((await replay("https://jahat.example")).status()).toBeGreaterThanOrEqual(400);
  expect(await stored()).toBe("Nama Sah");
  // The same request from the application itself does work, so the refusal above was about where it came from.
  expect((await replay(new URL(page.url()).origin)).status()).toBe(200);
  expect(await stored()).toBe("Nama Jah");
  await page.context().close();
});
