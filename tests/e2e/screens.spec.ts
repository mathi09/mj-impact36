import { expect, test, type Page } from "@playwright/test";
import { must, type Db } from "../../src/data/client";
import { MESSAGES } from "../../src/i18n";
import { signIn as signInToDatabase } from "../../scripts/lib/local";
import { PHONE, accessibilityProblems, expectNoSidewaysScroll, signIn } from "./helpers";

/** Opens every screen of the demonstration for every role. No record is changed. */
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "Demo-Kedah-360";
const GROUPS = [...new Set(Object.keys(MESSAGES.en).map((key) => key.split(".")[0]!))];
/** A text key on the screen means a text is missing. */
const TEXT_KEY = new RegExp(`(^|[\\s(])(${GROUPS.join("|")})\\.[a-z]\\w*(\\.\\w+)*($|[\\s),:])`);

const first = async (query: PromiseLike<{ data: { id: string }[] | null; error: unknown }>, what: string): Promise<string> => {
  const { data } = await query;
  if (!data?.[0]) throw new Error(`The demonstration has no ${what}. Run "npm run demo:reset -- --yes".`);
  return data[0].id;
};

/** Records this person may open, found with their own rights. */
async function recordsOf(db: Db) {
  const [programme, participant, coaching, training, followUp, assessment, enrolment] = await Promise.all([
    first(db.from("programmes").select("id").eq("code", "KDEP"), "programme"),
    first(db.from("participants").select("id").order("code").limit(1), "participant"),
    first(db.from("sessions").select("id").eq("kind", "coaching").eq("status", "delivered").limit(1), "coaching session"),
    first(db.from("sessions").select("id").eq("kind", "training").limit(1), "training session"),
    first(db.from("follow_ups").select("id").eq("status", "open").limit(1), "follow-up"),
    first(db.from("assessments").select("id").eq("status", "finalised").limit(1), "assessment"),
    first(db.from("enrolments").select("id").limit(1), "enrolment"),
  ]);
  return { programme, participant, coaching, training, followUp, assessment, enrolment };
}

const staffPages = (r: Awaited<ReturnType<typeof recordsOf>>) => [
  "/today",
  "/today?show=completed",
  "/record",
  "/participants",
  `/participants/${r.participant}`,
  "/sessions",
  `/sessions/${r.training}`,
  `/sessions/${r.coaching}`,
  `/sessions/${r.coaching}/report`,
  "/coaching",
  "/coaching?tab=reports",
  `/follow-ups/${r.followUp}`,
  "/follow-ups/new",
  "/assessments",
  `/assessments/${r.assessment}`,
  "/assessments/record",
  `/assessments/record?enrolment=${r.enrolment}&wave=post`,
  "/outcomes",
  "/outcomes/record",
  `/outcomes/record?enrolment=${r.enrolment}&wave=post`,
  "/more",
  "/account",
];

/** Each role and language is a test of its own, so they can run side by side. */
test.describe.configure({ mode: "parallel" });
const VIEWS = [
  { language: "en", viewport: { width: 1280, height: 900 }, name: "in English on a desktop" },
  { language: "ms", viewport: PHONE, name: "in Bahasa Melayu on a phone" },
] as const;
type View = (typeof VIEWS)[number];

async function check(page: Page, { language, viewport }: View, paths: string[]): Promise<void> {
  const problems: string[] = [];
  let path = "";
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${path} console: ${message.text().slice(0, 200)}`);
  });
  page.on("pageerror", (error) => problems.push(`${path} script: ${error.message}`));
  await page.setViewportSize(viewport);
  await page.context().addCookies([{ name: "mji_lang", value: language, url: new URL("/", page.url()).href }]);
  for (path of paths) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator(".shimmer")).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    const text = await page.locator("body").innerText();
    const key = text.match(TEXT_KEY)?.[0];
    if (key) problems.push(`${path} shows a text key: ${key.trim()}`);
    if (/\bNaN\b|Infinity|undefined|\[object/.test(text)) problems.push(`${path} shows a broken value`);
    problems.push(...(await accessibilityProblems(page)));
  }
  expect(problems).toEqual([]);
}

for (const view of VIEWS) {
  test(`the sign-in page ${view.name}`, async ({ page }) => {
    await page.goto("/sign-in");
    await check(page, view, ["/sign-in"]);
  });

  test(`daily work of an administrator ${view.name}`, async ({ page }) => {
    const r = await recordsOf(await signInToDatabase("rohana@seripadi.example", DEMO_PASSWORD));
    await signIn(page, "rohana@seripadi.example", DEMO_PASSWORD);
    await check(page, view, staffPages(r));
  });

  test(`programmes, results and reports ${view.name}`, async ({ page }) => {
    const db = await signInToDatabase("rohana@seripadi.example", DEMO_PASSWORD);
    const r = await recordsOf(db);
    const [template, reports] = await Promise.all([
      first(db.from("instrument_versions").select("id").limit(1), "template"),
      db.from("reports").select("id, status").then(must),
    ]);
    const draft = reports.find((x) => x.status === "draft")!.id;
    const approved = reports.find((x) => x.status === "approved")!.id;
    await signIn(page, "rohana@seripadi.example", DEMO_PASSWORD);
    await check(page, view, [
      "/overview",
      "/overview?by=district",
      "/programmes",
      "/programmes/compare",
      "/programmes/compare?by=year",
      "/programmes/new",
      `/programmes/${r.programme}`,
      `/programmes/${r.programme}/edit`,
      "/participants/new",
      `/participants/${r.participant}/edit`,
      "/participants/import",
      "/sessions/new",
      `/sessions/${r.training}/edit`,
      "/assessments/import",
      "/assessments/templates",
      `/assessments/templates/${template}`,
      "/outcomes/export",
      "/reports",
      "/reports/new",
      `/reports/${draft}`,
      `/reports/${draft}?copy=funder`,
      `/reports/${draft}/edit`,
      `/reports/${approved}`,
      `/reports/${approved}?copy=funder`,
    ]);
  });

  test(`settings ${view.name}`, async ({ page }) => {
    await signIn(page, "rohana@seripadi.example", DEMO_PASSWORD);
    await check(page, view, ["", "/organisation", "/members", "/notices", "/measures", "/measures/new", "/exports", "/audit", "/audit/reading", "/retention"].map((p) => `/settings${p}`));
  });

  test(`everything a coach sees ${view.name}`, async ({ page }) => {
    const r = await recordsOf(await signInToDatabase("kavitha@seripadi.example", DEMO_PASSWORD));
    await signIn(page, "kavitha@seripadi.example", DEMO_PASSWORD);
    await check(page, view, staffPages(r));
  });

  test(`everything a funder sees ${view.name}`, async ({ page }) => {
    const db = await signInToDatabase("daniel@tabungcontoh.example", DEMO_PASSWORD);
    const { report_id } = must(await db.from("report_shares").select("report_id").is("revoked_at", null).limit(1).single());
    await signIn(page, "daniel@tabungcontoh.example", DEMO_PASSWORD);
    await check(page, view, ["/shared-reports", `/shared-reports/${report_id}`, "/more", "/account"]);
  });

  test(`everything a platform administrator sees ${view.name}`, async ({ page }) => {
    await signIn(page, "platform@impact360.example", DEMO_PASSWORD);
    await check(page, view, ["/platform", "/more", "/account"]);
  });
}

test("a phone can keep the application on its home screen", async ({ page, request }) => {
  await page.goto("/sign-in");
  // What the browser itself makes of the description, not only what the file says.
  const browser = await page.context().newCDPSession(page);
  const { errors, url } = await browser.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  expect(new URL(url).pathname).toBe("/manifest.webmanifest");

  const { name, start_url, icons } = (await (await request.get(url)).json()) as { name: string; start_url: string; icons: { src: string; sizes: string }[] };
  expect(name).toBe("MJ Impact360");
  expect(start_url).toBe("/");
  expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  // iPhones look for a picture of their own.
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  for (const { src, sizes } of [...icons, { src: apple!, sizes: "180x180" }]) {
    // Without signing in, because a phone may fetch them without the session.
    const picture = await request.get(src);
    expect(picture.headers()["content-type"], src).toBe("image/png");
    // A PNG file states its width and height in bytes 16 to 23.
    const bytes = await picture.body();
    expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, src).toBe(sizes);
  }
});
