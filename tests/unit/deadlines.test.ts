import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bedenktijdEnds, conditionStatusNow, defaultConditionsFor, deadlineItemsForDeal, digestReminders, effectiveDeadline, isUrgent, reminderLevel, waarborgsomDue } from "@/lib/deadlines";
import type { Condition } from "@/types/database";

const cond = (over: Partial<Condition> = {}): Condition => ({ id: "c1", deal_id: "d1", owner_id: "u", type: "financiering", deadline: "2026-12-21", status: "open", extended_until: null, note: null, created_at: "2026-12-01", ...over });
const deal = (over = {}) => ({ id: "d1", stage: "voorwaarden" as const, koopakte_date: null, waarborgsom_deadline: null, waarborgsom_received: false, notary_date: null, transfer_date: null, ...over });

describe("extensions and status", () => {
  it("uses the extension when it is later than the deadline", () => {
    assert.equal(effectiveDeadline(cond({ extended_until: "2026-12-28" })), "2026-12-28");
    assert.equal(effectiveDeadline(cond({ extended_until: "2026-12-10" })), "2026-12-21"); // earlier extension is ignored
    assert.equal(effectiveDeadline(cond({ deadline: null, extended_until: "2026-12-28" })), "2026-12-28");
  });
  it("shows an open condition past its deadline as verlopen, but keeps other statuses", () => {
    assert.equal(conditionStatusNow(cond(), "2026-12-22"), "verlopen");
    assert.equal(conditionStatusNow(cond(), "2026-12-21"), "open"); // the deadline day itself is still open
    assert.equal(conditionStatusNow(cond({ extended_until: "2026-12-28" }), "2026-12-22"), "open");
    assert.equal(conditionStatusNow(cond({ status: "vervuld" }), "2027-01-30"), "vervuld");
    assert.equal(conditionStatusNow(cond({ status: "ingeroepen" }), "2027-01-30"), "ingeroepen");
  });
});

describe("reminder levels (working days)", () => {
  it("maps working days left to 5/2/1/overdue", () => {
    assert.equal(reminderLevel(-1), "overdue");
    assert.equal(reminderLevel(0), "1d");
    assert.equal(reminderLevel(1), "1d");
    assert.equal(reminderLevel(2), "2d");
    assert.equal(reminderLevel(3), "5d");
    assert.equal(reminderLevel(5), "5d");
    assert.equal(reminderLevel(6), "later");
  });
});

describe("bedenktijd and waarborgsom", () => {
  it("follows the statutory bedenktijd (art. 7:2 BW + Atw), not a working-day count", () => {
    assert.equal(bedenktijdEnds("2026-12-16"), "2026-12-21"); // Thu 17 – Sat 19, Atw: runs on to Mon 21
    assert.equal(bedenktijdEnds("2026-12-18"), "2026-12-22"); // Sat 19 – Mon 21 has 1 working day, Atw: Tue 22
  });
  it("runs past public holidays", () => {
    assert.equal(bedenktijdEnds("2026-12-23"), "2026-12-28"); // Thu 24 – Sat 26 (25/26 holidays), Atw: Mon 28
  });
  it("derives the waarborgsom date unless the deal has its own", () => {
    assert.deepEqual(waarborgsomDue({ koopakte_date: "2026-12-14", waarborgsom_deadline: null }), { date: "2026-12-29", derived: true });
    assert.deepEqual(waarborgsomDue({ koopakte_date: "2026-12-14", waarborgsom_deadline: "2026-12-30" }), { date: "2026-12-30", derived: false });
    assert.equal(waarborgsomDue({ koopakte_date: null, waarborgsom_deadline: null }), null);
  });
});

describe("deadlineItemsForDeal", () => {
  const today = "2026-12-16";
  it("lists open conditions with the extended date and sorts by date", () => {
    const items = deadlineItemsForDeal(deal({ transfer_date: "2027-02-01" }), [cond({ extended_until: "2026-12-24" }), cond({ id: "c2", type: "nhg", deadline: "2026-12-18" })], today);
    assert.deepEqual(items.map((i) => i.kind), ["voorwaarde", "voorwaarde", "overdracht"]);
    assert.equal(items[0]!.date, "2026-12-18");
    assert.equal(items[1]!.date, "2026-12-24");
  });
  it("ignores fulfilled, invoked and lapsed conditions and closed deals", () => {
    const done = [cond({ status: "vervuld" }), cond({ id: "c2", status: "ingeroepen" }), cond({ id: "c3", status: "verlopen" })];
    assert.deepEqual(deadlineItemsForDeal(deal(), done, today), []);
    assert.deepEqual(deadlineItemsForDeal(deal({ stage: "gesloten", transfer_date: "2026-12-20" }), [cond()], today), []);
  });
  it("adds bedenktijd, waarborgsom, notary and transfer, and skips what is done or past", () => {
    const d = deal({ koopakte_date: "2026-12-14", notary_date: "2026-12-30", transfer_date: "2027-01-15" });
    const kinds = deadlineItemsForDeal(d, [], today).map((i) => i.kind);
    assert.deepEqual(kinds, ["bedenktijd", "waarborgsom", "notaris", "overdracht"]);
    const received = deadlineItemsForDeal({ ...d, waarborgsom_received: true }, [], today).map((i) => i.kind);
    assert.ok(!(received).includes("waarborgsom"));
    const later = deadlineItemsForDeal(d, [], "2026-12-29").map((i) => i.kind); // bedenktijd (Dec 17) is over
    assert.ok(!(later).includes("bedenktijd"));
  });
  it("computes working days, level and urgency", () => {
    const [i] = deadlineItemsForDeal(deal(), [cond({ deadline: "2026-12-18" })], today)!;
    assert.equal(i!.workingDaysLeft, 2);
    assert.equal(i!.level, "2d");
    assert.equal(isUrgent(i!), true);
    const [far] = deadlineItemsForDeal(deal(), [cond({ deadline: "2027-01-30" })], today)!;
    assert.equal(far!.level, "later");
    assert.equal(isUrgent(far!), false);
    const [late] = deadlineItemsForDeal(deal(), [cond({ deadline: "2026-12-15" })], today)!;
    assert.equal(late!.level, "overdue");
    assert.equal(isUrgent(late!), true);
  });
  it("digest reminders: exactly 5, 2, 1 working days, today and late", () => {
    const items = [1, 2, 3, 5, 6, 9].map((n) => deadlineItemsForDeal(deal({ id: `x${n}` }), [cond({ deal_id: `x${n}`, deadline: ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-23", "2026-12-24", "2026-12-30"][[1, 2, 3, 5, 6, 9].indexOf(n)]! })], today)[0]!);
    assert.deepEqual(items.map((i) => i.workingDaysLeft), [1, 2, 3, 5, 6, 9]);
    assert.deepEqual(digestReminders(items).map((i) => i.workingDaysLeft), [1, 2, 5]);
  });
});

describe("default conditions", () => {
  it("creates financing, building inspection and NHG with deadlines counted from signing", () => {
    const d = defaultConditionsFor("2026-12-14");
    assert.deepEqual(d.map((x) => x.type), ["financiering", "bouwkundige_keuring", "nhg"]);
    assert.equal(d[1]!.deadline, "2026-12-29"); // 10 working days, Christmas skipped
  });
});
