/**
 * Screenshots against the local mock (scripts/mock-supabase.ts) and a dev server.
 *   BASE=http://localhost:3100 npx tsx scripts/screenshots.ts [names...]
 * Mobile shots are 390x844; each one also checks that nothing overflows horizontally.
 */
import { chromium, type Page } from "playwright";
import { mockSessionCookie } from "./mock-supabase";
import { stableUuid } from "../src/lib/seed/rows";

const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = process.env.OUT ?? "docs/screenshots/v2-1";
const DEAL = stableUuid(process.env.DEAL ?? "d6"); // d6: a deal in the voorwaarden stage

type Shot = { name: string; path: string; width: number; height: number; full?: boolean; clock?: string; act?: (p: Page) => Promise<void> };

const desktop = (name: string, path: string, act?: Shot["act"], clock?: string): Shot => ({ name, path, width: 1440, height: 900, full: true, act, clock });
const mobile = (name: string, path: string, act?: Shot["act"], clock?: string): Shot => ({ name: `${name}-390`, path, width: 390, height: 844, act, clock });

const REPORT = stableUuid("d48"); // d48: listed with price named as minus by most viewers
const AGENT = stableUuid("team-a2");
const both = (name: string, path: string, act?: Shot["act"], clock?: string): Shot[] => [desktop(name, path, act, clock), mobile(name, path, act, clock)];

const SHOTS: Shot[] = [
  ...both("overzicht", "/dashboard/overzicht"),
  ...both("pipeline", "/dashboard"),
  ...both("pipeline-gefilterd", `/dashboard?makelaar=${AGENT}&fase=bezichtiging&soort=koop`),
  ...both("deal", `/dashboard/${DEAL}`),
  ...both("deal-biedingen", `/dashboard/${REPORT}?section=biedingen`),
  ...both("weekrapport", `/dashboard/${REPORT}/weekrapport`),
  ...both("kantoor", "/dashboard/directeur"),
  ...both("agenda", "/dashboard/agenda"),
  ...both("agenda-makelaar", `/dashboard/agenda?makelaar=${AGENT}`),
  ...both("statistieken", "/dashboard/statistieken"),
  ...both("wwft", "/dashboard/wwft"),
  ...both("relaties", "/dashboard/relaties"),
  ...both("bezichtigingen", "/dashboard/bezichtigingen"),
  ...both("new-deal", "/dashboard/new-deal"),
  // Phase 4 (Wwft): d5 sits in koopakte with an open buyer file (override logged), d27 is a bod deal with a company seller.
  ...both("wwft-alles", "/dashboard/wwft?toon=alles"),
  ...both("deal-wwft", `/dashboard/${stableUuid("d5")}?section=wwft`),
  ...both("deal-wwft-koper", `/dashboard/${stableUuid("d5")}?section=wwft`, async (p) => { await p.getByRole("tab", { name: /Koper/ }).click(); await p.waitForTimeout(300); }),
  ...both("wwft-export", `/dashboard/${stableUuid("d5")}/wwft-export`),
  ...both("wwft-blokkade", `/dashboard/${stableUuid("d27")}`, async (p) => {
    await p.getByRole("button", { name: "Bod", exact: true }).click();
    await p.getByRole("button", { name: "Koopakte" }).last().click();
    await p.getByRole("alertdialog").waitFor();
    await p.getByLabel(/Toch doorzetten/).fill("Koper legitimeert zich bij de notaris");
  }),
  // Phase 5 (afwikkeling). d6: voorwaarden. d5: koopakte, bedenktijd ends tomorrow; the browser clock is set to the message day at 09:30
  // so the question and the drafts show. d31: transfer in a week, the inspection checklist opens.
  ...both("deal-afwikkeling", `/dashboard/${stableUuid("d6")}?section=afwikkeling`),
  ...both("deal-afwikkeling-bedenktijd", `/dashboard/${stableUuid("d5")}?section=afwikkeling`, async (p) => { await p.getByText("Concepten bekijken").click(); }, "2026-12-18T09:30:00"),
  ...both("deal-afwikkeling-inspectie", `/dashboard/${stableUuid("d31")}?section=afwikkeling`, async (p) => { await p.getByRole("button", { name: "Inspectie invullen" }).click(); await p.waitForTimeout(200); }),
  // Phase 5b (agenda): week view, one phase, the new-appointment dialog with its overlap warning.
  ...both("agenda-week", `/dashboard/agenda?makelaar=${AGENT}`, async (p) => { await p.getByRole("tab", { name: "Week" }).click(); await p.waitForTimeout(300); }),
  ...both("agenda-fase", "/dashboard/agenda", async (p) => { await p.getByRole("button", { name: /^Voorbereiding/ }).click(); await p.waitForTimeout(300); }),
  ...both("agenda-nieuw", "/dashboard/agenda", async (p) => {
    await p.getByRole("button", { name: "Nieuwe afspraak" }).first().click();
    await p.getByRole("dialog").waitFor();
    await p.getByLabel("Soort").selectOption("meting");
  }),
];

async function main() {
  const only = process.argv.slice(2);
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const cookie = mockSessionCookie();
  let failed = 0;
  for (const s of SHOTS.filter((s) => !only.length || only.some((o) => s.name.startsWith(o)))) {
    const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: cookie.name, value: cookie.value, domain: "localhost", path: "/" }]);
    const page = await ctx.newPage();
    if (s.clock) await page.clock.setFixedTime(new Date(s.clock));
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE + s.path, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    if (s.act) await s.act(page);
    const { sw, vw } = await page.evaluate(() => {
      let sw = document.documentElement.scrollWidth;
      document.querySelectorAll<HTMLElement>("*").forEach((el) => {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollWidth > el.clientWidth + 1 && !/(auto|scroll)/.test(cs.overflowX)) sw = Math.max(sw, el.scrollWidth);
      });
      // Also catch content that a parent clips (overflow hidden): anything past the right edge,
      // unless it lives in a container that scrolls sideways on purpose (tab rows, KPI strips).
      const vwNow = window.innerWidth;
      const clipped: string[] = [];
      document.querySelectorAll<HTMLElement>("body *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.right <= vwNow + 1 || getComputedStyle(el).position === "fixed") return;
        let scroller = false; // inline on purpose: tsx would wrap a named helper in __name, which the page lacks
        for (let p = el.parentElement; p && !scroller; p = p.parentElement) scroller = /(auto|scroll)/.test(getComputedStyle(p).overflowX);
        if (scroller) return;
        if (el.closest('[aria-hidden="true"], [hidden]')) return;
        clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 2).join(".")}`);
        sw = Math.max(sw, Math.ceil(r.right));
      });
      if (clipped.length) console.log("  clipped:", clipped.slice(0, 3).join(" | "));
      return { sw, vw: vwNow };
    });
    const ok = sw <= vw;
    if (!ok) failed++;
    await page.screenshot({ path: `${OUT}/${s.name}.png`, fullPage: !!s.full });
    console.log(`${ok ? "ok  " : "FAIL"} ${s.name.padEnd(20)} scrollWidth ${sw} / viewport ${vw}${errors.length ? "  errors: " + errors.join(" | ").slice(0, 200) : ""}`);
    await ctx.close();
  }
  await browser.close();
  if (failed) process.exitCode = 1;
}
main();
