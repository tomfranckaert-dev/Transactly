import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addDays, addWorkingDays, daysBetween, easterSunday, holidays, isWorkingDay, workingDaysBetween } from "@/lib/dates";

describe("holidays", () => {
  it("computes Easter correctly", () => {
    assert.equal(easterSunday(2025), "2025-04-20");
    assert.equal(easterSunday(2026), "2026-04-05");
    assert.equal(easterSunday(2027), "2027-03-28");
  });
  it("lists the Dutch holidays for 2026", () => {
    const h = holidays(2026);
    for (const d of ["2026-01-01", "2026-04-03", "2026-04-05", "2026-04-06", "2026-04-27", "2026-05-14", "2026-05-24", "2026-05-25", "2026-12-25", "2026-12-26"]) assert.equal(h.has(d), true, d);
  });
  it("moves King's Day to 26 April when 27 April is a Sunday (2025)", () => {
    assert.equal(holidays(2025).has("2025-04-26"), true);
    assert.equal(holidays(2025).has("2025-04-27"), false);
  });
});

describe("working days", () => {
  it("treats weekends and holidays as non-working", () => {
    assert.equal(isWorkingDay("2026-12-14"), true); // Monday
    assert.equal(isWorkingDay("2026-12-19"), false); // Saturday
    assert.equal(isWorkingDay("2026-12-25"), false); // Christmas
  });
  it("adds working days over a weekend", () => {
    assert.equal(addWorkingDays("2026-12-17", 1), "2026-12-18"); // Thu -> Fri
    assert.equal(addWorkingDays("2026-12-17", 2), "2026-12-21"); // Thu -> Mon
    assert.equal(addWorkingDays("2026-12-17", 0), "2026-12-17");
  });
  it("skips Christmas when adding working days", () => {
    assert.equal(addWorkingDays("2026-12-24", 1), "2026-12-28"); // Thu 24 -> Mon 28 (25 holiday, 26 holiday + Sat, 27 Sun)
  });
  it("adds negative working days", () => {
    assert.equal(addWorkingDays("2026-12-21", -1), "2026-12-18");
  });
  it("counts working days between dates (from exclusive, to inclusive)", () => {
    assert.equal(workingDaysBetween("2026-12-14", "2026-12-14"), 0);
    assert.equal(workingDaysBetween("2026-12-14", "2026-12-15"), 1);
    assert.equal(workingDaysBetween("2026-12-17", "2026-12-21"), 2); // Fri + Mon
    assert.equal(workingDaysBetween("2026-12-18", "2026-12-20"), 0); // Saturday/Sunday only... Sunday target, nothing in between
    assert.equal(workingDaysBetween("2026-12-15", "2026-12-14"), -1);
  });
  it("is consistent with addWorkingDays", () => {
    for (const start of ["2026-12-14", "2026-12-18", "2026-12-23", "2027-04-02"]) {
      for (const n of [1, 3, 5, 10]) assert.equal(workingDaysBetween(start, addWorkingDays(start, n)), n);
    }
  });
  it("calendar helpers", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(daysBetween("2026-12-14", "2026-12-21"), 7);
  });
});
