import { describe, expect, it } from "vitest";
import { displayPhone, looksLikeIdentityNumber, normalisePhone } from "@/domain/person";

describe("Malaysian mobile numbers", () => {
  it.each([
    ["012-345 6789", "+60123456789"],
    ["0123456789", "+60123456789"],
    ["12-3456789", "+60123456789"],
    ["6012 345 6789", "+60123456789"],
    ["+60 12-345 6789", "+60123456789"],
    ["+60 (0)12-345 6789", "+60123456789"],
    ["011-1234 5678", "+601112345678"],
  ])("%s becomes %s", (written, stored) => expect(normalisePhone(written)).toBe(stored));

  it.each(["", "04-928 4000", "123", "+65 9123 4567", "012-345 678", "call me", "012-345 6789 ext 2"])("refuses %s", (text) => expect(normalisePhone(text)).toBeNull());

  it("is shown the way it is read aloud", () => {
    expect(displayPhone("+60123456789")).toBe("012-345 6789");
    expect(displayPhone("+601112345678")).toBe("011-1234 5678");
  });
});

describe("identity card numbers", () => {
  it.each(["900101-02-5678", "900101025678", "IC 900101 02 5678"])("recognises %s", (text) => expect(looksLikeIdentityNumber(text)).toBe(true));
  it.each(["REG-001", "2027/0001", "", null, undefined, "1234567"])("lets %s through", (text) => expect(looksLikeIdentityNumber(text)).toBe(false));
});
