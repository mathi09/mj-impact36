/** Shared by the local scripts and the database tests. */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import pg from "pg";
import { acceptWithNewAccount } from "../../src/data/accounts";
import { must, type Db } from "../../src/data/client";
import type { Language, Role } from "../../src/domain/options";
import type { Database } from "../../src/lib/database.types";
import { newToken, sha256 } from "../../src/lib/tokens";
import { onServer } from "./postgres";

config({ path: ".env.local", quiet: true });

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run "npm run env:local" first.`);
  return value;
}

/** Stops unless this is a disposable database: one on this computer, or a server that its owner set apart for a demonstration. */
export function assertDisposable(): void {
  if (onServer()) {
    if (process.env.ALLOW_DEMO_SEED === "true") return;
    throw new Error("The demonstration is switched off on this server. It deletes everything that is there. If this server will never hold real people, add the line ALLOW_DEMO_SEED=true to the file .env, then run the command again.");
  }
  if (process.env.NODE_ENV === "production") throw new Error("Demo data is disabled in production.");
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error('Demo data is switched off. Set ALLOW_DEMO_SEED=true in .env.local, or run "npm run env:local".');
  }
  for (const name of ["SUPABASE_URL", "DATABASE_URL"]) {
    const host = new URL(setting(name)).hostname;
    if (!LOCAL_HOSTS.has(host)) throw new Error(`${name} points to ${host}. Demo data may only be written to a database on this computer.`);
  }
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const privileged = (): Db => createClient<Database>(setting("SUPABASE_URL"), setting("SUPABASE_SECRET_KEY"), options);
export const anonymous = (): Db => createClient<Database>(setting("SUPABASE_URL"), setting("SUPABASE_PUBLISHABLE_KEY"), options);

export async function signIn(email: string, password: string): Promise<Db> {
  const db = anonymous();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Could not sign in as ${email}: ${error.code ?? error.message}`);
  return db;
}

/** Straight to the database, past every access rule. For commands of the person who runs the server, and for tests. */
export async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: setting("DATABASE_URL") });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export interface Person {
  email: string;
  fullName: string;
  language?: Language;
}

export async function createPlatformAdmin(person: Person, password: string): Promise<string> {
  const admin = privileged();
  const { data, error } = await admin.auth.admin.createUser({ email: person.email, password, email_confirm: true });
  if (error) throw new Error(`Could not create ${person.email}: ${error.code ?? error.message}`);
  must(await admin.from("profiles").insert({ user_id: data.user.id, full_name: person.fullName, preferred_language: person.language ?? "en" }).select());
  must(await admin.from("platform_admins").insert({ user_id: data.user.id }).select());
  return data.user.id;
}

/** Same path as the invitation page: an administrator invites, the person accepts. Returns the new user's ID. */
export async function addMember(inviter: Db, orgId: string, role: Role, person: Person, password: string): Promise<string> {
  const token = newToken();
  must(await inviter.rpc("create_invitation", { p_org: orgId, p_email: person.email, p_role: role, p_token_hash: sha256(token) }));
  const admin = privileged();
  const { userId } = await acceptWithNewAccount(admin, {
    tokenHash: sha256(token),
    email: person.email,
    password,
    fullName: person.fullName,
    language: person.language ?? "en",
  });
  return userId;
}

/** For someone who already has an account, such as a coach who works with two organisations. */
export async function addExistingMember(inviter: Db, orgId: string, role: Role, person: Person, userId: string): Promise<void> {
  const token = newToken();
  must(await inviter.rpc("create_invitation", { p_org: orgId, p_email: person.email, p_role: role, p_token_hash: sha256(token) }));
  must(
    await privileged().rpc("accept_invitation", {
      p_token_hash: sha256(token),
      p_user: userId,
      p_full_name: person.fullName,
      p_language: person.language ?? "en",
    }),
  );
}
