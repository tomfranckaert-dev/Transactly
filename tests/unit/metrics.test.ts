import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { COURTAGE_RATE, closedDate, computeMetrics, dealPrice, quarterOf, soldDate } from "@/lib/metrics";
import type { DeadlineItem } from "@/lib/deadlines";

const deal = (over: Record<string, unknown> = {}) => ({ stage: "bod" as const, agreed_price: null, asking_price: null, value: null, transfer_date: null, koopakte_date: null, created_at: "2026-03-01T10:00:00Z", ...over }) as never;
const item = (calendarDaysLeft: number): DeadlineItem => ({ id: String(calendarDaysLeft), dealId: "d", kind: "voorwaarde", label: "x", date: "2026-12-20", derived: false, workingDaysLeft: calendarDaysLeft, calendarDaysLeft, level: "later" });
const today = "2026-12-16";

describe("dealPrice", () => {
  it("prefers agreed, then asking, then legacy value", () => {
    assert.equal(dealPrice({ agreed_price: 300000, asking_price: 320000, value: 1 }), 300000);
    assert.equal(dealPrice({ agreed_price: null, asking_price: 320000, value: 1 }), 320000);
    assert.equal(dealPrice({ agreed_price: null, asking_price: null, value: 5 }), 5);
    assert.equal(dealPrice({ agreed_price: null, asking_price: null, value: null }), 0);
  });
});

describe("computeMetrics", () => {
  const deals = [
    deal({ stage: "lead", asking_price: 250000 }),
    deal({ stage: "bod", asking_price: 400000, agreed_price: 380000, transfer_date: "2026-12-28" }),
    deal({ stage: "overdracht", agreed_price: 500000, transfer_date: "2026-12-05" }),
    deal({ stage: "overdracht", agreed_price: 200000, transfer_date: "2027-01-10" }),
    deal({ stage: "gesloten", agreed_price: 350000, transfer_date: "2026-06-01", created_at: "2025-11-01T00:00:00Z" }),
    deal({ stage: "gesloten", agreed_price: 300000, transfer_date: "2025-12-01", created_at: "2025-09-01T00:00:00Z" }),
    deal({ stage: "gesloten", agreed_price: 310000, created_at: "2026-02-01T00:00:00Z" }),
  ];
  const m = computeMetrics(deals, [item(0), item(7), item(8), item(-2)], today);

  it("counts active deals (everything except gesloten)", () => assert.equal(m.activeDeals, 4));
  it("sums the best known price of active deals only", () => assert.equal(m.pipelineValue, 250000 + 380000 + 500000 + 200000));
  it("counts closed deals by closing date (transfer date, else creation date) in the current year", () => assert.equal(m.closedThisYear, 2));
  it("expects courtage only from active deals with an agreed price transferring this month", () => {
    assert.equal(m.dealsTransferringThisMonth, 2); // 380k on 28 Dec and 500k on 5 Dec; the 200k deal transfers in January
    assert.ok(Math.abs(m.courtageExpectedThisMonth - (380000 + 500000) * COURTAGE_RATE) < 1e-5);
  });
  it("counts deadlines due within 7 calendar days or late as urgent", () => assert.equal(m.urgentDeadlines, 3));
  it("closedDate falls back to the creation date", () => {
    assert.equal(closedDate({ transfer_date: null, created_at: "2026-02-01T00:00:00Z" }), "2026-02-01");
  });
  it("handles an empty portfolio", () => {
    assert.deepEqual(computeMetrics([], [], today), {
      activeDeals: 0, pipelineValue: 0, closedThisYear: 0, newThisMonth: 0, courtageThisYear: 0, soldThisQuarter: 0, avgDaysToSale: null,
      courtageExpectedThisMonth: 0, dealsTransferringThisMonth: 0, urgentDeadlines: 0,
    });
  });
});

describe("sold", () => {
  it("quarterOf labels the calendar quarter", () => {
    assert.equal(quarterOf("2026-01-01"), "2026-Q1");
    assert.equal(quarterOf("2026-06-30"), "2026-Q2");
    assert.equal(quarterOf("2026-12-16"), "2026-Q4");
  });
  it("a deal is sold from the koopakte stage on, on its koopakte date", () => {
    assert.equal(soldDate(deal({ stage: "bod", koopakte_date: "2026-11-01" })), null);
    assert.equal(soldDate(deal({ stage: "voorwaarden", koopakte_date: "2026-11-01" })), "2026-11-01");
    assert.equal(soldDate(deal({ stage: "voorwaarden" })), null); // no date known: not counted
  });
  it("a closed deal without koopakte date counts as sold on its closing date", () => {
    assert.equal(soldDate(deal({ stage: "gesloten", transfer_date: "2026-05-01" })), "2026-05-01");
  });

  const deals = [
    deal({ stage: "koopakte", koopakte_date: "2026-10-01", created_at: "2026-08-02T09:00:00Z" }), // Q4, 60 days
    deal({ stage: "overdracht", koopakte_date: "2026-12-10", created_at: "2026-11-10T09:00:00Z" }), // Q4, 30 days
    deal({ stage: "gesloten", koopakte_date: "2026-09-30", transfer_date: "2026-12-01", agreed_price: 400000, created_at: "2026-07-02T09:00:00Z" }), // Q3, 90 days
    deal({ stage: "gesloten", koopakte_date: "2025-06-01", transfer_date: "2025-08-01", agreed_price: 300000, created_at: "2025-01-01T09:00:00Z" }), // older than a year
    deal({ stage: "bod", created_at: "2026-12-01T09:00:00Z" }),
  ];
  const m = computeMetrics(deals, [], today);
  it("counts deals taken in this month", () => assert.equal(m.newThisMonth, 1));
  it("counts deals sold in the current quarter", () => assert.equal(m.soldThisQuarter, 2));
  it("averages days from intake to koopakte over sales in the last 365 days", () => assert.equal(m.avgDaysToSale, 60));
  it("sums courtage of deals closed this year", () => assert.ok(Math.abs(m.courtageThisYear - 400000 * COURTAGE_RATE) < 1e-6));
});

describe("rentals", () => {
  const m = computeMetrics([
    deal({ stage: "bod", asking_price: 400000 }),
    deal({ stage: "bezichtiging", asking_price: 1450, transaction_type: "huur" }),
    deal({ stage: "gesloten", agreed_price: 1600, transfer_date: "2026-11-01", koopakte_date: "2026-10-01", transaction_type: "huur" }),
    deal({ stage: "overdracht", agreed_price: 1500, transfer_date: "2026-12-20", transaction_type: "huur" }),
  ], [], today);
  it("count as active and closed deals", () => { assert.equal(m.activeDeals, 3); assert.equal(m.closedThisYear, 1); });
  it("stay out of pipeline value, courtage and sales", () => {
    assert.equal(m.pipelineValue, 400000);
    assert.equal(m.courtageThisYear, 0);
    assert.equal(m.courtageExpectedThisMonth, 0);
    assert.equal(m.soldThisQuarter, 0);
  });
});
