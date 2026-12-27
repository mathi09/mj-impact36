import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isIsoDate, malaysianDate, monthStart, parseMalaysianDate } from "@/domain/dates";

describe("dates", () => {
  it("accepts real days only", () => {
    for (const date of ["2026-12-28", "2028-02-29", "1900-01-01", "2199-12-31"]) expect(isIsoDate(date), date).toBe(true);
    for (const date of ["2027-02-29", "2026-13-01", "2026-04-31", "2026-1-5", "28/12/2026", "", null, undefined, 20261228]) expect(isIsoDate(date), String(date)).toBe(false);
  });

  it("refuses a year that somebody typed with too few or too many digits", () => {
    // A date box turns 27 into 0027 and accepts 20270.
    for (const date of ["0027-01-12", "0202-01-12", "20270-01-12", "9999-12-31"]) expect(isIsoDate(date), date).toBe(false);
    expect(parseMalaysianDate("12/01/0027")).toBeNull();
    expect(parseMalaysianDate("12/01/2027")).toBe("2027-01-12");
  });

  it("counts days and months over the end of a year", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2199-12-31", 1)).toBe("2200-01-01");
    expect(daysBetween("2026-12-28", "2027-01-04")).toBe(7);
    expect(monthStart("2027-01-15", -1)).toBe("2026-12-01");
  });

  it("starts a new day at midnight in Malaysia", () => {
    expect(malaysianDate(new Date("2026-12-27T15:59:59Z"))).toBe("2026-12-27");
    expect(malaysianDate(new Date("2026-12-27T16:00:00Z"))).toBe("2026-12-28");
  });
});
