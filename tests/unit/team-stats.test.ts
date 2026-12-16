import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { agentRows } from "@/lib/team-stats";
import { computeMetrics } from "@/lib/metrics";
import { generateHavenstad } from "@/lib/seed/havenstad";

const today = "2026-12-16";

describe("agentRows (Kantoor)", () => {
  const data = generateHavenstad({ today });
  const deals = data.deals.map((d) => ({ id: d.key, agent_id: `team-${d.agent}`, stage: d.stage, agreed_price: d.agreed_price, asking_price: d.asking_price, value: null, transfer_date: d.transfer_date, created_at: `${d.created_at}T09:00:00Z`, koopakte_date: d.koopakte_date, transaction_type: d.kind }));
  const team = data.staff.map((s) => ({ id: `team-${s.key}`, name: s.name, role: s.role }));
  const rows = agentRows(deals as never, team, [{ deal_id: "d1" }], today);
  const office = computeMetrics(deals as never, [], today);

  it("has one row per makelaar, not for the assistant", () => assert.equal(rows.length, 4));
  it("adds up to the office totals of metrics.ts", () => {
    assert.equal(rows.reduce((s, r) => s + r.active, 0), office.activeDeals);
    assert.equal(rows.reduce((s, r) => s + r.pipelineValue, 0), office.pipelineValue);
    assert.equal(rows.reduce((s, r) => s + r.soldThisQuarter, 0), office.soldThisQuarter);
  });
  it("puts deals without a makelaar in 'Niet toegewezen'", () => {
    const r = agentRows([{ ...deals[0]!, agent_id: null }] as never, team, [], today);
    assert.equal(r.at(-1)!.name, "Niet toegewezen");
    assert.equal(r.at(-1)!.id, "geen");
  });
  it("counts today's viewings per makelaar", () => assert.equal(rows.reduce((s, r) => s + r.viewingsToday, 0), 1));
});
