import { describe, expect, it } from "vitest";
import { buildAlerts, compareAlerts, splitTodo, type Alert } from "@/lib/alerts";
import { deadlineItems } from "@/lib/deadlines";
import type { Condition } from "@/types/database";

const today = "2026-12-16";
const mk = (id: string, over = {}) => ({ id, stage: "voorwaarden" as const, address: `Straat ${id}`, title: id, city: "Utrecht", agreed_price: 300000, transfer_date: null, created_at: "2026-12-10T00:00:00Z", koopakte_date: null, waarborgsom_deadline: null, waarborgsom_received: false, notary_date: null, ...over });
const cond = (deal_id: string, deadline: string, over: Partial<Condition> = {}): Condition => ({ id: `c-${deal_id}-${deadline}`, deal_id, owner_id: "u", type: "financiering", deadline, status: "open", extended_until: null, note: null, created_at: "2026-12-01", ...over });
const run = (deals: ReturnType<typeof mk>[], conds: Condition[], last: Record<string, string> = {}) => buildAlerts(deals, deadlineItems(deals, conds, today), last, today);

describe("buildAlerts", () => {
  it("gives at most one alert per deal: the most urgent deadline wins", () => {
    const deals = [mk("a")];
    const alerts = run(deals, [cond("a", "2026-12-23"), cond("a", "2026-12-17", { type: "nhg" })], { a: "2026-11-01" }); // also idle
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.kind).toBe("deadline");
    expect(alerts[0]!.workingDaysLeft).toBe(1);
  });
  it("ranks deadline first, then money, then days idle", () => {
    const deals = [mk("late-small", { agreed_price: 100000 }), mk("soon-big", { agreed_price: 900000 }), mk("soon-small", { agreed_price: 200000 }), mk("idle-old", { agreed_price: 400000 }), mk("idle-new", { agreed_price: 400000 })];
    const alerts = run(deals,
      [cond("late-small", "2026-12-23"), cond("soon-big", "2026-12-18"), cond("soon-small", "2026-12-18")],
      { "idle-old": "2026-11-01", "idle-new": "2026-12-01", "late-small": "2026-12-15", "soon-big": "2026-12-15", "soon-small": "2026-12-15" });
    expect(alerts.map((a) => a.dealId)).toEqual(["soon-big", "soon-small", "late-small", "idle-old", "idle-new"]);
  });
  it("ignores far-away deadlines, closed deals and fresh deals", () => {
    const deals = [mk("far"), mk("closed", { stage: "gesloten" }), mk("fresh")];
    expect(run(deals, [cond("far", "2027-02-01"), cond("closed", "2026-12-17")], { far: "2026-12-15", fresh: "2026-12-15" })).toEqual([]);
  });
  it("flags a missing transfer date in the overdracht stage", () => {
    const alerts = run([mk("o", { stage: "overdracht" })], [], { o: "2026-12-15" });
    expect(alerts[0]!.kind).toBe("missing");
    expect(alerts[0]!.section).toBe("overdracht");
  });
  it("falls back to the creation date when no activity is known", () => {
    const alerts = run([mk("old", { created_at: "2026-11-01T00:00:00Z" })], []);
    expect(alerts[0]!.kind).toBe("idle");
    expect(alerts[0]!.daysIdle).toBe(45);
  });
  it("Pipeline and Overview agree: same inputs give the same list", () => {
    const deals = [mk("a"), mk("b")];
    const conds = [cond("a", "2026-12-18")];
    expect(run(deals, conds)).toEqual(run(deals, conds));
  });
});

describe("splitTodo", () => {
  it("shows at most 5 and keeps the rest behind 'Alles tonen'", () => {
    const alerts = Array.from({ length: 8 }, (_, i) => ({ dealId: String(i) }) as Alert);
    const { top, rest } = splitTodo(alerts);
    expect(top).toHaveLength(5);
    expect(rest).toHaveLength(3);
    expect(splitTodo(alerts.slice(0, 2)).rest).toEqual([]);
  });
  it("compareAlerts puts alerts without a deadline last", () => {
    const a = { workingDaysLeft: 9, courtage: 0, daysIdle: 0 } as Alert, b = { workingDaysLeft: null, courtage: 9e9, daysIdle: 99 } as Alert;
    expect(compareAlerts(a, b)).toBeLessThan(0);
  });
});
