/** F4 (seed generator) and F5 (seed invariants). */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateHavenstad, isViewingSlot, localToUtcISO, distribute, weekday, type SeedData } from "@/lib/seed/havenstad";
import { checkInvariants } from "@/lib/seed/invariants";
import { computeMetrics } from "@/lib/metrics";

const TODAY = "2026-12-16";
const base = () => generateHavenstad({ today: TODAY });
const clone = (d: SeedData): SeedData => JSON.parse(JSON.stringify(d));

describe("seed generator (F4)", () => {
  const data = base();
  it("is deterministic for a seed and a day", () => assert.deepEqual(generateHavenstad({ today: TODAY }), data));
  it("a different seed gives different data", () => assert.notDeepEqual(generateHavenstad({ today: TODAY, seed: 7 }).deals, data.deals));
  it("is one fictional office with 4 agents and 1 assistant", () => {
    assert.equal(data.office.name, "Havenstad Makelaars");
    assert.equal(data.staff.filter((s) => s.role === "makelaar").length, 4);
    assert.equal(data.staff.filter((s) => s.role === "assistent").length, 1);
    assert.ok(data.staff.every((s) => s.email.endsWith(".example")));
    assert.ok(data.contacts.every((c) => c.email.endsWith("@example.invalid")));
  });
  it("mixes sales and rentals, and covers every stage", () => {
    assert.ok(data.deals.some((d) => d.kind === "huur"));
    assert.ok(data.deals.filter((d) => d.kind === "koop").length > 30);
    for (const s of ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"]) assert.ok(data.deals.some((d) => d.stage === s), s);
  });
  it("prices sales at a realistic price per m²", () => {
    for (const d of data.deals.filter((x) => x.kind === "koop")) {
      const ppm2 = d.asking_price / d.surface;
      assert.ok(ppm2 > 3500 && ppm2 < 6000, `${d.key}: ${ppm2}`);
    }
    for (const d of data.deals.filter((x) => x.kind === "huur")) assert.ok(d.asking_price > 700 && d.asking_price < 3500, `${d.key}: ${d.asking_price}`);
  });
  it("plans viewings on weekdays from 16:00 and on Saturdays during the day", () => {
    for (const v of data.viewings) {
      const wd = weekday(v.date);
      assert.notEqual(wd, 0, v.key);
      if (wd === 6) assert.ok(v.time >= "10:00" && v.time <= "15:00", v.key);
      else assert.ok(v.time >= "16:00", v.key);
    }
    assert.ok(data.viewings.some((v) => weekday(v.date) === 6));
  });
  it("writes feedback in agent shorthand on every past viewing", () => {
    for (const v of data.viewings.filter((x) => x.date < TODAY)) assert.ok(v.feedback && v.feedback.length > 10 && !/[\uD83C-\uDBFF]/.test(v.feedback), v.key);
  });
  it("feeds the KPIs: something sold this quarter and an average time to sale", () => {
    const m = computeMetrics(data.deals.map((d) => ({ ...d, value: null, transaction_type: d.kind, created_at: d.created_at + "T09:00:00Z" })), [], TODAY);
    assert.ok(m.activeDeals > 20);
    assert.ok(m.avgDaysToSale != null && m.avgDaysToSale > 20 && m.avgDaysToSale < 120, String(m.avgDaysToSale));
  });
});

describe("demo always has work for today", () => {
  for (const today of ["2026-12-16", "2026-12-19", "2027-01-01", "2026-04-04", "2026-07-15"]) {
    it(`an open condition due within 7 days on ${today}`, () => {
      const d = generateHavenstad({ today });
      const week = new Date(Date.parse(today) + 7 * 864e5).toISOString().slice(0, 10);
      assert.ok(d.milestones.some((m) => m.type.startsWith("voorwaarde_") && m.status === "open" && m.due_date! >= today && m.due_date! <= week));
    });
  }
});

describe("helpers", () => {
  it("isViewingSlot rejects Sundays, holidays, weekday mornings and Saturday evenings", () => {
    assert.equal(isViewingSlot("2026-12-17", "16:30"), true); // Thursday
    assert.equal(isViewingSlot("2026-12-17", "11:00"), false);
    assert.equal(isViewingSlot("2026-12-19", "11:00"), true); // Saturday
    assert.equal(isViewingSlot("2026-12-19", "18:00"), false);
    assert.equal(isViewingSlot("2026-12-20", "11:00"), false); // Sunday
    assert.equal(isViewingSlot("2026-12-25", "16:30"), false); // Christmas
  });
  it("localToUtcISO handles winter and summer time", () => {
    assert.equal(localToUtcISO("2026-12-16", "16:30"), "2026-12-16T15:30:00.000Z");
    assert.equal(localToUtcISO("2026-07-04", "11:00"), "2026-07-04T09:00:00.000Z");
    assert.equal(localToUtcISO("2026-03-29", "10:00"), "2026-03-29T08:00:00.000Z"); // first day of summer time
  });
  it("distribute keeps the total", () => {
    assert.deepEqual(distribute(10, [1, 1, 1]), [4, 3, 3]);
    assert.equal(distribute(997, [5, 3, 2, 0.5]).reduce((a, b) => a + b, 0), 997);
  });
});

describe("seed invariants (F5)", () => {
  for (const today of ["2026-12-16", "2026-12-19", "2027-01-01", "2026-04-04", "2026-07-15"]) {
    for (const seed of [20261215, 1, 42]) {
      it(`hold for seed ${seed} on ${today}`, () => assert.deepEqual(checkInvariants(generateHavenstad({ today, seed })), []));
    }
  }

  // Each rule must actually catch a broken dataset.
  const broken = (mutate: (d: SeedData) => void, expect: RegExp) => {
    const d = clone(base());
    mutate(d);
    const errors = checkInvariants(d);
    assert.ok(errors.some((e) => expect.test(e)), `expected ${expect} in:\n${errors.join("\n")}`);
  };
  const soldKoop = (d: SeedData) => d.deals.find((x) => x.kind === "koop" && x.stage === "gesloten")!;

  it("catches a sold deal with fewer than 3 viewings", () => broken((d) => {
    const k = soldKoop(d).key;
    const mine = d.viewings.filter((v) => v.deal === k);
    d.viewings = d.viewings.filter((v) => v.deal !== k || v === mine[mine.length - 1] || v === mine[mine.length - 2]);
  }, /expected at least 3|bid .* had not viewed/));
  it("catches a past viewing without feedback", () => broken((d) => { d.viewings.find((v) => v.date < TODAY)!.feedback = null; }, /past viewing without feedback/));
  it("catches feedback on a future viewing", () => broken((d) => { d.viewings.find((v) => v.date >= TODAY)!.feedback = "Leuk"; }, /future viewing has feedback/));
  it("catches two accepted bids", () => broken((d) => {
    const k = soldKoop(d).key;
    d.bids.filter((b) => b.deal === k).forEach((b) => (b.status = "geaccepteerd"));
    if (d.bids.filter((b) => b.deal === k).length < 2) d.bids.push({ ...d.bids.find((b) => b.deal === k)!, key: "extra" });
  }, /accepted bids, expected 1/));
  it("catches an agreed price that differs from the accepted bid", () => broken((d) => { soldKoop(d).agreed_price! += 1000; }, /agreed price differs/));
  it("catches incomplete Wwft on a sold deal", () => broken((d) => { const k = soldKoop(d).key; d.wwft = d.wwft.filter((w) => !(w.deal === k && w.party === "koper")); }, /Wwft/));
  it("catches a sold deal without a signed deed", () => broken((d) => { const k = soldKoop(d).key; d.milestones.find((m) => m.deal === k && m.type === "transport")!.status = "open"; }, /signed deed/));
  it("catches a bid before the first viewing", () => broken((d) => { d.bids[0]!.date = "2020-01-01"; }, /before the first viewing/));
  it("catches a transfer before the conditions end", () => broken((d) => {
    const deal = d.deals.find((x) => x.stage === "voorwaarden")!;
    deal.transfer_date = deal.koopakte_date;
  }, /transfer not after the conditions end/));
  it("catches Wwft gaps from voorwaarden on", () => broken((d) => { const k = d.deals.find((x) => x.stage === "financiering")!.key; d.wwft = d.wwft.filter((w) => w.deal !== k); }, /Wwft incomplete/));
  it("catches a Funda funnel that does not narrow", () => broken((d) => { d.funnels[0]!.saved = d.funnels[0]!.viewed; }, /saved\/viewed/));
  it("catches more viewings than requests", () => broken((d) => { const f = d.funnels.find((x) => d.viewings.some((v) => v.deal === x.deal))!; f.requests = 0; }, /more viewings than requests/));
  it("catches a sale without a bid", () => broken((d) => { const k = soldKoop(d).key; d.bids = d.bids.filter((b) => b.deal !== k); }, /without a bid|accepted bids/));
  it("catches a finished condition without evidence", () => broken((d) => { d.milestones.find((m) => m.status === "vervuld")!.evidence_kind = null; }, /without evidence/));
  it("catches a viewing on a Sunday", () => broken((d) => { d.viewings[0]!.date = "2026-12-13"; }, /not a viewing slot/));
});

describe("rows (one mapping for seed script and mock)", async () => {
  const { toRows, stableUuid } = await import("@/lib/seed/rows");
  const t = toRows(base(), { ownerId: "owner", email: "demo@example.invalid", idFor: stableUuid });
  it("gives every row a unique id", () => {
    for (const [name, rows] of Object.entries(t)) {
      const ids = rows.map((r) => r.id);
      assert.ok(ids.every((x) => typeof x === "string"), name);
      assert.equal(new Set(ids).size, ids.length, name);
    }
  });
  it("keeps every foreign key pointing at an existing row", () => {
    const deals = new Set(t.deals.map((d) => d.id)), contacts = new Set(t.contacts.map((c) => c.id));
    for (const name of ["viewings", "bids", "milestones", "wwft_entries", "funda_stats", "documents"] as const) for (const r of t[name]) assert.ok(deals.has(r.deal_id), `${name} ${r.id}`);
    for (const d of t.deals) { assert.ok(contacts.has(d.seller_id)); assert.ok(d.buyer_id == null || contacts.has(d.buyer_id)); }
    for (const b of t.bids) assert.ok(contacts.has(b.bidder_contact_id));
  });
  it("never stores a done milestone without evidence (database check constraint)", () => {
    for (const m of t.milestones) if (m.status === "vervuld" || m.status === "ingeroepen") assert.ok(m.evidence_kind, String(m.id));
  });
});

describe("dashboard cases in the demo (phase 3)", () => {
  const d = base();
  it("has a listing on the market for more than 90 days without a bid", () => {
    assert.ok(d.deals.some((x) => x.live_date && x.live_date < "2026-09-17" && !["gesloten"].includes(x.stage) && !d.bids.some((b) => b.deal === x.key)));
  });
  it("has a listing where at least 5 viewers name the price as a minus", () => {
    assert.ok(d.deals.some((x) => d.viewings.filter((v) => v.deal === x.key && /prijs|te duur/i.test(v.feedback ?? "")).length >= 5));
  });
  it("has listings whose seller has not been updated for more than 10 days", () => {
    const last = (k: string) => d.messages.filter((m) => m.deal === k).map((m) => m.date).sort().pop();
    assert.ok(d.deals.some((x) => { const l = last(x.key); return l != null && l < "2026-12-06"; }));
  });
  it("assigns every deal to one of the four makelaars", () => {
    const keys = new Set(d.staff.filter((s) => s.role === "makelaar").map((s) => s.key));
    assert.ok(d.deals.every((x) => keys.has(x.agent)));
  });
});

describe("seed: afwikkeling invariants on 60 different dates", () => {
  it("holds for every date", () => {
    const start = Date.UTC(2026, 11, 16);
    for (let i = 0; i < 60; i++) {
      const today = new Date(start + i * 86_400_000 * 3).toISOString().slice(0, 10);
      assert.deepEqual(checkInvariants(generateHavenstad({ today })), [], today);
    }
  });
});
