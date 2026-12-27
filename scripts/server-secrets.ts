/**
 * Makes the secrets of a new server, as lines for deploy/.env. With "keys" only
 * the ones for sessions: use that when somebody may have seen the old ones.
 * Nothing is stored or sent, it is only printed.
 */
import { generateKeyPairSync, randomBytes, randomInt, randomUUID, sign } from "node:crypto";

const TEN_YEARS = 10 * 365 * 86_400;
const secret = () => randomBytes(32).toString("hex");
/** Letters and digits that are not mistaken for each other when somebody writes them down. */
const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const readable = () => Array.from({ length: 7 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");

function sessionKeys(): Record<string, string> {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const about = { kid: randomUUID(), use: "sig", alg: "ES256" };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const token = (role: string) => {
    const content = `${encode({ alg: "ES256", kid: about.kid, typ: "JWT" })}.${encode({ iss: "impact360", role, iat: now, exp: now + TEN_YEARS })}`;
    return `${content}.${sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  return {
    JWT_SECRET: secret(),
    JWT_PRIVATE_KEYS: `'${JSON.stringify([{ ...privateKey.export({ format: "jwk" }), ...about, key_ops: ["sign", "verify"] }])}'`,
    JWT_PUBLIC_KEYS: `'${JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), ...about, key_ops: ["verify"] }] })}'`,
    PUBLISHABLE_KEY: token("anon"),
    SECRET_KEY: token("service_role"),
  };
}

const all = process.argv[2] === "keys" ? {} : { BACKUP_PASSPHRASE: readable(), DB_PASSWORD: secret(), AUTH_DB_PASSWORD: secret(), REST_DB_PASSWORD: secret() };
for (const [name, value] of Object.entries({ ...all, ...sessionKeys() })) console.log(`${name}=${value}`);
