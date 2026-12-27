import { describe, expect, it } from "vitest";
import { seal, unseal } from "@/lib/sealed";

const SECRET = "a-secret-that-only-the-server-knows";
const NAME = "Nur Aisyah binti Contoh";

describe("text in an address", () => {
  it.each([NAME, "Ä", "陈美玲", "SP-0002", "x".repeat(80)])("comes back unchanged: %s", (text) => {
    expect(unseal(seal(text, SECRET), SECRET)).toBe(text);
  });

  it("cannot be read or compared by someone who sees the address", () => {
    const [first, second] = [seal(NAME, SECRET), seal(NAME, SECRET)];
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[\w-]+$/);
    expect(Buffer.from(first, "base64url").toString("latin1")).not.toContain("Aisyah");
  });

  it("is ignored when it was changed, typed by hand or made with another secret", () => {
    const sealed = seal(NAME, SECRET);
    const bytes = Buffer.from(sealed, "base64url");
    bytes[bytes.length - 1]! ^= 1;
    expect(unseal(bytes.toString("base64url"), SECRET)).toBeNull();
    expect(unseal(sealed, "another secret")).toBeNull();
    for (const typed of ["", "Faridah", "x".repeat(200), sealed.slice(0, 20)]) expect(unseal(typed, SECRET)).toBeNull();
  });
});
