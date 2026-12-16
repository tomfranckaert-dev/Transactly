import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deadlineReminderDraft, documentReminderDraft, stageUpdateDraft, viewingFeedbackDraft } from "@/lib/drafts";

const ctx = { recipient: "buyer" as const, recipientName: "Anouk Aalbers", address: "Wilgenhof 4, Utrecht", agentName: "Demo Makelaar", transferDate: "2027-01-15" };

describe("drafts", () => {
  it("writes a stage update for buyer and seller, none for a lead", () => {
    assert.equal(stageUpdateDraft("lead", ctx), null);
    const b = stageUpdateDraft("overdracht", ctx)!;
    assert.ok((b.body).includes("Beste Anouk"));
    assert.ok((b.body).includes("Wilgenhof 4, Utrecht"));
    assert.ok((b.body).includes("15 januari 2027"));
    const s = stageUpdateDraft("koopakte", { ...ctx, recipient: "seller", recipientName: "Bram Evers" })!;
    assert.equal(s.trigger, "Fase-update verkoper");
    assert.ok(!(s.body).includes("bedenktijd"));
  });
  it("lists missing documents and returns nothing when none are missing", () => {
    assert.equal(documentReminderDraft(ctx, []), null);
    const d = documentReminderDraft(ctx, ["Energielabel", "Plattegrond"], "https://example.test/inchecken/1")!;
    assert.ok((d.body).includes("- Energielabel"));
    assert.ok((d.body).includes("https://example.test/inchecken/1"));
  });
  it("builds deadline and feedback drafts", () => {
    assert.ok((deadlineReminderDraft(ctx, "Voorbehoud financiering", "2026-12-21").body).includes("21 december 2026"));
    assert.ok((viewingFeedbackDraft(ctx).subject).includes("Wilgenhof 4"));
  });
});
