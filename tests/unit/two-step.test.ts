import { describe, expect, it } from "vitest";
import { codeFor, wrongCodeFor } from "../helpers/two-step";

describe("the stand-in for an authenticator app", () => {
  it("gives the codes printed in RFC 6238", () => {
    // Appendix B lists eight digits for this key. Apps show the last six.
    const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect([59, 1111111109, 1234567890, 2000000000].map((second) => codeFor(key, second * 1000))).toEqual(["287082", "081804", "005924", "279037"]);
  });
  it("finds a code that is wrong", () => {
    const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(wrongCodeFor(key)).toMatch(/^\d{6}$/);
    expect(wrongCodeFor(key)).not.toBe(codeFor(key));
  });
});
