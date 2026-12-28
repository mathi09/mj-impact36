import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against a production build on ports of its own, with the local database.
 * The first copy is as the application is delivered. The second one has a mail
 * catcher that delivers nothing, and a relay that can break the connection to
 * the services.
 *
 * Set E2E_BASE_URL to use a server that is already running, such as `npm run dev`.
 * The tests of the second copy then run only when E2E_MAIL_URL and E2E_CAUGHT_URL,
 * or E2E_RELAY_URL as well, are set too.
 */
const running = process.env.E2E_BASE_URL;
const appURL = running ?? "http://127.0.0.1:3100";
const mailURL = running ? process.env.E2E_MAIL_URL : "http://127.0.0.1:3101";
const caughtURL = (process.env.E2E_CAUGHT_URL ??= "http://127.0.0.1:3103");
const relayURL = running ? process.env.E2E_RELAY_URL : (process.env.E2E_RELAY_URL = "http://127.0.0.1:3104");

const start = (url: string, more: Record<string, string> = {}, before = "") => ({
  command: `${before}npm run start -- --port ${new URL(url).port}`,
  url: `${url}/sign-in`,
  // An empty value also overrides what .env.local says.
  env: { APP_URL: url, SMTP_HOST: "", ...more },
  timeout: 300_000,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  globalTeardown: "./tests/e2e/teardown.ts",
  fullyParallel: false,
  workers: 2,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 900 },
    locale: "en-GB",
    timezoneId: "Asia/Kuala_Lumpur",
    trace: "off",
    screenshot: "only-on-failure",
    // A trial of the server on this computer signs its own certificate.
    ignoreHTTPSErrors: /^https:\/\/localhost\b/.test(appURL),
    // A missing element fails within seconds, not at the end of the whole test.
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects: [
    { name: "app", testIgnore: ["mail.spec.ts", "outage.spec.ts"], use: { baseURL: appURL } },
    ...(mailURL ? [{ name: "second", testMatch: relayURL ? ["mail.spec.ts", "outage.spec.ts"] : ["mail.spec.ts"], use: { baseURL: mailURL } }] : []),
  ],
  // Started one after the other. The first one builds the application for both.
  webServer: running
    ? undefined
    : [
        start(appURL, {}, "npm run build && "),
        { command: "npm run mail:catch", url: `${caughtURL}/messages`, env: { CATCH_SMTP_PORT: "3102", CATCH_WEB_PORT: new URL(caughtURL).port }, reuseExistingServer: false },
        { command: "npx tsx tests/helpers/relay.ts", url: `${relayURL}/back/nobody`, env: { RELAY_PORT: new URL(relayURL!).port }, reuseExistingServer: false },
        start(mailURL!, { SUPABASE_URL: relayURL!, SMTP_HOST: "127.0.0.1", SMTP_PORT: "3102", MAIL_FROM: "no-reply@impact360.example" }),
      ],
});
