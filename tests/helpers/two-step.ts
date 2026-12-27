/** Stands in for the authenticator app on somebody's phone. */
import { createHmac } from "node:crypto";
import type { Db } from "../../src/data/client";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIOD_MS = 30_000;

/** The six digits an app shows for a key at a moment (RFC 6238 with SHA-1 and 30 seconds). */
export function codeFor(key: string, at = Date.now()): string {
  const bits = [...key.replace(/[\s=]/g, "").toUpperCase()].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / PERIOD_MS)));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const offset = mac.at(-1)! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Six digits that are certainly wrong now and for the next minutes. */
export function wrongCodeFor(key: string): string {
  const near = new Set(Array.from({ length: 21 }, (_, i) => codeFor(key, Date.now() + (i - 10) * PERIOD_MS)));
  for (let n = 111_111; ; n += 1) if (!near.has(String(n))) return String(n);
}

export interface Device {
  id: string;
  key: string;
}

/** Sets up two-step sign-in for a signed-in person. Their connection has passed the second step afterwards. */
export async function addDevice(db: Db, name = "Telefon ujian"): Promise<Device> {
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: name, issuer: "MJ Impact360" });
  if (error) throw new Error(`Could not add a device: ${error.code ?? error.message}`);
  const device = { id: data.id, key: data.totp.secret };
  await passSecondStep(db, device);
  return device;
}

export async function passSecondStep(db: Db, device: Device): Promise<void> {
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId: device.id, code: codeFor(device.key) });
  if (error) throw new Error(`The code was refused: ${error.code ?? error.message}`);
}
