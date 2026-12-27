/** Fills .env.local from the local Supabase stack. Keys are written to the file and never printed. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/plain-errors";

// npx is a script on Windows, so it needs a shell there.
const answer = spawnSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", shell: process.platform === "win32" });
if (answer.status !== 0) throw new Error('The local database is not running. Run "npm run db:start", then try again.');
const status = Object.fromEntries(
  answer.stdout
    .split("\n")
    .map((line) => /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim()))
    .filter((m) => m !== null)
    .map((m) => [m[1]!, m[2]!]),
);
for (const name of ["API_URL", "PUBLISHABLE_KEY", "SECRET_KEY", "DB_URL"]) {
  if (!status[name]) throw new Error(`The local database did not report ${name}. Run "npm run db:stop" and "npm run db:start", then try again.`);
}

const values: Record<string, string> = {
  APP_URL: "http://127.0.0.1:3000",
  SUPABASE_URL: status.API_URL!,
  SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY!,
  SUPABASE_SECRET_KEY: status.SECRET_KEY!,
  DATABASE_URL: status.DB_URL!,
  ALLOW_DEMO_SEED: "true",
};
const file = ".env.local";
const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
const kept = lines.filter((line) => line.trim() !== "" && !Object.keys(values).some((name) => line.startsWith(`${name}=`)));
writeFileSync(file, [...Object.entries(values).map(([k, v]) => `${k}=${v}`), ...kept, ""].join("\n"), { mode: 0o600 });
console.log(`Wrote ${file} for the local stack at ${status.API_URL}. Demo seeding is allowed in this file.`);
