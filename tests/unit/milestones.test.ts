import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { conditionPatchToMilestone, conditionToMilestoneInsert, EvidenceRequiredError, evidenceProblem, isConditionMilestone, milestoneToCondition } from "@/lib/milestones";
import type { Milestone } from "@/types/database";

const ms = (over: Partial<Milestone> = {}): Milestone => ({
  id: "m1", deal_id: "d1", owner_id: "u1", type: "voorwaarde_financiering", label: null, due_date: "2027-01-15", extended_until: null,
  status: "open", done_at: null, evidence_kind: null, evidence_document_id: null, evidence_ref: null, note: null, created_at: "2026-12-01T10:00:00Z", ...over,
});

describe("milestones as conditions", () => {
  it("maps a voorwaarde milestone to a Condition and back", () => {
    const c = milestoneToCondition(ms());
    assert.equal(c.type, "financiering");
    assert.equal(c.deadline, "2027-01-15");
    assert.equal(c.status, "open");
    const ins = conditionToMilestoneInsert({ deal_id: "d1", owner_id: "u1", type: "nhg", deadline: "2027-02-01" });
    assert.equal(ins.type, "voorwaarde_nhg");
    assert.equal(ins.due_date, "2027-02-01");
  });
  it("treats a written extension as still open for the deadline logic", () => {
    const c = milestoneToCondition(ms({ status: "verlengd", extended_until: "2027-01-29", evidence_kind: "mail", evidence_ref: "Mail notaris 10 jan" }));
    assert.equal(c.status, "open");
    assert.equal(c.extended_until, "2027-01-29");
  });
  it("only voorwaarde_* milestones are conditions", () => {
    assert.ok(isConditionMilestone(ms()));
    assert.ok(!isConditionMilestone(ms({ type: "inspectie" })));
    assert.throws(() => milestoneToCondition(ms({ type: "transport" })));
  });
});

describe("evidence rule (A2)", () => {
  it("refuses to tick without evidence", () => {
    assert.throws(() => conditionPatchToMilestone({ status: "vervuld" }), EvidenceRequiredError);
    assert.ok(evidenceProblem("vervuld", null));
    assert.ok(evidenceProblem("vervuld", { kind: "document" }));
    assert.ok(evidenceProblem("vervuld", { kind: "datum" }));
    assert.ok(evidenceProblem("vervuld", { kind: "mail", ref: "  " }));
  });
  it("accepts a document, a mail or a date", () => {
    const viaDoc = conditionPatchToMilestone({ status: "vervuld" }, { kind: "document", documentId: "doc1" });
    assert.equal(viaDoc.evidence_kind, "document");
    assert.equal(viaDoc.evidence_document_id, "doc1");
    const viaDate = conditionPatchToMilestone({ status: "vervuld" }, { kind: "datum", date: "2026-12-14" });
    assert.equal(viaDate.done_at, "2026-12-14T12:00:00Z");
    const viaMail = conditionPatchToMilestone({ status: "ingeroepen" }, { kind: "mail", ref: "Afwijzing hypotheek, 12 dec" });
    assert.equal(viaMail.status, "ingeroepen");
  });
  it("an extension needs written proof and a new date", () => {
    assert.ok(evidenceProblem("verlengd", { kind: "datum", date: "2026-12-14" }, "2027-01-29"));
    assert.ok(evidenceProblem("verlengd", { kind: "mail", ref: "Akkoord verkoper" }, null));
    assert.equal(evidenceProblem("verlengd", { kind: "mail", ref: "Akkoord verkoper" }, "2027-01-29"), null);
  });
  it("re-opening clears done_at and needs no evidence", () => {
    const p = conditionPatchToMilestone({ status: "open" });
    assert.equal(p.status, "open");
    assert.equal(p.done_at, null);
  });
});
