import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type Db } from "@/data/client";
import { newToken, sha256 } from "@/lib/tokens";
import { addExistingMember, anonymous, privileged } from "../../scripts/lib/local";
import { answer, createWorkspace, stored, type Workspace } from "../helpers/workspace";

/** Links for a forgotten password, checked against the database itself. */
let ws: Workspace;
let other: Workspace;
const server = privileged();
const link = () => sha256(newToken());
const start = async (email: string, hash: string) => must(await server.rpc("start_password_link", { p_email: email, p_token_hash: hash }));
const isOpen = async (hash: string) => must(await server.rpc("password_link_is_open", { p_token_hash: hash }));
const claim = async (hash: string) => maybe(await server.rpc("claim_password_link", { p_token_hash: hash }));
const settle = async (hash: string, done: boolean) => maybe(await server.rpc("settle_password_link", { p_token_hash: hash, p_done: done }));

beforeAll(async () => {
  [ws, other] = await Promise.all([createWorkspace("Pautan"), createWorkspace("Pautan Kedua")]);
  await addExistingMember(other.admin.db, other.orgId, "coach", { email: ws.coachA.email, fullName: ws.coachA.name }, ws.coachA.id);
});

describe("a link for a new password", () => {
  it("is a matter for the server alone", async () => {
    const hash = link();
    for (const db of [anonymous(), ws.coachA.db, ws.admin.db, ws.platform.db]) {
      const calls = [
        db.rpc("start_password_link", { p_email: ws.coachA.email, p_token_hash: hash }),
        db.rpc("password_link_is_open", { p_token_hash: hash }),
        db.rpc("claim_password_link", { p_token_hash: hash }),
        db.rpc("settle_password_link", { p_token_hash: hash, p_done: true }),
        db.rpc("forget_attempts", { p_kind: "password", p_key_hash: hash }),
        db.rpc("log_new_password", { p_user: ws.coachA.id, p_by_person: true }),
      ];
      expect(await Promise.all(calls.map(answer))).toEqual(calls.map(() => "42501"));
    }
  });

  it("is made for the stored address only, however it was typed", async () => {
    await stored("update public.profiles set preferred_language = 'ms' where user_id = $1", [ws.coachA.id]);
    expect(await start(` ${ws.coachA.email.toUpperCase()} `, link())).toEqual([{ email: ws.coachA.email, language: "ms" }]);
    const hash = link();
    expect(await start(`tiada.${ws.tag}@ujian.example`, hash)).toEqual([]);
    expect(await isOpen(hash)).toBe(false);
  });

  it("goes to one of twenty who use it at the same moment", async () => {
    const hash = link();
    await start(ws.coachA.email, hash);
    const winners = (await Promise.all(Array.from({ length: 20 }, () => claim(hash)))).filter(Boolean);
    expect(winners).toEqual([ws.coachA.id]);
  });

  it("can be used again only when the first try could not be finished", async () => {
    const [hash, second] = [link(), link()];
    await start(ws.coachB.email, hash);
    await start(ws.coachB.email, second);
    expect(await claim(hash)).toBe(ws.coachB.id);
    expect(await claim(hash)).toBeNull();
    await settle(hash, false);
    expect(await claim(hash)).toBe(ws.coachB.id);
    await settle(hash, true);
    // The other link of the same person ends as well. Those of other people do not.
    const untouched = link();
    await start(ws.manager.email, untouched);
    expect(await Promise.all([hash, second, untouched].map(isOpen))).toEqual([false, false, true]);
  });

  it("does not stay blocked when the server stopped in the middle", async () => {
    const hash = link();
    await start(ws.coachB.email, hash);
    await claim(hash);
    await stored("update app.password_links set claimed_at = claimed_at - interval '61 seconds' where token_hash = $1", [hash]);
    expect(await claim(hash)).toBe(ws.coachB.id);
  });

  it("ends after one hour and is then removed", async () => {
    const hash = link();
    await start(ws.coachB.email, hash);
    const [row] = await stored<{ minutes: number }>("select extract(epoch from expires_at - now()) / 60 as minutes from app.password_links where token_hash = $1", [hash]);
    expect(Number(row!.minutes)).toBeCloseTo(60, 0);
    await stored("update app.password_links set expires_at = now() - interval '1 second' where token_hash = $1", [hash]);
    expect(await isOpen(hash)).toBe(false);
    expect(await claim(hash)).toBeNull();
    await start(ws.coachB.email, link());
    expect(await stored("select 1 from app.password_links where token_hash = $1", [hash])).toEqual([]);
  });

  it("is sent three times an hour at most", async () => {
    const key = link();
    const ask = async () => must(await server.rpc("start_attempt", { p_kind: "link", p_key_hash: key }))[0]!.wait_seconds;
    expect([await ask(), await ask(), await ask()]).toEqual([0, 0, 0]);
    expect(await ask()).toBeGreaterThan(3500);
    maybe(await server.rpc("forget_attempts", { p_kind: "link", p_key_hash: key }));
    expect(await ask()).toBe(0);
  });
});

describe("a new password", () => {
  const history = async (db: Db, orgId: string) =>
    must(await db.from("audit_events").select("actor_id, action, details").eq("organisation_id", orgId).eq("entity_id", ws.coachA.id).contains("details", { fields: ["password"] }).order("id"));

  it("is written to the history of every organisation of the person, without the password", async () => {
    maybe(await server.rpc("log_new_password", { p_user: ws.coachA.id, p_by_person: true }));
    maybe(await server.rpc("log_new_password", { p_user: ws.coachA.id, p_by_person: false }));
    const entry = (actor_id: string | null) => ({ actor_id, action: "memberships.update", details: { fields: ["password"] } });
    for (const { admin, orgId } of [ws, other]) expect(await history(admin.db, orgId)).toEqual([entry(ws.coachA.id), entry(null)]);
  });

  it("ends every session that was open", async () => {
    expect((await ws.coachA.db.auth.getUser()).data.user?.id).toBe(ws.coachA.id);
    const { error } = await server.auth.admin.updateUserById(ws.coachA.id, { password: "Kata-Laluan-Lain-55" });
    expect(error).toBeNull();
    const { data, error: ended } = await ws.coachA.db.auth.getUser();
    expect([data.user, ended?.name]).toEqual([null, "AuthSessionMissingError"]);
    expect(await stored("select id from auth.sessions where user_id = $1", [ws.coachA.id])).toEqual([]);
  });
});
