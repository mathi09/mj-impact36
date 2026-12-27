import { randomBytes } from "node:crypto";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { maybe, must, type Db } from "@/data/client";
import { sha256 } from "@/lib/tokens";
import { addExistingMember, anonymous, assertDisposable, privileged, setting, signIn } from "../../scripts/lib/local";
import { addDevice, passSecondStep, wrongCodeFor, type Device } from "../helpers/two-step";
import { answer, createWorkspace, enrol, PASSWORD, stored, type Member, type Workspace } from "../helpers/workspace";

/** Two-step sign-in and the limit on guessing, checked against the database itself. */
let ws: Workspace;
let other: Workspace;
beforeAll(async () => {
  [ws, other] = await Promise.all([createWorkspace("Dua Langkah"), createWorkspace("Jiran Dua Langkah")]);
  await enrol(ws, ws.cohortA, "Faridah binti Ujian", { phone: "+60123456703" });
});

const rule = (db: Db, two_step_for: "nobody" | "admins" | "managers" | "staff" | "everyone") => db.from("organisations").update({ two_step_for }).eq("id", ws.orgId).select("id");
const cohorts = async (db: Db, orgId = ws.orgId) => must(await db.from("cohorts").select("id").eq("organisation_id", orgId)).length;
const status = async (db: Db) => must(await db.rpc("my_sign_in"))[0]!;
const tables = async () => (await stored<{ name: string }>("select tablename as name from pg_tables where schemaname = 'public' order by 1")).map((r) => r.name);

/** Number of rows by table. A refusal counts as none. */
async function readable(db: Db): Promise<Record<string, number>> {
  const counts = await Promise.all(
    (await tables()).map(async (name) => {
      const { count, error } = await db.from(name as "participants").select("*", { count: "exact", head: true });
      return [name, error ? 0 : (count ?? 0)] as const;
    }),
  );
  return Object.fromEntries(counts.filter(([, n]) => n > 0));
}

describe("a password without the code", () => {
  let device: Device;
  let half: Db;
  beforeAll(async () => {
    device = await addDevice(ws.admin.db);
    half = await signIn(ws.admin.email, PASSWORD);
  });

  it("opens nothing, for an administrator as well", async () => {
    expect(await status(half)).toEqual({ has_device: true, step_done: false, waiting: [], platform_waiting: false, platform_must: false });
    // Only the person's own name and language, for the page that asks for the code.
    expect(await readable(half)).toEqual({ profiles: 1 });
    expect(must(await half.from("profiles").select("user_id"))).toEqual([{ user_id: ws.admin.id }]);
  });

  it("changes nothing", async () => {
    expect(must(await half.from("profiles").update({ full_name: "Nama Pencuri" }).eq("user_id", ws.admin.id).select("user_id"))).toEqual([]);
    expect(must(await rule(half, "nobody"))).toEqual([]);
    expect(await answer(half.rpc("set_member", { p_org: ws.orgId, p_user: ws.coachA.id, p_role: "org_admin", p_status: "active" }))).toBe("42501");
    expect(await answer(half.rpc("create_invitation", { p_org: ws.orgId, p_email: `pencuri.${ws.tag}@ujian.example`, p_role: "org_admin", p_token_hash: sha256("pencuri") }))).toBe("42501");
    expect(await answer(half.rpc("member_two_step", { p_org: ws.orgId }))).toBe("42501");
  });

  it("can neither remove the device nor add another one, nor choose a new password", async () => {
    expect((await half.auth.mfa.unenroll({ factorId: device.id })).error?.code).toBe("insufficient_aal");
    expect((await half.auth.mfa.enroll({ factorType: "totp", friendlyName: "Telefon pencuri" })).error?.code).toBe("insufficient_aal");
    expect((await half.auth.updateUser({ password: "Kata-Laluan-Pencuri-1" })).error?.code).toBe("insufficient_aal");
  });

  it("is completed by the right code only", async () => {
    const wrong = await half.auth.mfa.challengeAndVerify({ factorId: device.id, code: wrongCodeFor(device.key) });
    expect(wrong.error?.code).toBe("mfa_verification_failed");
    expect(await cohorts(half)).toBe(0);
    await passSecondStep(half, device);
    expect(await status(half)).toMatchObject({ has_device: true, step_done: true, waiting: [] });
    expect(await cohorts(half)).toBe(2);
  });
});

describe("the rule of an organisation", () => {
  it("cannot be made by somebody who has not set it up, so that nobody locks themselves out", async () => {
    expect(await answer(other.admin.db.from("organisations").update({ two_step_for: "admins" }).eq("id", other.orgId))).toBe("two_step_first");
    expect(await answer(other.admin.db.from("organisations").update({ two_step_for: "nobody" }).eq("id", other.orgId))).toBe("allowed");
    expect(must(await rule(ws.manager.db, "managers"))).toEqual([]);
  });

  it("closes the organisation for the chosen roles until they have set it up, and for nobody else", async () => {
    expect(must(await rule(ws.admin.db, "managers"))).toHaveLength(1);
    expect(await Promise.all([ws.admin, ws.manager, ws.coachA].map((p) => cohorts(p.db)))).toEqual([2, 0, 1]);
    expect(await status(ws.manager.db)).toEqual({ has_device: false, step_done: false, waiting: [{ id: ws.orgId, name: ws.orgName }], platform_waiting: false, platform_must: false });
    expect((await status(ws.coachA.db)).waiting).toEqual([]);
    expect(must(await ws.manager.db.from("organisations").select("id"))).toEqual([]);
    expect(await answer(ws.manager.db.rpc("enrol_participant", { p_cohort: ws.cohortA, p_full_name: "Tidak Jadi Ujian" }))).toBe("42501");

    expect(must(await rule(ws.admin.db, "staff"))).toHaveLength(1);
    expect(await cohorts(ws.coachA.db)).toBe(0);
    expect(must(await ws.funder.db.from("organisations").select("id"))).toHaveLength(1);
    expect(must(await rule(ws.admin.db, "everyone"))).toHaveLength(1);
    expect(must(await ws.funder.db.from("organisations").select("id"))).toEqual([]);

    await addDevice(ws.manager.db);
    expect(await cohorts(ws.manager.db)).toBe(2);
    must(await rule(ws.admin.db, "nobody"));
    expect(await Promise.all([ws.manager, ws.coachA].map((p) => cohorts(p.db)))).toEqual([2, 1]);
  });

  it("leaves the other organisations of the same person open", async () => {
    await addExistingMember(other.admin.db, other.orgId, "coach", { email: ws.coachB.email, fullName: ws.coachB.name }, ws.coachB.id);
    maybe(await other.manager.db.from("cohort_coaches").insert({ organisation_id: other.orgId, cohort_id: other.cohortA, user_id: ws.coachB.id }).select());
    must(await rule(ws.admin.db, "staff"));
    expect([await cohorts(ws.coachB.db), await cohorts(ws.coachB.db, other.orgId)]).toEqual([0, 1]);
    must(await rule(ws.admin.db, "nobody"));
  });

  it("shows an administrator who is ready, and nobody else", async () => {
    const ready = must(await ws.admin.db.rpc("member_two_step", { p_org: ws.orgId }));
    const isOn = (person: Member) => ready.find((r) => r.user_id === person.id)?.is_on;
    expect([ws.admin, ws.manager, ws.coachA, ws.funder].map(isOn)).toEqual([true, true, false, false]);
    for (const person of [ws.manager, ws.coachA, ws.funder, other.admin]) expect(await answer(person.db.rpc("member_two_step", { p_org: ws.orgId })), person.email).toBe("42501");
  });
});

describe("the rule for platform administrators", () => {
  /** In one transaction that is always undone, because this rule is shared by the whole installation. */
  async function pretend<T>(work: (as: (person: Member, level: "aal1" | "aal2", sql: string) => Promise<unknown>) => Promise<T>): Promise<T> {
    assertDisposable();
    const client = new pg.Client({ connectionString: setting("DATABASE_URL") });
    await client.connect();
    try {
      await client.query("begin");
      return await work(async (person, level, sql) => {
        await client.query("savepoint one");
        await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: person.id, role: "authenticated", aal: level })]);
        await client.query("set local role authenticated");
        try {
          return Object.values((await client.query(sql)).rows[0] ?? {})[0];
        } catch (error) {
          await client.query("rollback to savepoint one");
          return (error as Error).message;
        } finally {
          await client.query("reset role");
        }
      });
    } finally {
      await client.query("rollback").catch(() => {});
      await client.end();
    }
  }

  it("is made by one who uses it, and closes the platform pages for the others", async () => {
    const seen = "select count(*)::int from public.organisations where slug like 'ujian-%'";
    const make = "select public.set_platform_two_step(true)";
    await pretend(async (as) => {
      expect(await as(ws.admin, "aal2", make)).toBe("not_allowed");
      expect(await as(ws.platform, "aal1", make)).toBe("two_step_first");
      expect(await as(ws.platform, "aal1", "select platform_must from public.my_sign_in()")).toBe(false);
      expect(await as(ws.platform, "aal2", make)).toBe("");
      expect(await as(ws.platform, "aal2", seen)).toBeGreaterThan(1);
      expect(await as(ws.platform, "aal1", seen)).toBe(0);
      expect(await as(ws.platform, "aal1", "select platform_waiting and platform_must from public.my_sign_in()")).toBe(true);
      expect(await as(ws.platform, "aal1", "select count(*)::int from public.platform_admins")).toBe(0);
      expect(await as(ws.coachA, "aal1", "select platform_must from public.my_sign_in()")).toBe(false);
      expect(await as(ws.platform, "aal1", "select public.set_platform_two_step(false)")).toBe("not_allowed");
      expect(await as(ws.platform, "aal2", "select public.set_platform_two_step(false)")).toBe("");
      expect(await as(ws.platform, "aal1", seen)).toBeGreaterThan(1);
    });
  });
});

describe("the change history", () => {
  const lines = async (person: Member) =>
    must(await ws.admin.db.from("audit_events").select("actor_id, details").eq("organisation_id", ws.orgId).eq("entity", "memberships").eq("entity_id", person.id).order("id"))
      .map((e) => ({ actor: e.actor_id, ...(e.details as { fields?: string[]; after?: { two_step?: boolean } }) }))
      .filter((e) => e.fields?.includes("two_step"))
      .map((e) => [e.actor, e.after!.two_step]);

  it("says who switched it on or off, once for each change", async () => {
    expect(await lines(ws.admin)).toEqual([[ws.admin.id, true]]);
    const [first, second] = [await addDevice(ws.coachA.db, "Telefon"), await addDevice(ws.coachA.db, "Tablet")];
    expect(await lines(ws.coachA)).toEqual([[ws.coachA.id, true]]);
    for (const device of [first, second]) expect((await ws.coachA.db.auth.mfa.unenroll({ factorId: device.id })).error).toBeNull();
    expect(await lines(ws.coachA)).toEqual([[ws.coachA.id, true], [ws.coachA.id, false]]);
  });

  it("shows a reset by whoever runs the server as a change by the system", async () => {
    await Promise.all([addDevice(ws.funder.db, "Telefon").then(() => addDevice(ws.funder.db, "Tablet"))]);
    await stored("delete from auth.mfa_factors where user_id = $1", [ws.funder.id]);
    expect(await lines(ws.funder)).toEqual([[ws.funder.id, true], [null, false]]);
  });

  it("records a change of the rule", async () => {
    const events = must(await ws.admin.db.from("audit_events").select("actor_id, details").eq("organisation_id", ws.orgId).eq("entity", "organisations").eq("action", "organisations.update").order("id"));
    expect(events[0]).toMatchObject({ actor_id: ws.admin.id, details: { fields: ["two_step_for"], before: { two_step_for: "nobody" }, after: { two_step_for: "managers" } } });
  });
});

describe("the limit on guessing", () => {
  const start = async (kind: string, key: string) => must(await privileged().rpc("start_attempt", { p_kind: kind, p_key_hash: key }))[0]!;
  const someone = () => sha256(randomBytes(8));

  it("is kept by the server and cannot be called by anybody else", async () => {
    for (const db of [anonymous(), ws.coachB.db, ws.admin.db]) {
      expect(await answer(db.rpc("start_attempt", { p_kind: "password", p_key_hash: someone() }))).toBe("42501");
      expect(await answer(db.rpc("settle_attempt", { p_attempt: 1, p_right: true }))).toBe("42501");
    }
    expect(await answer(privileged().rpc("start_attempt", { p_kind: "lain", p_key_hash: someone() }))).toBe("42501");
  });

  it("lets through eight passwords, also when forty arrive at the same moment", async () => {
    const key = someone();
    const all = await Promise.all(Array.from({ length: 40 }, () => start("password", key)));
    expect(all.filter((a) => a.wait_seconds === 0)).toHaveLength(8);
    for (const refused of all.filter((a) => a.wait_seconds > 0)) {
      expect(refused.attempt_id).toBeNull();
      expect(refused.wait_seconds).toBeGreaterThan(280);
      expect(refused.wait_seconds).toBeLessThanOrEqual(300);
    }
    expect((await start("password", someone())).wait_seconds).toBe(0);
  });

  it("lets through five codes in a quarter of an hour and twenty in a day", async () => {
    const key = someone();
    for (let round = 0; round < 4; round += 1) {
      for (let i = 0; i < 5; i += 1) expect((await start("code", key)).wait_seconds).toBe(0);
      expect((await start("code", key)).wait_seconds).toBeGreaterThan(0);
      await stored("update app.sign_in_attempts set made_at = made_at - interval '16 minutes' where key_hash = $1", [key]);
    }
    const { wait_seconds } = await start("code", key);
    expect(wait_seconds).toBeGreaterThan(22 * 3600);
    await stored("update app.sign_in_attempts set made_at = made_at - interval '1 day' where key_hash = $1", [key]);
    expect((await start("code", key)).wait_seconds).toBe(0);
    // Old attempts are gone, not only ignored.
    expect(await stored("select id from app.sign_in_attempts where key_hash = $1", [key])).toHaveLength(1);
  });

  it("forgets the wrong ones after a right one, and takes back what could not be checked", async () => {
    const key = someone();
    for (let i = 0; i < 7; i += 1) await start("password", key);
    const unchecked = await start("password", key);
    expect((await start("password", key)).wait_seconds).toBeGreaterThan(0);
    maybe(await privileged().rpc("settle_attempt", { p_attempt: unchecked.attempt_id!, p_right: false }));
    const right = await start("password", key);
    expect(right.wait_seconds).toBe(0);
    maybe(await privileged().rpc("settle_attempt", { p_attempt: right.attempt_id!, p_right: true }));
    expect(await stored("select id from app.sign_in_attempts where key_hash = $1", [key])).toEqual([]);
  });
});
