import { createHash, randomBytes } from "node:crypto";

/** 256 random bits for an invitation link. Only the hash is stored, so a copy of the database opens nothing. */
export const newToken = (): string => randomBytes(32).toString("base64url");

export const sha256 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");
