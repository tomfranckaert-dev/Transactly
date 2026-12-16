/**
 * F3: every KPI screen shows the same numbers. Two checks:
 * 1. Each KPI page gets its numbers from buildDashboard (one metrics layer), not from its own formula.
 * 2. The narrow deal query (DASHBOARD_DEAL_COLUMNS) gives the same metrics as a full `select *` row.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDashboard } from "@/lib/dashboard-data";
import { DASHBOARD_DEAL_COLUMNS, type DashboardDeal } from "@/lib/deal-query";
import { METRIC_DEAL_COLUMNS } from "@/lib/metrics";

const KPI_PAGES = {
  Overzicht: "src/app/(dashboard)/dashboard/overzicht/page.tsx",
  Pipeline: "src/components/PipelinePage.tsx",
  Kantoor: "src/app/(dashboard)/dashboard/directeur/page.tsx",
  Statistieken: "src/app/(dashboard)/dashboard/statistieken/page.tsx",
};

describe("KPI pages use one metrics layer", () => {
  for (const [name, path] of Object.entries(KPI_PAGES)) {
    const src = readFileSync(path, "utf8");
    it(`${name} takes its KPIs from buildDashboard`, () => assert.match(src, /buildDashboard\(/));
    it(`${name} does not compute courtage itself`, () => assert.doesNotMatch(src, /COURTAGE_RATE|\* ?0\.015/));
    it(`${name} does not select deals.updated_at (not a column)`, () => assert.doesNotMatch(src, /updated_at/));
  }
});

describe("deal query", () => {
  it("selects * so a column missing from the live schema cannot empty every KPI", () => {
    assert.match(readFileSync("src/lib/deal-query.ts", "utf8"), /\.select\("\*"\)/);
  });
  const cols = DASHBOARD_DEAL_COLUMNS.split(",").map((c) => c.trim());
  it("lists every column the metrics need", () => {
    for (const c of METRIC_DEAL_COLUMNS.split(",").map((x) => x.trim())) assert.ok(cols.includes(c), c);
  });

  const full = [
    { id: "a", stage: "overdracht", address: "Kadeweg 4", title: null, city: "Havenstad", agreed_price: 425000, asking_price: 435000, value: null, transfer_date: "2026-12-22", created_at: "2026-09-01T10:00:00Z", koopakte_date: "2026-10-20", waarborgsom_deadline: "2026-11-03", waarborgsom_received: true, notary_date: "2026-12-22", owner_id: "u", notes: "x", buyer_id: null, seller_id: null },
    { id: "b", stage: "bod", address: "Dijkstraat 9", title: null, city: "Havenstad", agreed_price: null, asking_price: 315000, value: null, transfer_date: null, created_at: "2026-12-02T10:00:00Z", koopakte_date: null, waarborgsom_deadline: null, waarborgsom_received: false, notary_date: null, owner_id: "u", notes: null, buyer_id: null, seller_id: null },
    { id: "c", stage: "gesloten", address: "Molenpad 1", title: null, city: "Havenstad", agreed_price: 389000, asking_price: 395000, value: null, transfer_date: "2026-06-15", created_at: "2026-02-01T10:00:00Z", koopakte_date: "2026-04-10", waarborgsom_deadline: null, waarborgsom_received: true, notary_date: "2026-06-15", owner_id: "u", notes: null, buyer_id: null, seller_id: null },
  ];
  const narrow = full.map((d) => Object.fromEntries(cols.map((c) => [c, (d as Record<string, unknown>)[c]])));
  const extras = { conditions: [], lastActivity: {} };

  it("gives the same metrics for a narrow row as for a full row", () => {
    const a = buildDashboard(full as unknown as DashboardDeal[], extras, "2026-12-16").metrics;
    const b = buildDashboard(narrow as unknown as DashboardDeal[], extras, "2026-12-16").metrics;
    assert.deepEqual(b, a);
    assert.equal(a.activeDeals, 2);
    assert.equal(a.soldThisQuarter, 1);
  });
});
