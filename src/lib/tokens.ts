import { createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";

/** 256 random bits for a link that opens something. Only the hash is stored, so a copy of the database opens nothing. */
export const newToken = (): string => randomBytes(32).toString("base64url");

export const sha256 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");

/**
 * For counting something without storing it, such as who tried to sign in.
 * Addresses are easy to guess, so a plain hash could be worked out from a copy
 * of the database. This one also needs the server's secret.
 */
export const keyedHash = (value: string, purpose: string, secret: string): string =>
  createHmac("sha256", Buffer.from(hkdfSync("sha256", secret, "", purpose, 32))).update(value).digest("hex");

/** What sign-in attempts are counted under. Shared with the command that sets a new password. */
export const attemptKey = (kind: string, subject: string, secret: string): string => keyedHash(`${kind}:${subject}`, "sign-in attempts", secret);
