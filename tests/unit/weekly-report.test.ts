import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildWeeklyReport, weekStart, type ReportViewing } from "@/lib/weekly-report";
import type { BidRow } from "@/lib/bids";

const today = "2026-12-16"; // wednesday
const v = (date: string, rating: number | null, feedback: string | null, status = "afgerond"): ReportViewing => ({ date, status, rating, feedback });

describe("weekStart", () => {
  it("is the Monday of the week", () => { assert.equal(weekStart("2026-12-16"), "2026-12-14"); assert.equal(weekStart("2026-12-14"), "2026-12-14"); assert.equal(weekStart("2026-12-20"), "2026-12-14"); });
});

describe("buildWeeklyReport (L4)", () => {
  const viewings = [
    v("2026-12-15", 2, "Mooie tuin, maar de prijs is te hoog"),
    v("2026-12-10", 4, "Lichte woonkamer en mooie tuin"),
    v("2026-12-09", null, null),
    v("2026-12-03", 2, "Te duur voor wat het is"),
    v("2026-12-02", 1, "Vraagprijs te hoog, keuken verouderd"),
    v("2026-12-18", null, null, "gepland"),
  ];
  const bids: BidRow[] = [{ id: "b", amount: 380000, status: "uitgebracht", created_at: "2026-12-12T10:00:00Z", counter_amount: null, bidder_contact_id: null }];
  const funda = [{ export_date: "2026-12-01", shown: 1000, viewed: 300, saved: 6 }, { export_date: "2026-12-15", shown: 500, viewed: 100, saved: 2 }];
  const r = buildWeeklyReport({ today, askingPrice: 425000, liveDate: "2026-11-20", viewings, bids, funda });

  it("counts only past viewings", () => assert.equal(r.pastViewings, 5));
  it("averages the ratings", () => assert.equal(r.avgRating, 2.3));
  it("groups viewings per week, newest last, from the week the listing went live", () => {
    assert.equal(r.weeks.at(-1)!.start, "2026-12-14");
    assert.equal(r.weeks.at(-1)!.viewings, 1);
    assert.equal(r.weeks.at(-2)!.viewings, 2);
    assert.equal(r.weeks[0]!.start, "2026-11-16");
  });
  it("names price as the top minus", () => { assert.equal(r.min[0]!.theme, "Prijs"); assert.equal(r.priceMinus, 3); });
  it("finds the garden as a plus", () => assert.ok(r.plus.some((p) => p.theme === "Tuin en buitenruimte")));
  it("builds the funnel from Funda to bids", () => assert.deepEqual(r.funnel, { shown: 1500, viewed: 400, saved: 8, viewings: 5, bids: 1 }));
  it("advises on price, the bid gap, saves and missing feedback", () => {
    const keys = r.advice.map((a) => a.key);
    for (const k of ["prijs", "bod", "presentatie", "feedback"]) assert.ok(keys.includes(k), k);
    assert.ok(!keys.includes("op_koers"));
  });
  it("says on course when nothing stands out", () => {
    const ok = buildWeeklyReport({ today, askingPrice: 425000, liveDate: "2026-12-01", viewings: [v("2026-12-10", 4, "Lichte woonkamer")], bids: [], funda: [] });
    assert.deepEqual(ok.advice.map((a) => a.key), ["op_koers"]);
  });
});
