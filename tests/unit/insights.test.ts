import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildInsights, groupInsights, type InsightInput } from "@/lib/insights";

const today = "2026-12-16"; // wednesday
const deal = (id: string, over: Partial<InsightInput["deals"][number]> = {}) => ({ id, stage: "bezichtiging", address: `Kadeweg ${id}`, title: null, city: "Havenstad", created_at: "2026-11-01T09:00:00Z", transaction_type: "koop", seller_id: `s-${id}`, ...over });
const view = (deal_id: string, date: string, feedback: string | null, i = 0) => ({ id: `${deal_id}-${date}-${i}`, deal_id, date, time: "17:00", feedback });
const base = (over: Partial<InsightInput>): InsightInput => ({ today, deals: [], viewings: [], bids: [], messages: [], conditions: [], ...over });
const msg = (deal_id: string, date: string) => ({ deal_id, contact_id: `s-${deal_id}`, created_at: `${date}T10:00:00Z` });

describe("buildInsights (L2)", () => {
  it("flags a sale on the market for more than 90 days without a bid, linking to viewings and the report", () => {
    const i = buildInsights(base({ deals: [deal("a", { created_at: "2026-09-01T09:00:00Z" })], messages: [msg("a", "2026-12-14")] }));
    assert.equal(i.length, 1);
    assert.equal(i[0]!.rule, "geen_bod");
    assert.match(i[0]!.text, /^Staat 106 dagen in de verkoop zonder één bod/);
    assert.deepEqual(i[0]!.evidence.map((e) => e.href), ["/dashboard/a?section=bezichtigingen", "/dashboard/a/weekrapport"]);
  });
  it("does not flag it once there is a bid, or for rentals", () => {
    assert.equal(buildInsights(base({ deals: [deal("a", { created_at: "2026-09-01T09:00:00Z" })], bids: [{ deal_id: "a" }], messages: [msg("a", "2026-12-14")] })).length, 0);
    assert.equal(buildInsights(base({ deals: [deal("a", { created_at: "2026-09-01T09:00:00Z", transaction_type: "huur" })], messages: [msg("a", "2026-12-14")] })).length, 0);
  });
  it("flags the price when at least 5 viewers name it as a minus", () => {
    const fb = ["Te duur.", "Prijs te hoog.", "Niet voor deze prijs.", "Vraagprijs aan de hoge kant.", "Zou ruim onder de vraagprijs bieden.", "Mooie tuin."];
    const i = buildInsights(base({ deals: [deal("a")], viewings: fb.map((f, k) => view("a", `2026-12-0${k + 1}`, f)), messages: [msg("a", "2026-12-14")] }));
    assert.equal(i[0]!.rule, "prijs");
    assert.equal(i[0]!.text, "5 van 6 bezoekers noemen de prijs als minpunt.");
    const four = buildInsights(base({ deals: [deal("a")], viewings: fb.slice(1).map((f, k) => view("a", `2026-12-0${k + 1}`, f)), messages: [msg("a", "2026-12-14")] }));
    assert.equal(four.filter((x) => x.rule === "prijs").length, 0);
  });
  it("flags past viewings without feedback, but not future ones", () => {
    const i = buildInsights(base({ deals: [deal("a")], viewings: [view("a", "2026-12-14", null), view("a", "2026-12-10", " "), view("a", "2026-12-18", null)], messages: [msg("a", "2026-12-14")] }));
    assert.equal(i[0]!.text, "2 bezichtigingen zonder feedback, de laatste op ma 14 dec.");
  });
  it("flags a seller of a listed house who has not heard from us for more than 10 days", () => {
    const i = buildInsights(base({ deals: [deal("a")], messages: [msg("a", "2026-12-04")], contactName: { "s-a": "Vera Smeets" } }));
    assert.equal(i[0]!.text, "Vera Smeets heeft sinds vr 4 dec niets van ons gehoord (12 dagen).");
    assert.equal(i[0]!.evidence[0]!.label, "Vera Smeets");
    assert.equal(buildInsights(base({ deals: [deal("a")], messages: [msg("a", "2026-12-06")] })).length, 0); // exactly 10 days
  });
  it("flags an open condition within 2 working days, counting the weekend out", () => {
    const c = (id: string, deadline: string, status = "open") => ({ id, deal_id: "a", label: "Voorbehoud financiering", deadline, extended_until: null, status });
    const d = deal("a", { stage: "voorwaarden" });
    const i = buildInsights(base({ deals: [d], conditions: [c("1", "2026-12-16"), c("2", "2026-12-18"), c("3", "2026-12-21"), c("4", "2026-12-17", "vervuld"), c("5", "2026-12-15")] }));
    assert.deepEqual(i.map((x) => x.text), ["Voorbehoud financiering verloopt vandaag.", "Voorbehoud financiering verloopt vr 18 dec, over 2 werkdagen."]);
  });
  it("groups per rule in a fixed order", () => {
    const g = groupInsights(buildInsights(base({ deals: [deal("a", { created_at: "2026-09-01T09:00:00Z" })], viewings: [view("a", "2026-12-14", null)], messages: [msg("a", "2026-12-01")] })));
    assert.deepEqual(g.map((x) => x.rule), ["geen_bod", "verkoper", "feedback"]);
  });
});

it("a deadline on monday seen on friday is 1 working day away, not 'morgen'", () => {
  const i = buildInsights({ today: "2026-12-18", deals: [deal("a", { stage: "voorwaarden" })], viewings: [], bids: [], messages: [], conditions: [{ id: "1", deal_id: "a", label: "Voorbehoud financiering", deadline: "2026-12-21", extended_until: null, status: "open" }] });
  assert.equal(i[0]!.text, "Voorbehoud financiering verloopt ma 21 dec, over 1 werkdag.");
});
