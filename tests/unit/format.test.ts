import { describe, expect, it } from "vitest";
import { formatDate, formatDateLong, formatDateTime, formatTime } from "@/i18n/format";

describe("dates on the screen", () => {
  it("write the month as a word in both languages", () => {
    expect([formatDate("2027-03-09", "en"), formatDate("2027-03-09", "ms")]).toEqual(["9 Mar 2027", "9 Mac 2027"]);
    expect([formatDateLong("2027-08-31", "en"), formatDateLong("2027-08-31", "ms")]).toEqual(["Tue, 31 Aug 2027", "Sel, 31 Ogos 2027"]);
  });

  it("give a stored time the day it was in Malaysia, not in UTC", () => {
    // Half past midnight on 1 January in Kuala Lumpur is still 31 December in UTC.
    const night = "2026-12-31T16:30:00.123456+00:00";
    expect(formatDate(night, "en")).toBe("1 Jan 2027");
    expect(formatDateLong(night, "en")).toBe("Fri, 1 Jan 2027");
    expect(formatDateTime(night, "en")).toBe("1 Jan 2027, 00:30");
    expect(formatDate("2026-12-31T15:59:59Z", "en")).toBe("31 Dec 2026");
  });

  it("write the time of day the way people say it", () => {
    expect(["00:05:00", "09:00:00", "12:30:00", "14:05:00", "20:00:00"].map((t) => formatTime(t, "ms"))).toEqual(["12.05 pagi", "9.00 pagi", "12.30 tengah hari", "2.05 petang", "8.00 malam"]);
    expect(formatTime("14:05:00", "en")).toBe("2.05 pm");
  });
});
