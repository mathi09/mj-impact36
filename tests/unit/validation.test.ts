import { describe, expect, it } from "vitest";
import { visible } from "@/domain/validation";

describe("text copied from another program", () => {
  it("loses only the characters that nobody can see", () => {
    expect(visible("Kedai\u0000 Siti\u0007\u009f")).toBe("Kedai Siti");
    const kept = "Baris satu\r\n\tBaris dua: café, 你好, தமிழ் 😀";
    expect(visible(kept)).toBe(kept);
  });
});
