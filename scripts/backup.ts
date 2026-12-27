/**
 * npm run db:backup
 * npm run db:restore -- backups/<file>
 *
 * Copies the local database to a file and puts it back. The file holds names,
 * phone numbers and password hashes. It is not encrypted, so keep it on an
 * encrypted disk and treat it like the paper registration forms.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { confirmed } from "./lib/confirm";

const CONTAINER = "supabase_db_mj-impact360";
/** Sign-in sessions are left out: after a restore everyone signs in again. */
const TABLES = ["public.*", "app.*", "auth.users", "auth.identities", "auth.mfa_factors"];

function inDatabase(args: string[], input?: Buffer | string): Buffer {
  const run = spawnSync("docker", ["exec", "-i", CONTAINER, ...args], { input, maxBuffer: Infinity });
  if (run.error) throw run.error;
  if (run.status !== 0) {
    const problem = run.stderr.toString().trim();
    if (/no such container|is not running/i.test(problem)) throw new Error('The local database is not running. Run "npm run db:start", then try again.');
    // The lines after the first one can repeat a whole row, with names in it.
    const lines = problem.split("\n");
    throw new Error(lines.find((line) => /error/i.test(line)) ?? lines[0]);
  }
  return run.stdout;
}
const psql = (sql: string, ...options: string[]) => inDatabase(["psql", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", ...options], sql).toString().trim();
const summary = () => psql("select (select count(*) from public.organisations) || ' organisation(s), ' || (select count(*) from public.participants) || ' participant(s), ' || (select count(*) from auth.users) || ' account(s)'");

const [action, file] = process.argv.slice(2);
try {
  if (action === "backup") {
    const dump = inDatabase(["pg_dump", "-U", "supabase_admin", "-d", "postgres", "--data-only", "--format=custom", ...TABLES.map((t) => `--table=${t}`)]);
    mkdirSync("backups", { recursive: true, mode: 0o700 });
    const name = `backups/mj-impact360-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.dump`;
    writeFileSync(name, dump, { mode: 0o600, flag: "wx" });
    console.log(`Saved ${name} (${Math.ceil(dump.length / 1024)} KB): ${summary()}.`);
    console.log("The file is not encrypted and holds names, phone numbers and password hashes. Store a copy somewhere safe, away from this computer.");
  } else if (action === "restore" && file && !file.startsWith("--")) {
    if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
    // Turned into statements first, so that a damaged file is noticed before anything is deleted.
    const statements = inDatabase(["pg_restore", "--data-only", "--disable-triggers", "--no-owner", "--file=-"], readFileSync(file)).toString();
    console.log(`This replaces everything in the local database (${summary()}) with the content of ${file}.`);
    if (await confirmed("restore")) {
      const tables = psql("select string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables where schemaname in ('public', 'app')");
      // One transaction: when any row does not fit, the database stays as it was.
      psql(`truncate ${tables} restart identity cascade;\ndelete from auth.users;\n${statements}`, "--single-transaction", "-o", "/dev/null");
      console.log(`Restored: ${summary()}. Everyone has to sign in again.`);
      console.log("Personal details that were removed after this backup was made are back. Remove them again (see docs/RETENTION.md).");
    }
  } else {
    throw new Error("Use: npm run db:backup, or npm run db:restore -- backups/<file>");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (action === "restore") console.error("The database was not changed.");
  process.exitCode = 1;
}
