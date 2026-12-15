import { describe, expect, it } from "vitest";
import { addDays, addWorkingDays, daysBetween, easterSunday, holidays, isWorkingDay, workingDaysBetween } from "@/lib/dates";

describe("holidays", () => {
  it("computes Easter correctly", () => {
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
  });
  it("lists the Dutch holidays for 2026", () => {
    const h = holidays(2026);
    for (const d of ["2026-01-01", "2026-04-03", "2026-04-05", "2026-04-06", "2026-04-27", "2026-05-14", "2026-05-24", "2026-05-25", "2026-12-25", "2026-12-26"]) expect(h.has(d), d).toBe(true);
  });
  it("moves King's Day to 26 April when 27 April is a Sunday (2025)", () => {
    expect(holidays(2025).has("2025-04-26")).toBe(true);
    expect(holidays(2025).has("2025-04-27")).toBe(false);
  });
});

describe("working days", () => {
  it("treats weekends and holidays as non-working", () => {
    expect(isWorkingDay("2026-12-14")).toBe(true); // Monday
    expect(isWorkingDay("2026-12-19")).toBe(false); // Saturday
    expect(isWorkingDay("2026-12-25")).toBe(false); // Christmas
  });
  it("adds working days over a weekend", () => {
    expect(addWorkingDays("2026-12-17", 1)).toBe("2026-12-18"); // Thu -> Fri
    expect(addWorkingDays("2026-12-17", 2)).toBe("2026-12-21"); // Thu -> Mon
    expect(addWorkingDays("2026-12-17", 0)).toBe("2026-12-17");
  });
  it("skips Christmas when adding working days", () => {
    expect(addWorkingDays("2026-12-24", 1)).toBe("2026-12-28"); // Thu 24 -> Mon 28 (25 holiday, 26 holiday + Sat, 27 Sun)
  });
  it("adds negative working days", () => {
    expect(addWorkingDays("2026-12-21", -1)).toBe("2026-12-18");
  });
  it("counts working days between dates (from exclusive, to inclusive)", () => {
    expect(workingDaysBetween("2026-12-14", "2026-12-14")).toBe(0);
    expect(workingDaysBetween("2026-12-14", "2026-12-15")).toBe(1);
    expect(workingDaysBetween("2026-12-17", "2026-12-21")).toBe(2); // Fri + Mon
    expect(workingDaysBetween("2026-12-18", "2026-12-20")).toBe(0); // Saturday/Sunday only... Sunday target, nothing in between
    expect(workingDaysBetween("2026-12-15", "2026-12-14")).toBe(-1);
  });
  it("is consistent with addWorkingDays", () => {
    for (const start of ["2026-12-14", "2026-12-18", "2026-12-23", "2027-04-02"]) {
      for (const n of [1, 3, 5, 10]) expect(workingDaysBetween(start, addWorkingDays(start, n))).toBe(n);
    }
  });
  it("calendar helpers", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-12-14", "2026-12-21")).toBe(7);
  });
});
