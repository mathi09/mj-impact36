import { describe, expect, it } from "vitest";
import { safeText, toCsv } from "@/domain/csv";

describe("cells that a spreadsheet would run as a formula", () => {
  it.each(["=1+1", "+60123456789", "-2+3", "@SUM(A1)", "\t=1+1", "\r=1", " =1+1", "\u00a0=1", "＝1+1", "＋1", "－1", "＠x"])("%j is written as text", (text) => {
    expect(safeText(text)).toBe(`'${text}`);
  });
  it.each(["SP-0001", "Kota Setar", "3-5", "a=b", "2026-11", ""])("%j is left alone", (text) => expect(safeText(text)).toBe(text));
});

describe("the file", () => {
  it("keeps negative numbers, zero and gaps as they are", () => {
    expect(toCsv([["profit", "sales"], [-250.5, 0], [null, 1200]])).toBe("\ufeffprofit,sales\r\n-250.5,0\r\n,1200\r\n");
  });
  it("puts quotation marks around commas, quotation marks and line breaks", () => {
    expect(toCsv([['a,b', 'say "hi"', "two\nlines"]])).toBe('\ufeff"a,b","say ""hi""","two\nlines"\r\n');
  });
  it("refuses a value that is not a number", () => {
    expect(() => toCsv([[Number.NaN]])).toThrow();
    expect(() => toCsv([[Number.POSITIVE_INFINITY]])).toThrow();
  });
});
