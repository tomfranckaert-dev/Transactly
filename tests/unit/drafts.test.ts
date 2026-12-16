import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deadlineReminderDraft, documentReminderDraft, stageUpdateDraft, viewingFeedbackDraft } from "@/lib/drafts";
import { buildWeeklyReport } from "@/lib/weekly-report";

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

describe("weekly report", () => {
  const v = [{ date: "2026-12-15", rating: 5, feedback: "Mooie tuin" }, { date: "2026-12-10", rating: 3, feedback: "Te klein" }, { date: "2026-12-01", rating: 1, feedback: "oud" }];
  it("only counts the last 7 days and averages the ratings", () => {
    const r = buildWeeklyReport(v, "2026-12-16", 10);
    assert.equal(r.viewings, 2);
    assert.equal(r.averageRating, 4);
    assert.deepEqual(r.feedback, ["Mooie tuin", "Te klein"]);
    assert.equal(r.periodStart, "2026-12-10");
  });
  it("gives honest advice for an empty week and a long time on the market", () => {
    assert.ok((buildWeeklyReport([], "2026-12-16", 30).advice).includes("drie weken"));
    assert.ok((buildWeeklyReport([], "2026-12-16", 5).advice).includes("geen bezichtigingen"));
  });
});
