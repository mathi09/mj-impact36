/** Copies the database to a file, puts it back, and does so every day on a server. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { backupName, backupsAmong, DAY, isSealed, nextTime, PASSPHRASE_LENGTH, seal, tooOld, unseal, type Backup } from "./backup-file";
import { allMigrations, announce, applyStatements, createHistory, emptyHistory } from "./migrations";
import { postgres, psql } from "./postgres";

/** Sign-in sessions are left out: after a restore everyone signs in again. */
const TABLES = ["public.*", "app.*", "auth.users", "auth.identities", "auth.mfa_factors", "supabase_migrations.schema_migrations"];
/** Backups of the first release did not say which version of the tables they were made with. */
const FIRST_RELEASE = "20261227000800";

export const folder = () => process.env.BACKUP_FOLDER || "backups";
/** A new server has no tables until its first start succeeds. */
export const isEmpty = () => psql("select to_regclass('public.organisations') is null") === "t";
export const summary = () =>
  psql("select (select count(*) from public.organisations) || ' organisation(s), ' || (select count(*) from public.participants) || ' participant(s), ' || (select count(*) from auth.users) || ' account(s)'");

const newest = (): Backup | undefined => (existsSync(folder()) ? backupsAmong(readdirSync(folder()))[0] : undefined);

/** Tells the platform administrators. An older database, just before an update, has no place for it yet. */
function record(): void {
  const last = newest();
  if (!last) return;
  if (psql("select to_regprocedure('app.record_backup(timestamptz, boolean)') is not null") === "t") psql(`select app.record_backup('${last.madeAt.toISOString()}', ${last.sealed})`);
}

export interface Saved {
  file: string;
  bytes: number;
  sealed: boolean;
  removed: string[];
}

export function makeBackup(now = new Date()): Saved {
  const passphrase = process.env.BACKUP_PASSPHRASE || "";
  if (passphrase && passphrase.length < PASSPHRASE_LENGTH) throw new Error(`BACKUP_PASSPHRASE needs at least ${PASSPHRASE_LENGTH} characters.`);
  const keepDays = process.env.BACKUP_KEEP_DAYS ? Number(process.env.BACKUP_KEEP_DAYS) : null;
  if (keepDays !== null && !(Number.isInteger(keepDays) && keepDays > 0)) throw new Error("BACKUP_KEEP_DAYS must be a whole number of days.");

  const dump = postgres("pg_dump", ["--data-only", "--format=custom", ...TABLES.map((t) => `--table=${t}`)]);
  const content = passphrase ? seal(dump, passphrase) : dump;
  mkdirSync(folder(), { recursive: true, mode: 0o700 });
  const file = join(folder(), backupName(now, Boolean(passphrase)));
  // The name appears when the file is complete, so half a file never counts as a backup.
  const unfinished = `${file}.unfinished`;
  try {
    writeFileSync(unfinished, content, { mode: 0o600, flag: "wx" });
    const back = readFileSync(unfinished);
    if (!(passphrase ? unseal(back, passphrase) : back)?.equals(dump)) throw new Error("The file could not be read back as it was written. Is the disk full or damaged?");
    renameSync(unfinished, file);
  } catch (error) {
    rmSync(unfinished, { force: true });
    throw error;
  }
  const removed = keepDays === null ? [] : tooOld(backupsAmong(readdirSync(folder())), now, keepDays).map((b) => b.name);
  for (const name of removed) rmSync(join(folder(), name));
  record();
  return { file, bytes: content.length, sealed: Boolean(passphrase), removed };
}

/** A file that is ready to be put back: checked, decrypted and turned into statements. Nothing has been changed yet. */
export function readBackup(file: string, passphrase: string): { rebuild: string; isOlder: boolean } | "locked" {
  if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
  const content = readFileSync(file);
  const dump = isSealed(content) ? unseal(content, passphrase) : content;
  if (!dump) return "locked";

  const all = allMigrations();
  const known = new Set(all.map((m) => m.version));
  const history = postgres("pg_restore", ["--data-only", "--schema=supabase_migrations", "--file=-"], dump).toString();
  const table = /^COPY supabase_migrations\.schema_migrations \((.*)\) FROM stdin;\n([^]*?)^\\\.$/m.exec(history);
  const column = table ? table[1]!.split(", ").indexOf("version") : -1;
  const done = new Set(table ? table[2]!.split("\n").filter(Boolean).map((row) => row.split("\t")[column]!) : [...known].filter((v) => v <= FIRST_RELEASE));
  if ([...done].some((version) => !known.has(version))) throw new Error("This backup was made with a newer version of the application. Update the application first, then restore.");

  const rows = postgres("pg_restore", ["--data-only", "--disable-triggers", "--no-owner", "--exclude-schema=supabase_migrations", "--file=-"], dump).toString();
  const rebuild = [
    REMOVE_ALL,
    createHistory,
    emptyHistory,
    // The tables as they were when the backup was made, then its rows, then what came later.
    applyStatements(all.filter((m) => done.has(m.version))),
    rows,
    "reset all;",
    applyStatements(all.filter((m) => !done.has(m.version))),
    announce,
  ].join("\n");
  return { rebuild, isOlder: done.size < all.length };
}

const REMOVE_ALL = `
drop schema if exists app cascade;
do $$
declare v_all text;
begin
  select string_agg(line, ' ' order by step) into v_all from (
    select case relkind when 'S' then 2 else 1 end as step,
           format('drop %s if exists public.%I cascade;', case relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' else 'table' end, relname) as line
      from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'S')
    union all
    select 3, format('drop routine if exists %s cascade;', oid::regprocedure) from pg_proc where pronamespace = 'public'::regnamespace
    union all
    select 4, format('drop type if exists public.%I cascade;', typname) from pg_type where typnamespace = 'public'::regnamespace and typtype in ('e', 'd')
  ) as lines;
  if v_all is not null then execute v_all; end if;
end
$$;
delete from auth.users;
`;

/** One transaction: when anything does not fit, the database stays as it was. */
export function replaceWith(rebuild: string): void {
  psql(rebuild, "--single-transaction", "-o", "/dev/null");
  record();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** For a program that keeps running. A missed day is made up for as soon as the server is back. */
export async function everyDay(clock: string): Promise<never> {
  const last = newest();
  let next = nextTime(new Date(), clock);
  if (!last || next.getTime() - last.madeAt.getTime() > 1.5 * DAY) next = new Date();
  for (;;) {
    // In short steps, because a sleeping computer or a corrected clock would make one long wait wrong.
    while (Date.now() < next.getTime()) await pause(Math.min(next.getTime() - Date.now(), 60_000));
    try {
      const { file, bytes, removed } = makeBackup();
      console.log(`${new Date().toISOString()} Saved ${basename(file)} (${Math.ceil(bytes / 1024)} KB)${removed.length ? `, removed ${removed.length} old one(s)` : ""}.`);
      next = nextTime(new Date(), clock);
    } catch (error) {
      console.error(`${new Date().toISOString()} No backup was made: ${error instanceof Error ? error.message : error} The next try is in 15 minutes.`);
      next = new Date(Date.now() + 15 * 60_000);
    }
  }
}

/** Whether the daily backup works. A little more than a day, so a slow one is not an alarm. */
export const isRecent = (now = new Date()): boolean => {
  const last = newest();
  return last !== undefined && now.getTime() - last.madeAt.getTime() < 1.1 * DAY;
};
