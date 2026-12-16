import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPlan, filterPlan, gapsOf, localToUtc, overlapWarning, phaseCounts, weekGrid, weekStart, type PlanInput, type PlanItem, type PlanMilestone } from "@/lib/agenda-plan";

const today = "2026-12-16"; // Wednesday
const deals = [
  { id: "a", address: "Lindelaan 14", title: null, stage: "bezichtiging", agent_id: "m1", transfer_date: null },
  { id: "b", address: "Molenpad 3", title: null, stage: "overdracht", agent_id: "m2", transfer_date: "2027-01-29" },
  { id: "c", address: "Kerkstraat 9", title: null, stage: "lead", agent_id: null, transfer_date: null },
];
const ms = (id: string, deal_id: string, type: PlanMilestone["type"], due: string, over: Partial<PlanMilestone> = {}): PlanMilestone => ({ id, deal_id, type, label: null, due_date: due, extended_until: null, status: "open", ...over });
const base: PlanInput = { deals, viewings: [], milestones: [], appointments: [] };
const appt = (id: string, type: string, start: string, end: string, over: Record<string, unknown> = {}) =>
  ({ id, deal_id: null, contact_id: null, agent_id: "m1", type, starts_at: start, ends_at: end, location: null, status: "gepland", note: null, ...over }) as PlanInput["appointments"][number];

describe("buildPlan: sources", () => {
  it("viewings and appointments get local times, phase and a deal tab", () => {
    const items = buildPlan({
      ...base,
      viewings: [{ id: "v1", deal_id: "a", scheduled_at: "2026-12-17T15:00:00Z", status: "gepland" }],
      appointments: [appt("p1", "fotograaf", "2026-12-17T08:00:00Z", "2026-12-17T09:30:00Z", { deal_id: "a" })],
    }, today);
    const v = items.find((i) => i.id === "v-v1")!;
    assert.deepEqual([v.date, v.time, v.endTime, v.phase], ["2026-12-17", "16:00", "16:30", "verkoop"]);
    assert.equal(v.href, "/dashboard/a?section=bezichtigingen");
    const f = items.find((i) => i.id === "a-p1")!;
    assert.deepEqual([f.time, f.endTime, f.phase, f.agentId], ["09:00", "10:30", "voorbereiding", "m1"]);
  });
  it("cancelled things do not show; buyer-run appointments are info", () => {
    const items = buildPlan({ ...base, appointments: [appt("x", "taxatie", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", { deal_id: "b" }), appt("y", "fotograaf", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", { status: "geannuleerd" })] }, today);
    const mine = items.filter((i) => i.id.startsWith("a-"));
    assert.equal(mine.length, 1);
    assert.equal(mine[0]!.kind, "info");
    assert.match(mine[0]!.label, /\(info\)/);
  });
  it("an appointment without a deal shows and links to Relaties", () => {
    const items = buildPlan({ ...base, contactNames: { k1: "Sanne de Vries" }, appointments: [appt("t", "terugbelafspraak", "2026-12-17T10:00:00Z", "2026-12-17T10:15:00Z", { contact_id: "k1" })] }, today);
    assert.equal(items[0]!.address, "Sanne de Vries");
    assert.equal(items[0]!.href, "/dashboard/relaties");
  });
  it("milestones map to their phase", () => {
    const items = buildPlan({ ...base, milestones: [
      ms("1", "a", "plattegrond_klaar", "2026-12-18"), ms("2", "a", "bieddeadline", "2026-12-20"), ms("3", "b", "bord_ophalen", "2027-01-30"),
      ms("4", "b", "concept_akte", "2027-01-20"), ms("5", "b", "huur_einde", "2027-06-30"),
    ] }, today);
    const phase = Object.fromEntries(items.filter((i) => i.id.startsWith("m-")).map((i) => [i.id, i.phase]));
    assert.deepEqual(phase, { "m-1": "voorbereiding", "m-2": "verkoop", "m-3": "nazorg", "m-4": "afwikkeling", "m-5": "huur" });
    assert.match(items.find((i) => i.id === "m-5")!.note!, /Opzeggen uiterlijk 2027-05-31/);
  });
});

describe("buildPlan: derived dates", () => {
  it("follow-up 2, 7 and 14 days after a waardebepaling without an assignment", () => {
    const a = appt("w", "waardebepaling", "2026-12-14T10:00:00Z", "2026-12-14T11:00:00Z", { deal_id: "c" });
    const dates = buildPlan({ ...base, appointments: [a] }, today).filter((i) => i.label.startsWith("Opvolgen")).map((i) => i.date);
    assert.deepEqual(dates, ["2026-12-16", "2026-12-21", "2026-12-28"]); // 2, 7 and 14 days after Mon 14 Dec
  });
  it("no follow-up once the assignment is signed", () => {
    const a = appt("w", "waardebepaling", "2026-12-14T10:00:00Z", "2026-12-14T11:00:00Z", { deal_id: "c" });
    const items = buildPlan({ ...base, appointments: [a], milestones: [ms("s", "c", "opdracht_getekend", "2026-12-15", { status: "vervuld" })] }, today);
    assert.equal(items.filter((i) => i.label.startsWith("Opvolgen")).length, 0);
  });
  it("price evaluation after 6 weeks online, only without a bid", () => {
    const m = [ms("l", "a", "live_funda", "2026-11-04", { status: "vervuld" })];
    const none = buildPlan({ ...base, milestones: m }, today).find((i) => i.id === "p-a")!;
    assert.equal(none.date, "2026-12-16");
    assert.equal(buildPlan({ ...base, milestones: m, bids: [{ deal_id: "a", status: "uitgebracht" }] }, today).some((i) => i.id === "p-a"), false);
  });
  it("weekly feedback on Monday and report on Friday for a listed home", () => {
    const items = buildPlan({ ...base, milestones: [ms("l", "a", "live_funda", "2026-11-20", { status: "vervuld" })] }, today);
    assert.deepEqual(items.filter((i) => i.label === "Feedback naar verkoper").map((i) => i.date), ["2026-12-21"]);
    assert.deepEqual(items.filter((i) => i.label === "Verkopersrapport").map((i) => i.date), ["2026-12-18"]);
  });
  it("aftercare after 1 and 5 years, 5 years links to Relaties; nothing before the deed", () => {
    const items = buildPlan(base, today);
    assert.equal(items.find((i) => i.id === "n1-b")!.date, "2028-01-29");
    assert.equal(items.find((i) => i.id === "n5-b")!.href, "/dashboard/relaties");
    assert.equal(items.some((i) => i.id === "n1-a"), false);
  });
  it("Wwft deadline per open party", () => {
    const items = buildPlan({ ...base, wwftOpen: [{ dealId: "b", party: "koper", deadline: "2026-12-18" }] }, today);
    const w = items.find((i) => i.phase === "wwft")!;
    assert.equal(w.label, "ID-verificatie koper");
    assert.equal(w.section, "wwft");
  });
  it("warns when the energy label expires before the planned transfer", () => {
    const i = buildPlan({ ...base, milestones: [ms("e", "b", "energielabel_geldig_tot", "2027-01-10")] }, today)[0]!;
    assert.match(i.warning!, /vóór de geplande overdracht/);
    const ok = buildPlan({ ...base, milestones: [ms("e", "b", "energielabel_geldig_tot", "2030-01-10")] }, today)[0]!;
    assert.equal(ok.warning, null);
  });
  it("late open deadlines are te_laat, done ones klaar", () => {
    const items = buildPlan({ ...base, milestones: [ms("1", "a", "plattegrond_klaar", "2026-12-10"), ms("2", "a", "bord_plaatsen", "2026-12-10", { status: "vervuld" })] }, today);
    assert.equal(items.find((i) => i.id === "m-1")!.state, "te_laat");
    assert.equal(items.find((i) => i.id === "m-2")!.state, "klaar");
  });
});

describe("filters", () => {
  const items = buildPlan({ ...base, milestones: [ms("1", "a", "plattegrond_klaar", "2026-12-18"), ms("2", "b", "concept_akte", "2027-01-20"), ms("3", "c", "opdracht_einde", "2027-03-01")] }, today);
  it("by phase, agent and deal", () => {
    assert.deepEqual(filterPlan(items, { phase: "voorbereiding" }).map((i) => i.id), ["m-1"]);
    assert.ok(filterPlan(items, { agentId: "m2" }).every((i) => i.agentId === "m2"));
    assert.deepEqual(filterPlan(items, { agentId: "geen", phase: "acquisitie" }).map((i) => i.id), ["m-3"]);
    assert.ok(filterPlan(items, { dealId: "b" }).every((i) => i.dealId === "b"));
  });
  it("counts open items per phase", () => assert.equal(phaseCounts(items).afwikkeling, 1));
});

describe("week view and gaps", () => {
  const viewing = (id: string, time: string, endTime: string, address: string): PlanItem => ({ id, dealId: "a", contactId: null, agentId: "m1", address, label: "Bezichtiging", phase: "verkoop", date: "2026-12-17", time, endTime, location: address, state: "open", kind: "afspraak", section: "bezichtigingen", href: "", note: null, warning: null });
  it("a gap under 30 minutes between two places is krap; the same place is not", () => {
    const g = gapsOf([viewing("1", "16:00", "16:30", "Lindelaan 14"), viewing("2", "16:45", "17:15", "Molenpad 3"), viewing("3", "17:30", "18:00", "Molenpad 3")]);
    assert.deepEqual(g.map((x) => [x.minutes, x.tight]), [[15, true], [15, false]]);
  });
  it("30 minutes or more is free time, not krap; touching items have no gap to warn about", () => {
    const g = gapsOf([viewing("1", "16:00", "16:30", "A 1"), viewing("2", "17:00", "17:30", "B 2"), viewing("3", "17:00", "17:30", "C 3")]);
    assert.deepEqual(g.map((x) => [x.minutes, x.tight, x.overlap]), [[30, false, false], [-30, false, true]]);
  });
  it("weekGrid has 7 days from Monday with the items in the right column", () => {
    assert.equal(weekStart("2026-12-16"), "2026-12-14");
    assert.equal(weekStart("2026-12-20"), "2026-12-14"); // Sunday belongs to the week before
    const cols = weekGrid([viewing("1", "16:00", "16:30", "A 1")], "2026-12-16");
    assert.equal(cols.length, 7);
    assert.equal(cols[0]!.date, "2026-12-14");
    assert.equal(cols[3]!.timed.length, 1);
  });
  it("gaps are per agent: two agents busy at the same time is not an overlap", () => {
    const a = viewing("1", "16:00", "16:30", "A 1"), b = { ...viewing("2", "16:00", "16:30", "B 2"), agentId: "m2" }, c = viewing("3", "16:45", "17:15", "C 3");
    const col = weekGrid([a, b, c], "2026-12-17")[3]!;
    assert.deepEqual(Object.entries(col.gaps).map(([id, g]) => [id, g.minutes, g.tight]), [["1", 15, true]]);
  });
});

describe("overlapWarning (B5)", () => {
  const existing: PlanItem[] = [{ id: "x", dealId: "a", contactId: null, agentId: "m1", address: "Lindelaan 14", label: "Fotograaf", phase: "voorbereiding", date: "2026-12-17", time: "10:00", endTime: "11:00", location: null, state: "open", kind: "afspraak", section: "marketing", href: "", note: null, warning: null }];
  it("warns for the same agent, not for a colleague, not when it only touches", () => {
    assert.match(overlapWarning({ agentId: "m1", date: "2026-12-17", start: "10:30", end: "11:30" }, existing)!, /Overlapt met fotograaf bij Lindelaan 14/);
    assert.equal(overlapWarning({ agentId: "m2", date: "2026-12-17", start: "10:30", end: "11:30" }, existing), null);
    assert.equal(overlapWarning({ agentId: "m1", date: "2026-12-17", start: "11:00", end: "12:00" }, existing), null);
    assert.equal(overlapWarning({ agentId: "m1", date: "2026-12-18", start: "10:30", end: "11:30" }, existing), null);
  });
  it("rejects an end before the start", () => assert.match(overlapWarning({ agentId: "m1", date: "2026-12-17", start: "12:00", end: "11:00" }, [])!, /einde/));
  it("ignores info-only items and the item being edited", () => {
    assert.equal(overlapWarning({ agentId: "m1", date: "2026-12-17", start: "10:30", end: "11:30", ignoreId: "x" }, existing), null);
    assert.equal(overlapWarning({ agentId: "m1", date: "2026-12-17", start: "10:30", end: "11:30" }, [{ ...existing[0]!, kind: "info" }]), null);
  });
});

describe("localToUtc", () => {
  it("converts Amsterdam time in winter and summer", () => {
    assert.equal(localToUtc("2026-12-17", "10:00"), "2026-12-17T09:00:00.000Z");
    assert.equal(localToUtc("2026-07-01", "10:00"), "2026-07-01T08:00:00.000Z");
  });
});

import { fold, toIcs } from "@/lib/ical";
describe("iCal feed (B7)", () => {
  const item = (over: Partial<PlanItem>): PlanItem => ({ id: "v-1", dealId: "a", contactId: "k1", agentId: "m1", address: "Lindelaan 14", label: "Bezichtiging", phase: "verkoop", date: "2026-12-17", time: "16:00", endTime: "16:30", location: "Lindelaan 14", state: "open", kind: "afspraak", section: "bezichtigingen", href: "", note: "Sanne de Vries, 06 12 34 56 78", warning: null, ...over });
  it("has time, type and address, in UTC", () => {
    const ics = toIcs([item({})], "2026-12-16T08:00:00.000Z");
    assert.match(ics, /BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /DTSTART:20261217T150000Z/);
    assert.match(ics, /DTEND:20261217T153000Z/);
    assert.match(ics, /SUMMARY:Bezichtiging/);
    assert.match(ics, /LOCATION:Lindelaan 14/);
  });
  it("leaves out notes, names and phone numbers", () => {
    const ics = toIcs([item({ note: "Sanne de Vries 06 12 34 56 78" })], "2026-12-16T08:00:00.000Z");
    assert.doesNotMatch(ics, /Sanne|06 12|k1/);
  });
  it("an item without a deal has no location; all-day items use a date; done items are skipped", () => {
    const ics = toIcs([item({ id: "a-9", dealId: null, address: "Sanne de Vries" }), item({ id: "m-1", time: null, endTime: null, date: "2026-12-31" }), item({ id: "x", state: "klaar" })], "2026-12-16T08:00:00.000Z");
    assert.doesNotMatch(ics, /Sanne/);
    assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
    assert.doesNotMatch(ics, /UID:x@/);
  });
  it("escapes special characters and folds long lines", () => {
    assert.match(toIcs([item({ label: "A, B; C" })], "2026-12-16T08:00:00.000Z"), /SUMMARY:A\\, B\; C/);
    assert.ok(fold("X".repeat(200)).split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  });
});
