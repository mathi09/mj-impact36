/**
 * npm run test:server
 *
 * Runs the database and browser tests against an installation that was made
 * with deploy/impact360.sh on this computer, over HTTPS. IMPLEMENTATION_STATUS.md,
 * section 8, shows how to set one up. The tests empty its database first, so
 * this refuses anything but a trial that was set up with compose.test.yml.
 * Words after "--" go to the browser tests, for example a file name.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import "./lib/plain-errors";

const folder = process.env.SERVER_FOLDER || "deploy";
const server = existsSync(`${folder}/.env`) ? parse(readFileSync(`${folder}/.env`)) : {};
if (server.DOMAIN !== "localhost" || server.CERTIFICATE === "automatic" || !server.COMPOSE_FILE?.split(":").includes("compose.test.yml")) {
  throw new Error(`There is no trial installation in the folder ${folder}. IMPLEMENTATION_STATUS.md, section 8, shows how to set one up.`);
}
if (server.SMTP_HOST) {
  throw new Error(`This installation sends email, and the tests invite people who do not exist. Empty SMTP_HOST in ${folder}/.env, run ./impact360.sh start there, and try again.`);
}
const env = {
  ...process.env,
  APP_URL: server.APP_URL,
  E2E_BASE_URL: server.APP_URL,
  SUPABASE_URL: "http://127.0.0.1:18000",
  SUPABASE_PUBLISHABLE_KEY: server.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: server.SECRET_KEY,
  DATABASE_URL: `postgres://postgres:${server.DB_PASSWORD}@127.0.0.1:15432/postgres`,
  DATABASE_CONTAINER: "impact360-db-1",
  ALLOW_DEMO_SEED: "true",
};
for (const command of [
  ["tsx", "scripts/reset-demo.ts", "--yes"],
  ["vitest", "run", "--project", "integration"],
  ["playwright", "test", "--trace", "off", ...process.argv.slice(2)],
]) {
  const { status } = spawnSync("npx", command, { stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
}
