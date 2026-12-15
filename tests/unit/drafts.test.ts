import { describe, expect, it } from "vitest";
import { deadlineReminderDraft, documentReminderDraft, stageUpdateDraft, viewingFeedbackDraft } from "@/lib/drafts";
import { buildWeeklyReport } from "@/lib/weekly-report";

const ctx = { recipient: "buyer" as const, recipientName: "Anouk Aalbers", address: "Wilgenhof 4, Utrecht", agentName: "Demo Makelaar", transferDate: "2027-01-15" };

describe("drafts", () => {
  it("writes a stage update for buyer and seller, none for a lead", () => {
    expect(stageUpdateDraft("lead", ctx)).toBeNull();
    const b = stageUpdateDraft("overdracht", ctx)!;
    expect(b.body).toContain("Beste Anouk");
    expect(b.body).toContain("Wilgenhof 4, Utrecht");
    expect(b.body).toContain("15 januari 2027");
    const s = stageUpdateDraft("koopakte", { ...ctx, recipient: "seller", recipientName: "Bram Evers" })!;
    expect(s.trigger).toBe("Fase-update verkoper");
    expect(s.body).not.toContain("bedenktijd");
  });
  it("lists missing documents and returns nothing when none are missing", () => {
    expect(documentReminderDraft(ctx, [])).toBeNull();
    const d = documentReminderDraft(ctx, ["Energielabel", "Plattegrond"], "https://example.test/inchecken/1")!;
    expect(d.body).toContain("- Energielabel");
    expect(d.body).toContain("https://example.test/inchecken/1");
  });
  it("builds deadline and feedback drafts", () => {
    expect(deadlineReminderDraft(ctx, "Voorbehoud financiering", "2026-12-21").body).toContain("21 december 2026");
    expect(viewingFeedbackDraft(ctx).subject).toContain("Wilgenhof 4");
  });
});

describe("weekly report", () => {
  const v = [{ date: "2026-12-15", rating: 5, feedback: "Mooie tuin" }, { date: "2026-12-10", rating: 3, feedback: "Te klein" }, { date: "2026-12-01", rating: 1, feedback: "oud" }];
  it("only counts the last 7 days and averages the ratings", () => {
    const r = buildWeeklyReport(v, "2026-12-16", 10);
    expect(r.viewings).toBe(2);
    expect(r.averageRating).toBe(4);
    expect(r.feedback).toEqual(["Mooie tuin", "Te klein"]);
    expect(r.periodStart).toBe("2026-12-10");
  });
  it("gives honest advice for an empty week and a long time on the market", () => {
    expect(buildWeeklyReport([], "2026-12-16", 30).advice).toContain("drie weken");
    expect(buildWeeklyReport([], "2026-12-16", 5).advice).toContain("geen bezichtigingen");
  });
});
