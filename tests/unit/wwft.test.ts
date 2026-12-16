import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dealParties, dealStep, dealComplete, koopakteGate, overrideReasonValid, partyStatus, relationshipEnd, retentionEnd, riskAssessed, riskPatch, roleOf, type WwftRecord } from "@/lib/wwft";

const full = (over: Partial<WwftRecord> = {}): WwftRecord => ({
  deal_id: "d1", contact_id: "c1", request_sent_at: "2026-11-01T09:00:00Z", id_method: "handmatig", id_verified_at: "2026-11-02T09:00:00Z",
  id_copy_recorded_at: "2026-11-02T09:00:00Z", pep_check: true, sanctions_eu: true, sanctions_nl: true, funding_source: "Hypotheek ABN AMRO",
  risk_score: "laag", risk_assessed_at: "2026-11-03T09:00:00Z", risk_assessed_by: "Sanne Verhoef", fiu_decision: "geen_melding", fiu_decided_at: "2026-11-03T09:00:00Z", fiu_decided_by: "Sanne Verhoef",
  ...over,
});

describe("status ladder per party (W1)", () => {
  it("no record is niet gestart", () => assert.equal(partyStatus("koper", "c1", null).step, "niet_gestart"));
  it("request only is verzoek verstuurd", () => assert.equal(partyStatus("koper", "c1", { deal_id: "d1", contact_id: "c1", request_sent_at: "2026-11-01" }).step, "verzoek_verstuurd"));
  it("ID verified but no risk is id geverifieerd", () => assert.equal(partyStatus("koper", "c1", full({ risk_assessed_at: null })).step, "id_geverifieerd"));
  it("risk saved but a check open is risico beoordeeld, and the missing check is named", () => {
    const s = partyStatus("koper", "c1", full({ sanctions_nl: false }));
    assert.equal(s.step, "risico_beoordeeld");
    assert.deepEqual(s.missing, ["Nationale sanctielijst"]);
  });
  it("everything done is compleet", () => assert.equal(partyStatus("koper", "c1", full()).step, "compleet"));
  it("a company needs the UBO step", () => {
    assert.equal(partyStatus("verkoper", "c1", full({ is_company: true })).step, "risico_beoordeeld");
    assert.equal(partyStatus("verkoper", "c1", full({ is_company: true, ubo_names: "J. Jansen (60%)", ubo_checked_at: "2026-11-02" })).step, "compleet");
  });
  it("a legacy row with a pre-filled risk score is not assessed", () => {
    const legacy: WwftRecord = { deal_id: "d1", contact_id: "c1", risk_score: "laag", pep_check: true, sanctions_check: true, verified_at: "2026-10-01T10:00:00Z" } as WwftRecord;
    assert.equal(riskAssessed(legacy), false);
    assert.equal(partyStatus("koper", "c1", legacy).step, "id_geverifieerd");
  });
  it("list and dossier use the same parties: the least advanced party sets the deal status", () => {
    const parties = dealParties({ id: "d1", seller_id: "c1", buyer_id: "c2" }, [full(), full({ contact_id: "c2", id_verified_at: null, verified_at: null })]);
    assert.equal(parties[0]!.step, "compleet");
    assert.equal(parties[1]!.step, "verzoek_verstuurd");
    assert.equal(dealStep(parties), "verzoek_verstuurd");
    assert.equal(dealComplete(parties), false);
  });
});

describe("roles (W2)", () => {
  it("seller is opdrachtgever and buyer wederpartij by default", () => { assert.equal(roleOf("verkoper"), "opdrachtgever"); assert.equal(roleOf("koper"), "wederpartij"); });
  it("follows the side the office acts for", () => assert.equal(roleOf("koper", "koper"), "opdrachtgever"));
  it("both roles need the full check", () => {
    const [s, b] = dealParties({ id: "d1", seller_id: "c1", buyer_id: "c2" }, []);
    assert.equal(s!.requirements.length, b!.requirements.length);
  });
});

describe("risk and FIU decision (W3)", () => {
  it("cannot save with either answer empty", () => {
    assert.equal(riskPatch({ risk_score: "", fiu_decision: "" }, "Sanne", "t").ok, false);
    assert.equal(riskPatch({ risk_score: "laag", fiu_decision: "" }, "Sanne", "t").ok, false);
    assert.equal(riskPatch({ risk_score: "", fiu_decision: "geen_melding" }, "Sanne", "t").ok, false);
  });
  it("stores who and when", () => {
    const r = riskPatch({ risk_score: "middel", fiu_decision: "geen_melding" }, "Sanne Verhoef", "2026-12-16T10:00:00Z");
    assert.ok(r.ok);
    if (r.ok) { assert.equal(r.patch.risk_assessed_by, "Sanne Verhoef"); assert.equal(r.patch.fiu_decided_at, "2026-12-16T10:00:00Z"); }
  });
});

describe("koopakte gate (W4)", () => {
  const deal = { id: "d1", seller_id: "c1", buyer_id: "c2" };
  it("blocks koopakte and later with incomplete Wwft", () => {
    const g = koopakteGate("koopakte", deal, dealParties(deal, [full()]));
    assert.equal(g.blocked, true);
    assert.equal(g.missing[0]!.party, "koper");
    assert.equal(koopakteGate("overdracht", deal, dealParties(deal, [full()])).blocked, true);
  });
  it("does not block earlier stages, rentals or complete deals", () => {
    assert.equal(koopakteGate("bod", deal, dealParties(deal, [])).blocked, false);
    assert.equal(koopakteGate("koopakte", { ...deal, transaction_type: "huur" }, dealParties(deal, [])).blocked, false);
    assert.equal(koopakteGate("koopakte", deal, dealParties(deal, [full(), full({ contact_id: "c2" })])).blocked, false);
  });
  it("an override needs a real reason", () => { assert.equal(overrideReasonValid("ok"), false); assert.equal(overrideReasonValid("Koper is bekend, ID volgt morgen bij notaris"), true); });
});

describe("retention (W5)", () => {
  it("is five years after the end of the relationship", () => assert.equal(retentionEnd("2026-12-16"), "2031-12-16"));
  it("is open while the relationship runs", () => assert.equal(retentionEnd(null), null));
  it("the relationship ends at transfer", () => {
    assert.equal(relationshipEnd({ stage: "overdracht", transfer_date: "2027-01-15" }, "2026-12-16"), null);
    assert.equal(relationshipEnd({ stage: "gesloten", transfer_date: "2026-11-30" }, "2026-12-16"), "2026-11-30");
  });
});

describe("fundingText", () => {
  it("reads the old JSON as one line", async () => {
    const { fundingText } = await import("@/lib/wwft");
    assert.equal(fundingText(JSON.stringify({ type: "Hypotheek", bank: "Rabobank", mortgage_amount: 320000, own_funds: 80000, own_funds_source: "Spaargeld" })).replace(/ /g, " "), "Hypotheek, bank Rabobank, hypotheek € 320.000, eigen geld € 80.000 (spaargeld)");
    assert.equal(fundingText("Eigen woning, in bezit sinds 2004"), "Eigen woning, in bezit sinds 2004");
    assert.equal(fundingText(null), "");
  });
});
