import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarizeBids, type BidRow } from "@/lib/bids";

const bid = (id: string, amount: number, status: BidRow["status"], created_at: string): BidRow => ({ id, amount, status, created_at, counter_amount: null, bidder_contact_id: null });

describe("summarizeBids", () => {
  const bids = [bid("a", 400000, "afgewezen", "2026-12-01T10:00:00Z"), bid("b", 420000, "uitgebracht", "2026-12-10T10:00:00Z"), bid("c", 450000, "ingetrokken", "2026-12-05T10:00:00Z")];
  const s = summarizeBids(bids, 425000);
  it("sorts newest first", () => assert.deepEqual(s.sorted.map((b) => b.id), ["b", "c", "a"]));
  it("ignores withdrawn bids for the highest bid", () => assert.equal(s.highest, 420000));
  it("counts open bids", () => assert.equal(s.open, 1));
  it("gives the gap to the asking price", () => assert.equal(Math.round(s.gapToAsking! * 1000), -12));
  it("handles no bids", () => { const e = summarizeBids([], 300000); assert.equal(e.highest, null); assert.equal(e.gapToAsking, null); });
});
