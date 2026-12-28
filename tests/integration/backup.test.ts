import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isRecent, makeBackup, readBackup, replaceWith, summary } from "../../scripts/lib/backup";
import { allMigrations, applyStatements, assertUpToDate, missingSteps } from "../../scripts/lib/migrations";
import { postgres, psql } from "../../scripts/lib/postgres";
import { must } from "../../src/data/client";
import { createWorkspace, enrol, score, stored, type Workspace } from "../helpers/workspace";

/** A second database beside the usual one, so that nothing here touches the demonstration. */
const COPY = "impact360_restore_test";
const PASSPHRASE = "kunci ujian tempatan 360";
const folder = mkdtempSync(join(tmpdir(), "impact360-backup-"));
const usual = process.env.PGDATABASE;
let ws: Workspace;

const inCopy = () => (process.env.PGDATABASE = COPY);
const inUsual = () => (process.env.PGDATABASE = usual ?? "postgres");
/** Two texts differ in these lines although the databases are the same. */
const steady = (sql: Buffer) => sql.toString().replace(/^\\(un)?restrict .*$/gm, "");
const structure = () => [
  steady(postgres("pg_dump", ["--schema-only", "--schema=public", "--schema=app"])),
  steady(postgres("pg_dump", ["--schema-only", "--table=auth.mfa_factors"])),
];
const DATA = ["public.*", "app.*", "auth.users", "auth.identities", "auth.mfa_factors"].map((t) => `--table=${t}`);
/** Every row of every table, in an order that does not depend on when it was written. */
function rows(sql: string): Record<string, string[]> {
  const found: Record<string, string[]> = { counters: (sql.match(/^SELECT pg_catalog\.setval\(.*$/gm) ?? []).sort() };
  for (const [, table, body] of sql.matchAll(/^COPY (\S+) .*FROM stdin;\n([^]*?)^\\\.$/gm)) found[table!] = body!.split("\n").filter(Boolean).sort();
  // When a backup was made is written down after the backup.
  delete found["app.platform_settings"];
  return found;
}
const content = () => rows(postgres("pg_dump", ["--data-only", ...DATA]).toString());

function restore(file: string, passphrase = "") {
  const backup = readBackup(file, passphrase);
  if (backup === "locked") throw new Error("locked");
  replaceWith(backup.rebuild);
  return backup;
}

beforeAll(async () => {
  Object.assign(process.env, { BACKUP_FOLDER: folder, BACKUP_PASSPHRASE: PASSPHRASE });
  ws = await createWorkspace("Sandaran");
  const person = await enrol(ws, ws.cohortA, "Aminah binti Sandaran");
  await score(ws, person.enrolmentId, "baseline", 4);
  inUsual();
  const everything = postgres("pg_dump", ["--schema-only"]);
  psql(`drop database if exists ${COPY}`);
  psql(`create database ${COPY} template template1 owner postgres`);
  inCopy();
  psql(everything.toString(), "-o", "/dev/null");
});

afterAll(() => {
  inUsual();
  psql(`drop database if exists ${COPY}`);
  rmSync(folder, { recursive: true, force: true });
});

describe("a backup that is put back", () => {
  it("holds every row and builds the same tables and rules", () => {
    inUsual();
    const dump = postgres("pg_dump", ["--data-only", "--format=custom", ...DATA, "--table=supabase_migrations.schema_migrations"]);
    const [expected, before] = [structure(), rows(postgres("pg_restore", ["--file=-"], dump).toString())];
    const file = join(folder, "plain.dump");
    writeFileSync(file, dump);

    inCopy();
    expect(restore(file).isOlder).toBe(false);
    const after = content();
    expect(Object.keys(after).length).toBeGreaterThan(40);
    expect(after["public.participant_identities"]!.some((row) => row.includes("Aminah binti Sandaran"))).toBe(true);
    delete before["supabase_migrations.schema_migrations"];
    for (const table of Object.keys(before)) expect(after[table], table).toEqual(before[table]);
    expect(structure()).toEqual(expected);
  });

  it("survives a second round, encrypted, and is written down for the platform administrators", () => {
    inCopy();
    const before = content();
    const saved = makeBackup();
    expect(saved).toMatchObject({ sealed: true, removed: [] });
    expect(readdirSync(folder).filter((name) => name.endsWith(".encrypted"))).toHaveLength(1);
    expect(readBackup(saved.file, "another passphrase 1")).toBe("locked");
    expect(isRecent()).toBe(true);
    psql("delete from public.outcome_records; update public.organisations set name = 'Changed'");
    restore(saved.file, PASSPHRASE);
    expect(content()).toEqual(before);
    expect(psql("select last_backup_encrypted and last_backup_at > now() - interval '5 minutes' from app.platform_settings")).toBe("t");
  });

  it("changes nothing when any row does not fit", () => {
    inCopy();
    const [before, backup] = [summary(), readBackup(join(folder, "plain.dump"), "")];
    if (backup === "locked") throw new Error("locked");
    expect(() => replaceWith(`${backup.rebuild}\nselect 1 / 0;`)).toThrow("division by zero");
    expect(summary()).toBe(before);
  });

  it("is brought up to date when it comes from an older version", () => {
    inCopy();
    const expected = structure();
    const first = allMigrations().filter((m) => m.version <= "20261227000800");
    const empty = readBackup(join(folder, "plain.dump"), "");
    if (empty === "locked") throw new Error("locked");
    // The tables of the first release, with one person who signs in and one organisation.
    psql(
      `${empty.rebuild.slice(0, empty.rebuild.indexOf("set role", empty.rebuild.indexOf("delete from supabase_migrations")))}
       ${applyStatements(first)}
       insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'lama@ujian.example');
       insert into public.profiles (user_id, full_name) values ('11111111-1111-4111-8111-111111111111', 'Ujian Lama');
       insert into public.organisations (name, slug) values ('Organisasi Lama', 'ujian-lama');`,
      "--single-transaction",
      "-o",
      "/dev/null",
    );
    expect(psql("select to_regclass('public.answer_imports') is null")).toBe("t");
    expect(missingSteps()).toHaveLength(allMigrations().length - first.length);
    expect(assertUpToDate, "the demonstration is not written into older tables").toThrow('Run "npm run db:update" first. Your data stays.');

    // The first release did not write down its version, later ones do.
    const old = join(folder, "old.dump");
    writeFileSync(old, postgres("pg_dump", ["--data-only", "--format=custom", ...DATA]));
    const withVersion = makeBackup(new Date("2026-12-01T00:00:00Z")).file;
    for (const [file, passphrase] of [[old, ""], [withVersion, PASSPHRASE]] as const) {
      expect(restore(file, passphrase).isOlder).toBe(true);
      expect(psql("select name || ', ' || two_step_for from public.organisations")).toBe("Organisasi Lama, nobody");
      expect(psql("select full_name from public.profiles")).toBe("Ujian Lama");
      expect(structure()).toEqual(expected);
      expect(missingSteps()).toEqual([]);
    }
  });

  it("is refused when it comes from a newer version", () => {
    inCopy();
    psql("insert into supabase_migrations.schema_migrations (version, name) values ('29990101000000', 'later')");
    const { file } = makeBackup(new Date("2026-12-02T00:00:00Z"));
    expect(() => readBackup(file, PASSPHRASE)).toThrow("newer version");
  });
});

describe("the date of the last backup", () => {
  it("is shown to platform administrators", async () => {
    const [before] = await stored<{ last_backup_at: Date | null; last_backup_encrypted: boolean | null }>("select last_backup_at, last_backup_encrypted from app.platform_settings");
    try {
      await stored("select app.record_backup('2026-12-20T18:30:00Z', true)");
      expect(must(await ws.platform.db.rpc("last_backup"))).toEqual([{ made_at: "2026-12-20T18:30:00+00:00", is_encrypted: true }]);
    } finally {
      await stored("update app.platform_settings set last_backup_at = $1, last_backup_encrypted = $2", [before?.last_backup_at ?? null, before?.last_backup_encrypted ?? null]);
    }
  });
});
