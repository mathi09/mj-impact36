/**
 * What a backup file looks like, when the next one is due, and which old ones
 * may go. Nothing here touches the database or the disk.
 *
 * Without a passphrase a backup is the file that pg_dump wrote (format
 * "custom"), which any PostgreSQL installation can read. With one it is
 *
 *   "MJI360-1"  8 bytes, salt 16, nonce 12, check value 16, then the encrypted file
 *
 * encrypted with AES-256-GCM. scrypt makes the key from the passphrase and the
 * salt (N 131072, r 8, p 1). A wrong passphrase and a changed file are both
 * noticed before anything is used.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const MARK = Buffer.from("MJI360-1");
const [SALT, NONCE, CHECK] = [16, 12, 16];
const START = MARK.length + SALT + NONCE + CHECK;
export const PASSPHRASE_LENGTH = 16;

const keyFrom = (passphrase: string, salt: Buffer) => scryptSync(passphrase.normalize("NFC"), salt, 32, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });

export const isSealed = (file: Buffer) => file.subarray(0, MARK.length).equals(MARK);

export function seal(content: Buffer, passphrase: string): Buffer {
  const [salt, nonce] = [randomBytes(SALT), randomBytes(NONCE)];
  const cipher = createCipheriv("aes-256-gcm", keyFrom(passphrase, salt), nonce);
  cipher.setAAD(MARK);
  const body = Buffer.concat([cipher.update(content), cipher.final()]);
  return Buffer.concat([MARK, salt, nonce, cipher.getAuthTag(), body]);
}

/** Null when the passphrase is another one or the file was changed. Nobody can tell which of the two. */
export function unseal(file: Buffer, passphrase: string): Buffer | null {
  if (!isSealed(file) || file.length < START) return null;
  const part = (from: number, length: number) => file.subarray(from, from + length);
  const salt = part(MARK.length, SALT);
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(passphrase, salt), part(MARK.length + SALT, NONCE), { authTagLength: CHECK });
  decipher.setAAD(MARK);
  decipher.setAuthTag(part(START - CHECK, CHECK));
  try {
    return Buffer.concat([decipher.update(file.subarray(START)), decipher.final()]);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Names and times. A name holds the Malaysian time, so people can read it.
// ---------------------------------------------------------------------------

const HOUR = 3_600_000;
const MALAYSIA = 8 * HOUR;
export const DAY = 24 * HOUR;

export const backupName = (at: Date, sealed: boolean): string =>
  `mj-impact360-${new Date(at.getTime() + MALAYSIA).toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${sealed ? "encrypted" : "dump"}`;

export interface Backup {
  name: string;
  madeAt: Date;
  sealed: boolean;
}

/** The backups among the files of a folder, newest first. Other files are left alone. */
export function backupsAmong(names: readonly string[]): Backup[] {
  return names
    .map((name) => ({ name, parts: /^mj-impact360-(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)\.(dump|encrypted)$/.exec(name) }))
    .filter(({ parts }) => parts !== null)
    .map(({ name, parts }) => {
      const [year, month, day, hour, minute, second] = parts!.slice(1, 7).map(Number) as [number, number, number, number, number, number];
      return { name, madeAt: new Date(Date.UTC(year, month - 1, day, hour, minute, second) - MALAYSIA), sealed: parts![7] === "encrypted" };
    })
    .sort((a, b) => b.madeAt.getTime() - a.madeAt.getTime());
}

/** The newest ones stay whatever their age, so a stopped clock or a long pause never leaves an empty folder. */
export const ALWAYS_KEEP = 7;
export const tooOld = (backups: readonly Backup[], now: Date, keepDays: number): Backup[] =>
  backups.slice(ALWAYS_KEEP).filter((b) => now.getTime() - b.madeAt.getTime() > keepDays * DAY);

/** The next time the clock in Malaysia shows this hour and minute. */
export function nextTime(now: Date, clock: string): Date {
  const parts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  if (!parts) throw new Error(`"${clock}" is not a time. Write it like 02:30.`);
  const midnight = Math.floor((now.getTime() + MALAYSIA) / DAY) * DAY - MALAYSIA;
  const today = midnight + Number(parts[1]) * HOUR + Number(parts[2]) * 60_000;
  return new Date(today > now.getTime() ? today : today + DAY);
}
