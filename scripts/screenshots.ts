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

type Shot = { name: string; path: string; width: number; height: number; full?: boolean; act?: (p: Page) => Promise<void> };

const desktop = (name: string, path: string, act?: Shot["act"]): Shot => ({ name, path, width: 1440, height: 900, full: true, act });
const mobile = (name: string, path: string, act?: Shot["act"]): Shot => ({ name: `${name}-390`, path, width: 390, height: 844, act });

const SHOTS: Shot[] = [
  desktop("overzicht", "/dashboard/overzicht"),
  desktop("deal", `/dashboard/${DEAL}`),
  desktop("new-deal", "/dashboard/new-deal"),
  desktop("pipeline", "/dashboard"),
  desktop("statistieken", "/dashboard/statistieken"),
  desktop("kantoor", "/dashboard/directeur"),
  mobile("overzicht", "/dashboard/overzicht"),
  mobile("pipeline", "/dashboard"),
  mobile("deal", `/dashboard/${DEAL}`),
  mobile("wwft", "/dashboard/wwft"),
  mobile("statistieken", "/dashboard/statistieken"),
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
      return { sw, vw: window.innerWidth };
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
