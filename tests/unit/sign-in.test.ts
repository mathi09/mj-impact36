import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { refused } from "@/data/client";
import { signInCode } from "@/domain/validation";
import { clientAddress } from "@/lib/address";
import { attemptKey, sha256 } from "@/lib/tokens";

describe("the address a request came from", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["203.0.113.7:52144", "203.0.113.7"],
    [" 198.51.100.2 , 203.0.113.7 ", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:aa:bb:1:2:3:4", "2001:db8:aa:bb::/64"],
    ["2001:DB8:00AA:00bb::9", "2001:db8:aa:bb::/64"],
    ["[2001:db8::1]:443", "2001:db8:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
  ])("reads %s as %s", (header, address) => expect(clientAddress(header)).toBe(address));

  it.each([null, undefined, "", "unknown", "203.0.113", "a, b", "203.0.113.7, <script>"])("ignores %s", (header) => expect(clientAddress(header)).toBeNull());

  it("gives one household the same address, however its devices are numbered", () => {
    expect(clientAddress("2001:db8:aa:bb:1111::1")).toBe(clientAddress("2001:db8:aa:bb:2222::2"));
    expect(clientAddress("2001:db8:aa:bb::1")).not.toBe(clientAddress("2001:db8:aa:bc::1"));
  });
});

describe("what sign-in attempts are counted under", () => {
  const SECRET = "a-secret-that-only-the-server-knows";
  it("is the same for one account and different for every kind, account and server", () => {
    const key = attemptKey("password", "coach@example.org", SECRET);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(attemptKey("password", "coach@example.org", SECRET)).toBe(key);
    const others = [attemptKey("client", "coach@example.org", SECRET), attemptKey("password", "couch@example.org", SECRET), attemptKey("password", "coach@example.org", "another secret")];
    expect(new Set([key, sha256("coach@example.org"), ...others]).size).toBe(5);
  });
});

describe("a code from the phone", () => {
  it.each([["123456", "123456"], ["123 456", "123456"], [" 012345 ", "012345"]])("accepts %s", (typed, code) => expect(signInCode.parse(typed)).toBe(code));
  it.each(["", "12345", "1234567", "12a456", "123-456", undefined])("refuses %s", (typed) => expect(signInCode.safeParse(typed).success).toBe(false));
});

describe("an answer of the sign-in service", () => {
  /** What the library makes of an answer. Without a status, the connection breaks. */
  async function ask(status?: number, body = "") {
    const server = createServer((_, answer) => {
      if (status) answer.writeHead(status, { "content-type": body.startsWith("{") ? "application/json" : "text/html" }).end(body);
      else answer.destroy();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { auth } = createClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "key", { auth: { persistSession: false, autoRefreshToken: false } });
    const user = await auth.getUser("a.b.c");
    const signIn = await auth.signInWithPassword({ email: "coach@example.org", password: "wrong" });
    server.close();
    return [user.error, signIn.error];
  }

  it.each([
    [403, '{"code":403,"error_code":"session_not_found","msg":"Session does not exist"}'],
    [403, '{"code":403,"error_code":"user_not_found","msg":"User does not exist"}'],
    [401, '{"code":401,"error_code":"bad_jwt","msg":"invalid JWT"}'],
    [400, '{"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}'],
  ])("%i %s is a no", async (status, body) => {
    for (const error of await ask(status, body)) expect(error && refused(error)).toBe(true);
  });

  it.each([
    [undefined, ""],
    [500, '{"code":500,"error_code":"unexpected_failure","msg":"Unable to connect to the database"}'],
    [502, "<html>Bad gateway</html>"],
    [503, ""],
    [504, '{"code":504,"error_code":"request_timeout","msg":"Processing this request timed out"}'],
    [429, '{"code":429,"error_code":"over_request_rate_limit","msg":"Request rate limit reached"}'],
    [200, "<html>Another program answered</html>"],
  ])("%s %s says nothing about the person", async (status, body) => {
    for (const error of await ask(status, body)) expect(error && refused(error)).toBe(false);
  });

  it("knows that nobody is signed in without asking", async () => {
    const { error } = await createClient("http://127.0.0.1:9", "key", { auth: { persistSession: false, autoRefreshToken: false } }).auth.getUser();
    expect(error && refused(error)).toBe(true);
  });
});
