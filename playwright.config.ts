import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against a production build on its own port, with the local database.
 * Set E2E_BASE_URL to use a server that is already running, such as `npm run dev`.
 */
const external = process.env.E2E_BASE_URL;
const baseURL = external ?? "http://127.0.0.1:3100";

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
    baseURL,
    viewport: { width: 1280, height: 900 },
    locale: "en-GB",
    timezoneId: "Asia/Kuala_Lumpur",
    trace: "off",
    screenshot: "only-on-failure",
    // A missing element fails within seconds, not at the end of the whole test.
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  webServer: external
    ? undefined
    : {
        command: "npm run build && npm run start -- --hostname 127.0.0.1 --port 3100",
        url: `${baseURL}/sign-in`,
        env: { APP_URL: baseURL },
        timeout: 300_000,
        reuseExistingServer: false,
      },
});
