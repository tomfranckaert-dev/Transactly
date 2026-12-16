import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { COURTAGE_RATE, closedDate, computeMetrics, dealPrice } from "@/lib/metrics";
import type { DeadlineItem } from "@/lib/deadlines";

const deal = (over = {}) => ({ stage: "bod" as const, agreed_price: null, asking_price: null, value: null, transfer_date: null, created_at: "2026-03-01T10:00:00Z", ...over });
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
    assert.deepEqual(computeMetrics([], [], today), { activeDeals: 0, pipelineValue: 0, closedThisYear: 0, courtageExpectedThisMonth: 0, dealsTransferringThisMonth: 0, urgentDeadlines: 0 });
  });
});
