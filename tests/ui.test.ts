// Render tests for the design-system components (server render, no DOM needed). Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { Button } from "../src/components/ui/Button";
import { Chip } from "../src/components/ui/Chip";
import { Stamp, isStampLabel } from "../src/components/ui/Stamp";
import { KpiTile } from "../src/components/ui/KpiTile";
import { DealTable, sortDealRows, type DealRow } from "../src/components/ui/DealTable";
import { dealStatus, nextStep, workingDaysBetween } from "../src/lib/deals";
import { euro, percent, dayDate, count, shortDate } from "../src/lib/format";

const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
const withRouter = (el: ReturnType<typeof h>) => h(AppRouterContext.Provider, { value: router as never }, el);

test("format: money, percent, counts and dates follow the copy rules", () => {
  assert.equal(euro(425000), "€ 425.000");
  assert.equal(euro(null), "–");
  assert.equal(percent(14), "14,0%");
  assert.equal(percent(Infinity), "–");
  assert.equal(count(24310), "24.310");
  assert.equal(dayDate("2026-12-15"), "di 15 dec");
  assert.equal(shortDate("2027-02-09", new Date("2026-12-15")), "9 feb 2027");
});

test("Button: primary is petrol, renders a link when href is given", () => {
  const primary = renderToStaticMarkup(h(Button, { variant: "primary" }, "Plan bezichtiging"));
  assert.match(primary, /bg-petrol/);
  assert.match(primary, /type="button"/);
  const link = renderToStaticMarkup(h(Button, { href: "/dashboard/new-deal" }, "Nieuwe deal"));
  assert.match(link, /<a [^>]*href="\/dashboard\/new-deal"/);
  assert.match(link, /border-line-strong/);
});

test("Chip: each kind maps to its signal colour and always carries words", () => {
  for (const [kind, cls] of [["deadline", "text-deadline"], ["risk", "text-risk"], ["done", "text-done"], ["info", "text-petrol"]] as const) {
    const html = renderToStaticMarkup(h(Chip, { kind, children: "Bedenktijd eindigt do 18 dec" }));
    assert.match(html, new RegExp(cls));
    assert.match(html, /Bedenktijd/);
  }
});

test("Stamp: only legal milestones qualify", () => {
  assert.ok(isStampLabel("Getekend"));
  assert.ok(isStampLabel("Overgedragen"));
  assert.ok(!isStampLabel("Bod"));
  const html = renderToStaticMarkup(h(Stamp, { label: "Verkocht o.v." }));
  assert.match(html, /uppercase/);
  assert.match(html, /-rotate-2/);
});

test("KpiTile: number in mono, source on hover and for screen readers", () => {
  const html = renderToStaticMarkup(h(KpiTile, { label: "Actieve deals", value: 22, source: "Transactly, deals in behandeling", href: "/dashboard" }));
  assert.match(html, /class="num /);
  assert.match(html, /title="Bron: Transactly, deals in behandeling"/);
  assert.match(html, /sr-only">Bron:/);
});

const rows: DealRow[] = [
  { id: "1", address: "Lindelaan 14", status: dealStatus("voorwaarden"), next: { label: "Transport do 18 dec", kind: "deadline", urgency: 1 }, price: 432500, transferDate: "2026-12-18", href: "/dashboard/1" },
  { id: "2", address: "Havenkade 27", status: dealStatus("bezichtiging"), next: { label: "Vraag feedback op", urgency: 3 }, price: 375000, transferDate: null, href: "/dashboard/2" },
  { id: "3", address: "Molenstraat 3", status: dealStatus("financiering"), next: { label: "Transport 2 werkdagen te laat", kind: "risk", urgency: 0 }, price: 289000, transferDate: "2026-12-11", href: "/dashboard/3" },
];

test("DealTable: default sort is next-step urgency; numbers right-aligned in mono", () => {
  assert.deepEqual(sortDealRows(rows, "next", 1).map((r) => r.id), ["3", "1", "2"]);
  assert.deepEqual(sortDealRows(rows, "price", -1).map((r) => r.id), ["1", "2", "3"]);
  const html = renderToStaticMarkup(withRouter(h(DealTable, { rows })));
  assert.match(html, /class="num px-3 text-right">€ 432\.500/);
  assert.match(html, /h-10/);
  assert.match(html, /text-petrol/);
  assert.match(html, /VERKOCHT O\.V\.|Verkocht o\.v\./);
  // stacked mobile list is present too
  assert.match(html, /md:hidden/);
});

test("DealTable: empty state", () => {
  const html = renderToStaticMarkup(withRouter(h(DealTable, { rows: [], empty: "Nog geen deals." })));
  assert.match(html, /Nog geen deals\./);
});

test("deals: stamps only for legal milestones, next step urgency", () => {
  assert.equal(dealStatus("bod").kind, "info");
  assert.deepEqual(dealStatus("gesloten"), { kind: "stamp", label: "Overgedragen" });
  const now = new Date("2026-12-15T09:00:00"); // tuesday
  assert.equal(workingDaysBetween(now, new Date("2026-12-18T09:00:00")), 3);
  assert.equal(workingDaysBetween(now, new Date("2026-12-21T09:00:00")), 4); // weekend skipped
  assert.equal(nextStep({ stage: "voorwaarden", transfer_date: "2026-12-18" }, now).kind, "deadline");
  assert.equal(nextStep({ stage: "voorwaarden", transfer_date: "2026-12-11" }, now).kind, "risk");
  assert.equal(nextStep({ stage: "voorwaarden", transfer_date: "2027-01-20" }, now).kind, undefined);
  assert.equal(nextStep({ stage: "lead", transfer_date: null }, now).label, "Plan bezichtiging");
});
