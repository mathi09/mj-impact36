import { describe, expect, it } from "vitest";
import { allMigrations } from "../../scripts/lib/migrations";
import { backupName, backupsAmong, isSealed, nextTime, seal, tooOld, unseal } from "../../scripts/lib/backup-file";

describe("an encrypted backup", () => {
  const content = Buffer.from("PGDMP Aminah binti Ujian, 012-345 6789");
  const passphrase = "kunci ujian tempatan 360";
  const file = seal(content, passphrase);

  it("hides its content and opens with the same passphrase", () => {
    expect(isSealed(file)).toBe(true);
    expect(isSealed(content)).toBe(false);
    expect(file.includes("Aminah")).toBe(false);
    expect(unseal(file, passphrase)?.equals(content)).toBe(true);
  });

  it("stays closed with another passphrase", () => {
    expect(unseal(file, "kunci ujian tempatan 361")).toBeNull();
    expect(unseal(file, "")).toBeNull();
  });

  it("is refused when anything in it was changed or is missing", () => {
    // One place in each part: salt, nonce, check value and content.
    for (const position of [10, 30, 40, file.length - 1]) {
      const changed = Buffer.from(file);
      changed[position] = changed[position]! ^ 1;
      expect(unseal(changed, passphrase), `byte ${position}`).toBeNull();
    }
    expect(unseal(file.subarray(0, file.length - 1), passphrase)).toBeNull();
    expect(unseal(file.subarray(0, 20), passphrase)).toBeNull();
    expect(unseal(content, passphrase)).toBeNull();
  });

  it("looks different every time", () => {
    expect(seal(content, passphrase).equals(file)).toBe(false);
  });
});

describe("the folder with backups", () => {
  const at = (iso: string) => new Date(iso);

  it("shows the Malaysian time in each name", () => {
    expect(backupName(at("2026-12-27T18:30:05Z"), true)).toBe("mj-impact360-2026-12-28-02-30-05.encrypted");
    expect(backupName(at("2026-12-27T18:30:05Z"), false)).toBe("mj-impact360-2026-12-28-02-30-05.dump");
  });

  it("lists backups by time, newest first, and ignores everything else", () => {
    const names = ["mj-impact360-2026-12-26-02-30-00.dump", "notes.txt", "mj-impact360-2026-12-28-02-30-00.encrypted", "mj-impact360-2026-12-29-02-30-00.encrypted.unfinished", "mj-impact360-latest.dump"];
    expect(backupsAmong(names)).toEqual([
      { name: "mj-impact360-2026-12-28-02-30-00.encrypted", madeAt: at("2026-12-27T18:30:00Z"), sealed: true },
      { name: "mj-impact360-2026-12-26-02-30-00.dump", madeAt: at("2026-12-25T18:30:00Z"), sealed: false },
    ]);
  });

  it("gives up old ones, but never the newest seven", () => {
    const now = at("2026-12-28T00:00:00Z");
    const daily = (count: number, from = now) => backupsAmong(Array.from({ length: count }, (_, i) => backupName(new Date(from.getTime() - i * 86_400_000), true)));
    expect(tooOld(daily(30), now, 30)).toEqual([]);
    expect(tooOld(daily(33), now, 30)).toHaveLength(2);
    expect(tooOld(daily(9, at("2026-01-10T00:00:00Z")), now, 30)).toHaveLength(2);
  });
});

describe("the next daily backup", () => {
  const next = (now: string, clock: string) => nextTime(new Date(now), clock).toISOString();

  it("follows the clock in Malaysia", () => {
    // 01:00 and 03:00 on 28 December there.
    expect(next("2026-12-27T17:00:00Z", "02:30")).toBe("2026-12-27T18:30:00.000Z");
    expect(next("2026-12-27T19:00:00Z", "02:30")).toBe("2026-12-28T18:30:00.000Z");
    expect(next("2026-12-27T18:30:00Z", "02:30")).toBe("2026-12-28T18:30:00.000Z");
    expect(next("2026-12-31T15:59:00Z", "00:00")).toBe("2026-12-31T16:00:00.000Z");
  });

  it("needs a real time", () => {
    for (const clock of ["2:30", "24:00", "02.30", ""]) expect(() => nextTime(new Date(), clock)).toThrow("is not a time");
  });
});

describe("the steps that build the database", () => {
  it("can all run inside one transaction, because a restore needs that", () => {
    for (const { version, sql } of allMigrations()) {
      const bare = sql.replace(/--.*$/gm, "");
      expect(/\b(concurrently|add value|vacuum|create database|commit|rollback)\b/i.exec(bare)?.[0], version).toBeUndefined();
    }
  });

  it("have a version of their own each", () => {
    const versions = allMigrations().map((m) => m.version);
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions.length).toBeGreaterThan(13);
  });
});
