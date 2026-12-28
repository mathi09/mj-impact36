/**
 * The steps in supabase/migrations that build the tables and rules. The local
 * database gets them from the Supabase command line. A server gets them from
 * here, with the same list of what was done, so both tools understand each other.
 */
import { readdirSync, readFileSync } from "node:fs";
import { BUILDER, onServer, psql } from "./postgres";

export interface Migration {
  version: string;
  name: string;
  sql: string;
}

export function allMigrations(folder = "supabase/migrations"): Migration[] {
  return readdirSync(folder)
    .map((file) => /^(\d{14})_(\w+)\.sql$/.exec(file))
    .filter((match) => match !== null)
    .map((match) => ({ version: match[1]!, name: match[2]!, sql: readFileSync(`${folder}/${match[0]}`, "utf8") }))
    .sort((a, b) => a.version.localeCompare(b.version));
}

const HISTORY = "supabase_migrations.schema_migrations";

/** Everything between here and "reset" belongs to the role that owns the application. */
const asBuilder = (sql: string) => `set role ${BUILDER};\nset search_path = public, extensions;\n${sql}\nreset role;\nreset search_path;\n`;

export const createHistory = asBuilder(`
create schema if not exists supabase_migrations;
create table if not exists ${HISTORY} (version text not null primary key, statements text[], name text);`);

export const applyStatements = (list: readonly Migration[]): string =>
  list
    .map(({ version, name, sql }) => asBuilder(`${sql}\ninsert into ${HISTORY} (version, name) values ('${version}', '${name}') on conflict (version) do nothing;`))
    .join("\n");

export const emptyHistory = `delete from ${HISTORY};\n`;

/** The data interface keeps a list of tables and functions in memory. */
export const announce = "notify pgrst, 'reload schema';\n";

/** The steps that the database does not have yet, because it was made with an older version. */
export function missingSteps(list = allMigrations()): Migration[] {
  const done = new Set(psql(`select version from ${HISTORY}`).split("\n"));
  return list.filter((m) => !done.has(m.version));
}

/** For commands that write rows. They would stop halfway in the tables of an older version. */
export function assertUpToDate(): void {
  if (missingSteps().length === 0) return;
  throw new Error(`The database was made with an older version of the application. Run "${onServer() ? "./impact360.sh update" : "npm run db:update"}" first. Your data stays.`);
}

/** Brings the database up to date. Each step is done completely or not at all. */
export function migrate(list = allMigrations()): Migration[] {
  psql(createHistory, "--single-transaction", "-o", "/dev/null");
  const missing = missingSteps(list);
  for (const migration of missing) {
    try {
      psql(applyStatements([migration]), "--single-transaction", "-o", "/dev/null");
    } catch (error) {
      throw new Error(`Step ${migration.version}_${migration.name} failed and was undone: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (missing.length) psql(announce);
  return missing;
}
