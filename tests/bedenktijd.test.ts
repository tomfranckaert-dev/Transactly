// Tests for the statutory cooling-off period (art. 7:2 BW + Algemene termijnenwet).
// Weekday cases follow the NVM table and the Rijksoverheid example; holiday cases use real dates.
import { test } from "node:test";
import assert from "node:assert/strict";
import { atwHolidays, bedenktijd, easterSunday, messageDay, toIso } from "../src/lib/bedenktijd";

// Week of Mon 7 – Sun 13 December 2026 (no holidays).
const cases: [string, string, string][] = [
  ["maandag", "2026-12-07", "2026-12-10"],   // → donderdag
  ["dinsdag", "2026-12-08", "2026-12-11"],   // → vrijdag
  ["woensdag", "2026-12-09", "2026-12-14"],  // ends on Saturday → next Monday
  ["donderdag", "2026-12-10", "2026-12-14"], // Fri 00:00 through Mon 23:59 (Rijksoverheid example)
  ["vrijdag", "2026-12-11", "2026-12-15"],   // Sat, Sun, Mon has only 1 working day → Tuesday
  ["zaterdag", "2026-12-12", "2026-12-15"],  // Sun, Mon, Tue
  ["zondag", "2026-12-13", "2026-12-16"],    // Mon, Tue, Wed
];
for (const [day, handed, end] of cases) {
  test(`handed over on ${day} ends on ${end}`, () => {
    assert.equal(bedenktijd(handed).end, end);
  });
}

test("starts the day after hand-over", () => {
  assert.equal(bedenktijd("2026-12-07").start, "2026-12-08");
});

test("Easter is computed correctly", () => {
  assert.equal(toIso(easterSunday(2026)), "2026-04-05");
  assert.equal(toIso(easterSunday(2027)), "2027-03-28");
});

test("holiday list contains Goede Vrijdag, Koningsdag, Bevrijdingsdag, Hemelvaart and Christmas", () => {
  const h = atwHolidays(2026);
  assert.equal(h.get("2026-04-03"), "Goede Vrijdag");
  assert.equal(h.get("2026-04-27"), "Koningsdag");
  assert.equal(h.get("2026-05-05"), "Bevrijdingsdag");
  assert.equal(h.get("2026-05-14"), "Hemelvaartsdag");
  assert.equal(h.get("2026-12-26"), "Tweede kerstdag");
});

test("Koningsdag on a Sunday moves to Saturday 26 April", () => {
  // 27 April 2025 was a Sunday.
  assert.equal(atwHolidays(2025).get("2025-04-26"), "Koningsdag");
  assert.equal(atwHolidays(2025).has("2025-04-27"), false);
});

test("Christmas: handed over on Wed 23 Dec 2026 runs to Mon 28 Dec", () => {
  // Thu 24 (working), Fri 25 (Kerst), Sat 26 → ends on Sat → Mon 28; working days 24 and 28 = 2.
  const r = bedenktijd("2026-12-23");
  assert.equal(r.end, "2026-12-28");
  assert.ok(r.extendedBy.length > 0);
});

test("Easter: handed over on Thu 2 April 2026 runs to Wed 8 April", () => {
  // Fri 3 Goede Vrijdag, Sat 4, Sun 5 Pasen → ends Sun → Mon 6 is Tweede paasdag → Tue 7 (1 working day) → Wed 8.
  assert.equal(bedenktijd("2026-04-02").end, "2026-04-08");
});

test("a longer agreed period is allowed, a shorter one is not", () => {
  assert.equal(bedenktijd("2026-12-07", 5).end, "2026-12-14"); // Tue–Sat → ends Sat → Mon
  assert.throws(() => bedenktijd("2026-12-07", 2));
});

test("message goes out on the next working day after the end", () => {
  assert.equal(messageDay("2026-12-10"), "2026-12-11"); // Thu → Fri
  assert.equal(messageDay("2026-12-11"), "2026-12-14"); // Fri → Mon
  assert.equal(messageDay("2026-12-24"), "2026-12-28"); // Thu 24 → skip Kerst + weekend → Mon 28
});
