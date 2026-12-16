import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bedenktijdAction, bedenktijdMessages, bedenktijdState, buildTimeline, dissolutionPlan, inspectionMissing, milestonesForDeed,
  nextStep, renderTemplate, reminderDates, reminderToday, rescheduleForTransfer, sameHomeAgain, templateProblems, urgency, weekRows,
  workingDaysBefore, workingDaysUntil, type TimelineMilestone,
} from "@/lib/afwikkeling";

const deal = { id: "d1", address: "Lindelaan 14", stage: "voorwaarden" as const, koopakte_date: "2026-12-04", transfer_date: "2027-01-29", notary_name: "Notariskantoor Dijk" };
const ms = (id: string, type: TimelineMilestone["type"], due: string | null, over: Partial<TimelineMilestone> = {}): TimelineMilestone =>
  ({ id, type, label: null, due_date: due, extended_until: null, status: "open", done_at: null, evidence_kind: null, evidence_ref: null, note: null, ...over });

describe("working days", () => {
  it("skips weekends and holidays", () => {
    assert.equal(workingDaysBefore("2026-12-28", 1), "2026-12-24"); // Mon 28 Dec: 27 Sun, 26 Boxing Day, 25 Christmas, 26 Sat
    assert.equal(workingDaysBefore("2026-12-21", 1), "2026-12-18");
    assert.equal(workingDaysUntil("2026-12-16", "2026-12-21"), 3);
    assert.equal(workingDaysUntil("2026-12-21", "2026-12-16"), -3);
  });
  it("reminders fall 5, 2 and 1 working days before", () => {
    assert.deepEqual(reminderDates("2026-12-23"), ["2026-12-16", "2026-12-21", "2026-12-22"]);
    assert.equal(reminderToday("2026-12-23", "2026-12-21"), 2);
    assert.equal(reminderToday("2026-12-23", "2026-12-17"), null);
  });
  it("a deadline over Christmas does not remind on the holidays", () => {
    const d = reminderDates("2026-12-29");
    assert.ok(d.every((x) => !["2026-12-25", "2026-12-26", "2026-12-27"].includes(x)));
  });
  it("urgency", () => {
    assert.equal(urgency("2026-12-15", "2026-12-16"), "te_laat");
    assert.equal(urgency("2026-12-17", "2026-12-16"), "red");
    assert.equal(urgency("2026-12-22", "2026-12-16"), "amber");
    assert.equal(urgency("2027-01-20", "2026-12-16"), "green");
  });
});

describe("milestonesForDeed", () => {
  it("creates the road from the deed dates", () => {
    const m = milestonesForDeed({ koopakte_date: "2026-12-04", transfer_date: "2027-01-29" });
    const by = Object.fromEntries(m.map((x) => [x.type, x]));
    assert.equal(by.koopakte_overhandigd!.status, "vervuld");
    assert.equal(by.bedenktijd!.due_date, "2026-12-08"); // Fri deed -> Sat, Sun, Mon
    assert.equal(by.inspectie!.due_date, "2027-01-28");
    assert.equal(by.courtage_factuur!.due_date, "2027-01-22");
    assert.equal(by.transport!.due_date, "2027-01-29");
  });
  it("no bedenktijd for a buyer who is not a consumer", () => {
    const m = milestonesForDeed({ koopakte_date: "2026-12-04", transfer_date: null, buyer_is_consumer: false });
    assert.ok(!m.some((x) => x.type === "bedenktijd"));
    assert.ok(!m.some((x) => x.type === "transport"));
  });
});

describe("buildTimeline", () => {
  const rows = [
    ms("a", "koopakte_overhandigd", "2026-12-04", { status: "vervuld", evidence_kind: "datum", evidence_ref: "Koopakte overhandigd" }),
    ms("b", "bedenktijd", "2026-12-08", { status: "vervuld", evidence_kind: "datum" }),
    ms("c", "voorwaarde_financiering", "2027-01-08"),
    ms("d", "voorwaarde_bouwkundige_keuring", "2026-12-17"),
    ms("e", "waarborgsom", "2026-12-22"),
    ms("f", "courtage_factuur", "2027-01-22", { detail: { courtage: "verzonden" } }),
    ms("g", "inspectie", "2027-01-28"),
    ms("h", "transport", "2027-01-29"),
  ];
  const steps = buildTimeline(deal, rows, "2026-12-16");
  it("orders the steps and sorts conditions by date", () => {
    const types = steps.map((s) => s.type);
    assert.deepEqual(types, ["koopakte_overhandigd", "bedenktijd", "notaris_gekoppeld", "voorwaarde_bouwkundige_keuring", "voorwaarde_financiering", "waarborgsom", "verkocht", "courtage_factuur", "inspectie", "transport", "na_transport"]);
  });
  it("derives states, evidence and the next step", () => {
    assert.equal(steps[0]!.state, "klaar");
    assert.equal(steps[0]!.evidence, "Datum: Koopakte overhandigd");
    assert.equal(steps.find((s) => s.type === "verkocht")!.state, "open");
    assert.equal(nextStep(steps)!.type, "notaris_gekoppeld"); // computed date 2026-12-06, no milestone yet
  });
  it("shows the courtage ladder in the title", () => {
    assert.match(steps.find((s) => s.type === "courtage_factuur")!.title, /verzonden/);
  });
  it("leaves bedenktijd out for a non-consumer buyer", () => {
    const s = buildTimeline({ ...deal, buyer_is_consumer: false }, rows, "2026-12-16");
    assert.ok(!s.some((x) => x.type === "bedenktijd"));
  });
  it("verkocht is klaar only when every condition is done; ingeroepen shows ontbonden", () => {
    const done = rows.map((r) => (r.type.startsWith("voorwaarde") ? { ...r, status: "vervuld" as const, evidence_kind: "mail" as const } : r));
    assert.equal(buildTimeline(deal, done, "2026-12-16").find((s) => s.type === "verkocht")!.state, "klaar");
    const inv = rows.map((r) => (r.id === "c" ? { ...r, status: "ingeroepen" as const } : r));
    const s = buildTimeline(deal, inv, "2026-12-16");
    assert.equal(s.find((x) => x.type === "verkocht")!.state, "ontbonden");
  });
  it("a late open step is te_laat", () => {
    const s = buildTimeline(deal, rows, "2026-12-18").find((x) => x.type === "voorwaarde_bouwkundige_keuring")!;
    assert.equal(s.state, "te_laat");
  });
  it("an extension moves the effective date and is shown as open", () => {
    const ext = rows.map((r) => (r.id === "c" ? { ...r, status: "verlengd" as const, extended_until: "2027-01-15", evidence_kind: "mail" as const } : r));
    const s = buildTimeline(deal, ext, "2026-12-16").find((x) => x.milestoneId === "c")!;
    assert.equal(s.date, "2027-01-15");
    assert.equal(s.state, "open");
  });
});

describe("rescheduleForTransfer", () => {
  const rows = [
    { id: "g", type: "inspectie" as const, status: "open" as const, due_date: "2027-01-28" },
    { id: "f", type: "courtage_factuur" as const, status: "open" as const, due_date: "2027-01-22" },
    { id: "h", type: "transport" as const, status: "open" as const, due_date: "2027-01-29" },
    { id: "x", type: "courtage_factuur" as const, status: "vervuld" as const, due_date: "2027-01-22" },
    { id: "c", type: "voorwaarde_financiering" as const, status: "open" as const, due_date: "2027-01-08" },
  ];
  it("moves inspection, invoice and transport; leaves done and unrelated steps alone", () => {
    const p = rescheduleForTransfer(rows, "2027-02-05");
    const by = Object.fromEntries(p.map((x) => [x.id, x.to]));
    assert.deepEqual(by, { g: "2027-02-04", f: "2027-01-29", h: "2027-02-05" });
  });
  it("inspection lands on a working day before a Monday transfer", () => {
    const p = rescheduleForTransfer(rows, "2027-02-08");
    assert.equal(p.find((x) => x.id === "g")!.to, "2027-02-05");
  });
  it("nothing to do when the date did not change", () => {
    assert.equal(rescheduleForTransfer(rows, "2027-01-29").length, 0);
  });
});

describe("dissolution", () => {
  const bids = [
    { id: "1", contact_id: "k1", amount: 400_000, status: "afgewezen", created_at: "" },
    { id: "2", contact_id: "k2", amount: 415_000, status: "tegenbod", created_at: "" },
    { id: "3", contact_id: "buyer", amount: 425_000, status: "geaccepteerd", created_at: "" },
    { id: "4", contact_id: "k1", amount: 410_000, status: "afgewezen", created_at: "" },
  ];
  it("goes back on the market and suggests earlier bidders, best first, without the buyer", () => {
    const plan = dissolutionPlan("bedenktijd", "buyer", bids, [{ type: "bedenktijd", status: "open" }, { type: "voorwaarde_financiering", status: "open" }, { type: "koopakte_overhandigd", status: "vervuld" }]);
    assert.equal(plan.stage, "bezichtiging");
    assert.deepEqual(plan.callSuggestions, [{ contactId: "k2", amount: 415_000 }, { contactId: "k1", amount: 410_000 }]);
    assert.deepEqual(plan.milestonePatch, [{ type: "bedenktijd", status: "ingeroepen" }, { type: "voorwaarde_financiering", status: "nvt" }]);
    assert.equal(plan.eventKind, "ontbonden_bedenktijd");
  });
  it("an invoked condition is marked ingeroepen", () => {
    const plan = dissolutionPlan("voorwaarde", "buyer", bids, [{ type: "voorwaarde_financiering", status: "open" }, { type: "inspectie", status: "open" }], "voorwaarde_financiering");
    assert.deepEqual(plan.milestonePatch, [{ type: "voorwaarde_financiering", status: "ingeroepen" }, { type: "inspectie", status: "nvt" }]);
  });
  it("warns when the same parties sign again for the same home", () => {
    const hist = [{ address: "Lindelaan 14", sellerId: "s", buyerId: "b", date: "2026-11-02", reason: "bedenktijd" as const }];
    assert.match(sameHomeAgain({ address: "lindelaan  14", sellerId: "s", buyerId: "b" }, hist)!, /bedenktijd/);
    assert.equal(sameHomeAgain({ address: "Lindelaan 14", sellerId: "s", buyerId: "other" }, hist), null);
    assert.equal(sameHomeAgain({ address: "Lindelaan 14", sellerId: "s", buyerId: "b" }, [{ ...hist[0]!, reason: "voorwaarde" }]), null);
  });
});

describe("bedenktijdAction (A4)", () => {
  // Deed Mon 7 Dec: bedenktijd ends Thu 10 Dec, message day Fri 11 Dec.
  const base = { end: "2026-12-10", autoSend: false };
  it("waits before 08:30 on the message day", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-11", localTime: "08:29", state: "geen" }), "wacht");
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-10", localTime: "12:00", state: "geen" }), "wacht");
  });
  it("asks at 08:30", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-11", localTime: "08:30", state: "geen" }), "vraag");
  });
  it("sends at 09:00 after Nee, never before", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-11", localTime: "08:45", state: "nee" }), "wacht");
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-11", localTime: "09:00", state: "nee" }), "verstuur");
  });
  it("Ja (ontbonden) sends nothing, ever", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-14", localTime: "12:00", state: "ontbonden", autoSend: true }), "niets");
  });
  it("no answer stays a draft", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-11", localTime: "11:00", state: "gevraagd" }), "wacht");
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-15", localTime: "11:00", state: "gevraagd" }), "wacht");
  });
  it("automatic office setting sends at 09:00 unless a dissolution was registered", () => {
    assert.equal(bedenktijdAction({ ...base, autoSend: true, localDate: "2026-12-11", localTime: "09:00", state: "gevraagd" }), "verstuur");
    assert.equal(bedenktijdAction({ ...base, autoSend: true, localDate: "2026-12-11", localTime: "09:00", state: "ontbonden" }), "niets");
  });
  it("a missed run catches up the next day", () => {
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-14", localTime: "07:00", state: "nee" }), "verstuur");
    assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-14", localTime: "07:00", state: "geen" }), "vraag");
  });
  it("sent is final", () => assert.equal(bedenktijdAction({ ...base, localDate: "2026-12-14", localTime: "09:30", state: "verzonden" }), "niets"));
  it("state follows the events; ontbonden wins over later events", () => {
    assert.equal(bedenktijdState([{ kind: "bedenktijd_gevraagd", at: "1" }, { kind: "bedenktijd_geen_ontbinding", at: "2" }]), "nee");
    assert.equal(bedenktijdState([{ kind: "bedenktijd_gevraagd", at: "1" }, { kind: "ontbonden_bedenktijd", at: "2" }, { kind: "bedenktijd_verzonden", at: "3" }]), "ontbonden");
    assert.equal(bedenktijdState([]), "geen");
  });
});

describe("bedenktijdMessages (A4)", () => {
  const ctx = {
    buyerName: "Sanne de Vries", sellerName: "Jan Bakker", address: "Lindelaan 14", agentName: "Eva Mulder", notary: "Notariskantoor Dijk",
    transferDate: "2027-01-29", end: "2026-12-10", sendDate: "2026-12-11",
    open: [
      { type: "voorwaarde_financiering" as const, label: "Financieringsvoorbehoud", date: "2027-01-08" },
      { type: "waarborgsom" as const, label: "Waarborgsom of bankgarantie bij Notariskantoor Dijk", date: "2026-12-22" },
    ],
  };
  it("lists only open items and says gisteren the day after", () => {
    const { buyer, seller } = bedenktijdMessages(ctx);
    assert.match(buyer.body, /is gisteren om 23:59 verstreken/);
    assert.match(buyer.body, /behalve de ontbindende voorwaarden/);
    assert.match(buyer.body, /- Financieringsvoorbehoud tot en met vrijdag 8 januari 2027/);
    assert.match(buyer.body, /- Overdracht bij Notariskantoor Dijk op vrijdag 29 januari 2027/);
    assert.match(seller.body, /tot en met vrijdag 8 januari 2027; daarna is de verkoop definitief/);
    assert.match(seller.body, /bij Notariskantoor Dijk/);
    assert.ok(buyer.body.startsWith("Beste Sanne,"));
  });
  it("names the weekday when the message goes out after a weekend", () => {
    const { buyer } = bedenktijdMessages({ ...ctx, end: "2026-12-11", sendDate: "2026-12-14" }); // ended Friday, sent Monday
    assert.match(buyer.body, /is vrijdag 11 december om 23:59 verstreken/);
    assert.doesNotMatch(buyer.body, /gisteren/);
  });
  it("drops the conditions sentences when none are open", () => {
    const { buyer, seller } = bedenktijdMessages({ ...ctx, open: [] });
    assert.doesNotMatch(buyer.body, /behalve/);
    assert.match(buyer.body, /De koop staat daarmee vast\./);
    assert.doesNotMatch(seller.body, /ontbindende voorwaarden/);
    assert.match(seller.body, /De overdracht staat gepland op vrijdag 29 januari 2027 bij Notariskantoor Dijk\./);
  });
  it("uses an office template and finds typos", () => {
    const { buyer } = bedenktijdMessages(ctx, { buyer: "Hoi {naam}, {adres} staat vast." });
    assert.equal(buyer.body, "Hoi Sanne, Lindelaan 14 staat vast.");
    assert.deepEqual(templateProblems("Hoi {naam} {adress}"), ["Onbekende plaatshouder {adress}"]);
    assert.deepEqual(templateProblems("Hoi {naam} {#voorwaarden}x{/voorwaarden}"), []);
  });
  it("renderTemplate keeps unknown placeholders visible instead of hiding them", () => {
    assert.equal(renderTemplate("a {zzz}", {}, {}), "a {zzz}");
  });
});

describe("inspection checklist", () => {
  it("lists what is missing", () => {
    assert.equal(inspectionMissing({}).length, 5);
    assert.deepEqual(inspectionMissing({ meters: { gas: "1", stroom: "2", water: "3" }, keys: 4, lijst_van_zaken: true, photos: 6, signed_by: "S. de Vries" }), []);
  });
});

describe("weekRows (A5)", () => {
  const d2 = { ...deal, id: "d2", address: "Molenpad 3" };
  const rows = [
    { ...ms("a", "koopakte_overhandigd", "2026-12-04", { status: "vervuld", evidence_kind: "datum" }), deal_id: "d1" },
    { ...ms("n", "notaris_gekoppeld", "2026-12-06", { status: "vervuld", evidence_kind: "mail" }), deal_id: "d1" },
    { ...ms("b", "bedenktijd", "2026-12-08", { status: "vervuld", evidence_kind: "datum" }), deal_id: "d1" },
    { ...ms("d", "voorwaarde_bouwkundige_keuring", "2026-12-17"), deal_id: "d1" },
    { ...ms("a2", "koopakte_overhandigd", "2026-12-04", { status: "vervuld", evidence_kind: "datum" }), deal_id: "d2" },
    { ...ms("n2", "notaris_gekoppeld", "2026-12-06", { status: "vervuld", evidence_kind: "mail" }), deal_id: "d2" },
    { ...ms("b2", "bedenktijd", "2026-12-08", { status: "vervuld", evidence_kind: "datum" }), deal_id: "d2" },
    { ...ms("w2", "waarborgsom", "2026-12-21"), deal_id: "d2" },
  ];
  it("one line per deal with the missing milestone, red before amber", () => {
    const r = weekRows([deal, d2], rows, "2026-12-16");
    assert.equal(r.length, 2);
    assert.equal(r[0]!.dealId, "d1");
    assert.equal(r[0]!.tone, "red");
    assert.equal(r[0]!.milestoneId, "d");
    assert.equal(r[1]!.tone, "amber");
    assert.equal(r[1]!.detail, "over 3 werkdagen");
  });
  it("a late step is red and says how late", () => {
    const r = weekRows([deal], rows, "2026-12-18");
    assert.equal(r[0]!.tone, "red");
    assert.match(r[0]!.detail, /1 werkdag te laat/);
  });
  it("closed deals and steps beyond the week are not listed", () => {
    assert.equal(weekRows([{ ...deal, stage: "gesloten" }], rows, "2026-12-16").length, 0);
    assert.equal(weekRows([deal], rows, "2026-12-01").length, 0);
  });
});
