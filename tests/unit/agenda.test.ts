import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAgenda, groupOf, localParts, shortDate, type AgendaMilestone } from "@/lib/agenda";

const today = "2026-12-16"; // Wednesday
const deals = [
  { id: "a", address: "Lindelaan 14", title: null, city: "Havenstad", transfer_date: "2027-01-29" },
  { id: "b", address: "Molenpad 3", title: null, city: "Havenstad", transfer_date: "2027-02-12" },
];
const m = (id: string, deal_id: string, type: AgendaMilestone["type"], due: string, over: Partial<AgendaMilestone> = {}): AgendaMilestone =>
  ({ id, deal_id, type, label: null, due_date: due, extended_until: null, status: "open", ...over });

describe("buildAgenda", () => {
  const items = buildAgenda({
    deals,
    viewings: [{ id: "v1", deal_id: "b", scheduled_at: "2026-12-16T15:30:00Z", status: "gepland" }],
    milestones: [
      m("1", "a", "waarborgsom", "2026-12-14"),
      m("2", "a", "voorwaarde_financiering", "2026-12-20", { status: "verlengd", extended_until: "2026-12-28" }),
      m("3", "a", "inspectie", "2027-01-28"),
      m("4", "a", "transport", "2027-01-29"),
      m("5", "a", "bedenktijd", "2026-12-10", { status: "vervuld" }),
    ],
  }, today);

  it("shows viewings in local time, not UTC", () => {
    const v = items.find((i) => i.kind === "bezichtiging")!;
    assert.equal(v.date, "2026-12-16");
    assert.equal(v.time, "16:30");
  });
  it("marks an open milestone past its date as te laat", () => {
    assert.equal(items.find((i) => i.id === "m-1")!.state, "te_laat");
  });
  it("uses the extended date and says it was extended", () => {
    const f = items.find((i) => i.id === "m-2")!;
    assert.equal(f.date, "2026-12-28");
    assert.match(f.note!, /Verlengd/);
  });
  it("does not add the deal transfer date twice when a transport milestone exists", () => {
    assert.equal(items.filter((i) => i.dealId === "a" && i.kind === "transport").length, 1);
    assert.equal(items.filter((i) => i.dealId === "b" && i.kind === "transport").length, 1);
  });
  it("links conditions to Voorwaarden and inspection to Overdracht", () => {
    assert.equal(items.find((i) => i.id === "m-2")!.section, "voorwaarden");
    assert.equal(items.find((i) => i.id === "m-3")!.section, "overdracht");
  });
  it("is sorted by date and time", () => {
    const keys = items.map((i) => i.date + (i.time ?? ""));
    assert.deepEqual(keys, [...keys].sort());
  });
});

describe("groupOf", () => {
  const it0 = { id: "x", dealId: "a", address: "", kind: "afwikkeling" as const, label: "", time: null, section: "overdracht" as const, note: null };
  const g = (date: string, state: "open" | "te_laat" | "klaar" = "open") => groupOf({ ...it0, date, state }, today);
  it("groups by calendar week from Monday", () => {
    assert.equal(g("2026-12-16"), "Vandaag");
    assert.equal(g("2026-12-17"), "Morgen");
    assert.equal(g("2026-12-20"), "Deze week");   // Sunday
    assert.equal(g("2026-12-21"), "Volgende week"); // Monday
    assert.equal(g("2026-12-27"), "Volgende week");
    assert.equal(g("2026-12-28"), "Later");
    assert.equal(g("2026-12-10", "te_laat"), "Te laat");
    assert.equal(g("2026-12-10", "klaar"), "Afgerond");
  });
});

describe("formatting", () => {
  it("formats a short Dutch date", () => assert.equal(shortDate("2026-12-17"), "do 17 dec"));
  it("handles summer time", () => assert.equal(localParts("2026-07-01T08:00:00Z").time, "10:00"));
});
