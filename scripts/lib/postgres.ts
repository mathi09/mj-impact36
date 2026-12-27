/**
 * Runs PostgreSQL's own programs. On a server they are installed beside this
 * script and find the database through PGHOST and PGPASSWORD. On a computer
 * with the local database they are inside its container.
 */
import { spawnSync } from "node:child_process";

/** May switch triggers off while rows are loaded. */
const OWNER = "supabase_admin";
/** Owns the tables and functions of the application, as if the Supabase command line had made them. */
export const BUILDER = "postgres";

export const onServer = () => Boolean(process.env.PGHOST);

export function postgres(program: "pg_dump" | "pg_restore" | "psql", args: string[], input?: Buffer | string): Buffer {
  // pg_restore only reads a file here, so it needs no database.
  const all = program === "pg_restore" ? args : ["-U", OWNER, "-d", process.env.PGDATABASE || "postgres", ...args];
  const container = process.env.DATABASE_CONTAINER || "supabase_db_mj-impact360";
  const run = onServer()
    ? spawnSync(program, all, { input, maxBuffer: Infinity })
    : spawnSync("docker", ["exec", "-i", container, program, ...all], { input, maxBuffer: Infinity });
  // A program that stops at a mistake leaves the rest of its input unread (EPIPE). Its own message says why.
  if (run.error && (run.error as NodeJS.ErrnoException).code !== "EPIPE") throw run.error;
  if (run.status !== 0) {
    const problem = run.stderr.toString().trim();
    if (/no such container|is not running/i.test(problem)) throw new Error('The local database is not running. Run "npm run db:start", then try again.');
    // The lines after the first one can repeat a whole row, with names in it.
    const lines = problem.split("\n");
    throw new Error(lines.find((line) => /error/i.test(line)) ?? lines[0] ?? `${program} failed`);
  }
  return run.stdout;
}

/** Answers with bare values, one row in a line. */
export const psql = (sql: string, ...options: string[]): string =>
  postgres("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-qAt", ...options], sql).toString().trim();
