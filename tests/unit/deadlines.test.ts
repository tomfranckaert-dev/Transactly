import { describe, expect, it } from "vitest";
import { bedenktijdEnds, conditionStatusNow, defaultConditionsFor, deadlineItemsForDeal, digestReminders, effectiveDeadline, isUrgent, reminderLevel, waarborgsomDue } from "@/lib/deadlines";
import type { Condition } from "@/types/database";

const cond = (over: Partial<Condition> = {}): Condition => ({ id: "c1", deal_id: "d1", owner_id: "u", type: "financiering", deadline: "2026-12-21", status: "open", extended_until: null, note: null, created_at: "2026-12-01", ...over });
const deal = (over = {}) => ({ id: "d1", stage: "voorwaarden" as const, koopakte_date: null, waarborgsom_deadline: null, waarborgsom_received: false, notary_date: null, transfer_date: null, ...over });

describe("extensions and status", () => {
  it("uses the extension when it is later than the deadline", () => {
    expect(effectiveDeadline(cond({ extended_until: "2026-12-28" }))).toBe("2026-12-28");
    expect(effectiveDeadline(cond({ extended_until: "2026-12-10" }))).toBe("2026-12-21"); // earlier extension is ignored
    expect(effectiveDeadline(cond({ deadline: null, extended_until: "2026-12-28" }))).toBe("2026-12-28");
  });
  it("shows an open condition past its deadline as verlopen, but keeps other statuses", () => {
    expect(conditionStatusNow(cond(), "2026-12-22")).toBe("verlopen");
    expect(conditionStatusNow(cond(), "2026-12-21")).toBe("open"); // the deadline day itself is still open
    expect(conditionStatusNow(cond({ extended_until: "2026-12-28" }), "2026-12-22")).toBe("open");
    expect(conditionStatusNow(cond({ status: "vervuld" }), "2027-01-30")).toBe("vervuld");
    expect(conditionStatusNow(cond({ status: "ingeroepen" }), "2027-01-30")).toBe("ingeroepen");
  });
});

describe("reminder levels (working days)", () => {
  it("maps working days left to 5/2/1/overdue", () => {
    expect(reminderLevel(-1)).toBe("overdue");
    expect(reminderLevel(0)).toBe("1d");
    expect(reminderLevel(1)).toBe("1d");
    expect(reminderLevel(2)).toBe("2d");
    expect(reminderLevel(3)).toBe("5d");
    expect(reminderLevel(5)).toBe("5d");
    expect(reminderLevel(6)).toBe("later");
  });
});

describe("bedenktijd and waarborgsom", () => {
  it("ends 3 working days after signing, skipping the weekend", () => {
    expect(bedenktijdEnds("2026-12-16")).toBe("2026-12-21"); // Wed -> Thu, Fri, Mon
    expect(bedenktijdEnds("2026-12-18")).toBe("2026-12-23"); // Fri -> Mon, Tue, Wed
  });
  it("skips public holidays", () => {
    expect(bedenktijdEnds("2026-12-23")).toBe("2026-12-29"); // Wed -> Thu 24, Mon 28, Tue 29 (25/26 are holidays)
  });
  it("derives the waarborgsom date unless the deal has its own", () => {
    expect(waarborgsomDue({ koopakte_date: "2026-12-14", waarborgsom_deadline: null })).toEqual({ date: "2026-12-29", derived: true });
    expect(waarborgsomDue({ koopakte_date: "2026-12-14", waarborgsom_deadline: "2026-12-30" })).toEqual({ date: "2026-12-30", derived: false });
    expect(waarborgsomDue({ koopakte_date: null, waarborgsom_deadline: null })).toBeNull();
  });
});

describe("deadlineItemsForDeal", () => {
  const today = "2026-12-16";
  it("lists open conditions with the extended date and sorts by date", () => {
    const items = deadlineItemsForDeal(deal({ transfer_date: "2027-02-01" }), [cond({ extended_until: "2026-12-24" }), cond({ id: "c2", type: "nhg", deadline: "2026-12-18" })], today);
    expect(items.map((i) => i.kind)).toEqual(["voorwaarde", "voorwaarde", "overdracht"]);
    expect(items[0]!.date).toBe("2026-12-18");
    expect(items[1]!.date).toBe("2026-12-24");
  });
  it("ignores fulfilled, invoked and lapsed conditions and closed deals", () => {
    const done = [cond({ status: "vervuld" }), cond({ id: "c2", status: "ingeroepen" }), cond({ id: "c3", status: "verlopen" })];
    expect(deadlineItemsForDeal(deal(), done, today)).toEqual([]);
    expect(deadlineItemsForDeal(deal({ stage: "gesloten", transfer_date: "2026-12-20" }), [cond()], today)).toEqual([]);
  });
  it("adds bedenktijd, waarborgsom, notary and transfer, and skips what is done or past", () => {
    const d = deal({ koopakte_date: "2026-12-14", notary_date: "2026-12-30", transfer_date: "2027-01-15" });
    const kinds = deadlineItemsForDeal(d, [], today).map((i) => i.kind);
    expect(kinds).toEqual(["bedenktijd", "waarborgsom", "notaris", "overdracht"]);
    const received = deadlineItemsForDeal({ ...d, waarborgsom_received: true }, [], today).map((i) => i.kind);
    expect(received).not.toContain("waarborgsom");
    const later = deadlineItemsForDeal(d, [], "2026-12-29").map((i) => i.kind); // bedenktijd (Dec 17) is over
    expect(later).not.toContain("bedenktijd");
  });
  it("computes working days, level and urgency", () => {
    const [i] = deadlineItemsForDeal(deal(), [cond({ deadline: "2026-12-18" })], today)!;
    expect(i!.workingDaysLeft).toBe(2);
    expect(i!.level).toBe("2d");
    expect(isUrgent(i!)).toBe(true);
    const [far] = deadlineItemsForDeal(deal(), [cond({ deadline: "2027-01-30" })], today)!;
    expect(far!.level).toBe("later");
    expect(isUrgent(far!)).toBe(false);
    const [late] = deadlineItemsForDeal(deal(), [cond({ deadline: "2026-12-15" })], today)!;
    expect(late!.level).toBe("overdue");
    expect(isUrgent(late!)).toBe(true);
  });
  it("digest reminders: exactly 5, 2, 1 working days, today and late", () => {
    const items = [1, 2, 3, 5, 6, 9].map((n) => deadlineItemsForDeal(deal({ id: `x${n}` }), [cond({ deal_id: `x${n}`, deadline: ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-23", "2026-12-24", "2026-12-30"][[1, 2, 3, 5, 6, 9].indexOf(n)]! })], today)[0]!);
    expect(items.map((i) => i.workingDaysLeft)).toEqual([1, 2, 3, 5, 6, 9]);
    expect(digestReminders(items).map((i) => i.workingDaysLeft)).toEqual([1, 2, 5]);
  });
});

describe("default conditions", () => {
  it("creates financing, building inspection and NHG with deadlines counted from signing", () => {
    const d = defaultConditionsFor("2026-12-14");
    expect(d.map((x) => x.type)).toEqual(["financiering", "bouwkundige_keuring", "nhg"]);
    expect(d[1]!.deadline).toBe("2026-12-29"); // 10 working days, Christmas skipped
  });
});
