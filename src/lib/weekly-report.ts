/**
 * Seller report per property (L4): viewings per week, average score, top 3 plus and minus points
 * from feedback, bids, the Funda funnel and plain advice. Pure: pass `today` in.
 */
import { addDays, daysBetween, parseISO, type ISODate } from "./dates";
import { namesPriceAsMinus, topThemes, type ThemeCount } from "./feedback";
import { summarizeBids, type BidRow, type BidSummary } from "./bids";

export interface ReportViewing { date: ISODate; status: string; feedback: string | null; rating: number | null }
export interface ReportFunda { export_date: ISODate; shown: number; viewed: number; saved: number }
export interface ReportInput {
  today: ISODate;
  askingPrice: number | null;
  liveDate: ISODate | null;
  viewings: ReportViewing[];
  bids: BidRow[];
  funda: ReportFunda[];
  /** Most weeks in the table (newest last); it starts at the week the listing went live. Default 12. */
  weeks?: number;
}

export interface WeekRow { start: ISODate; end: ISODate; viewings: number; avgRating: number | null; shown: number; viewed: number; saved: number }
export interface Funnel { shown: number; viewed: number; saved: number; viewings: number; bids: number }
export interface Advice { key: string; text: string }
export interface WeeklyReport {
  daysLive: number | null;
  weeks: WeekRow[];
  pastViewings: number;
  withFeedback: number;
  avgRating: number | null;
  plus: ThemeCount[];
  min: ThemeCount[];
  priceMinus: number;
  bids: BidSummary;
  funnel: Funnel;
  advice: Advice[];
}

/** Monday of the week that holds `iso`. */
export function weekStart(iso: ISODate): ISODate {
  const dow = (parseISO(iso).getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(iso, -dow);
}

const avg = (xs: number[]): number | null => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const pct = (x: number): string => `${Math.round(x * 100)}%`;

export function buildWeeklyReport(input: ReportInput): WeeklyReport {
  const { today } = input;
  const n = input.weeks ?? 12;
  const past = input.viewings.filter((v) => v.date <= today && v.status !== "geannuleerd");
  const rated = past.map((v) => v.rating).filter((r): r is number => typeof r === "number");
  const feedbacks = past.map((v) => v.feedback).filter((f): f is string => !!f && f.trim() !== "");
  const { plus, min } = topThemes(feedbacks, 3);
  const priceMinus = feedbacks.filter(namesPriceAsMinus).length;

  const thisWeek = weekStart(today);
  const weeks: WeekRow[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = addDays(thisWeek, -7 * i), end = addDays(start, 6);
    if (input.liveDate && end < weekStart(input.liveDate)) continue;
    const inWeek = <T extends { date: ISODate }>(x: T) => x.date >= start && x.date <= end;
    const wv = past.filter(inWeek);
    const wf = input.funda.filter((f) => f.export_date >= start && f.export_date <= end);
    weeks.push({
      start, end, viewings: wv.length,
      avgRating: avg(wv.map((v) => v.rating).filter((r): r is number => typeof r === "number")),
      shown: wf.reduce((a, f) => a + f.shown, 0), viewed: wf.reduce((a, f) => a + f.viewed, 0), saved: wf.reduce((a, f) => a + f.saved, 0),
    });
  }

  const bids = summarizeBids(input.bids, input.askingPrice);
  const funnel: Funnel = {
    shown: input.funda.reduce((a, f) => a + f.shown, 0),
    viewed: input.funda.reduce((a, f) => a + f.viewed, 0),
    saved: input.funda.reduce((a, f) => a + f.saved, 0),
    viewings: past.length,
    bids: bids.count,
  };
  const daysLive = input.liveDate ? daysBetween(input.liveDate, today) : null;

  const advice: Advice[] = [];
  if (priceMinus >= 3) advice.push({ key: "prijs", text: `${priceMinus} van ${feedbacks.length} bezoekers noemen de prijs als minpunt. Bespreek met de verkoper of de vraagprijs nog past.` });
  if (bids.gapToAsking != null && bids.gapToAsking <= -0.05) advice.push({ key: "bod", text: `Het hoogste bod ligt ${pct(-bids.gapToAsking)} onder de vraagprijs. Bespreek de ondergrens voordat je tegenbiedt.` });
  if (daysLive != null && daysLive > 60 && bids.count === 0) advice.push({ key: "looptijd", text: `${daysLive} dagen online zonder bod. Plan een gesprek over prijs of presentatie.` });
  const last2 = weeks.slice(-2), prev2 = weeks.slice(-4, -2);
  const sum = (ws: WeekRow[], k: "viewings" | "viewed") => ws.reduce((a, w) => a + w[k], 0);
  if (prev2.length === 2 && sum(prev2, "viewed") > 0 && sum(last2, "viewed") < sum(prev2, "viewed") * 0.7)
    advice.push({ key: "interesse", text: `Funda-bekijkers dalen van ${sum(prev2, "viewed")} naar ${sum(last2, "viewed")} in de laatste twee weken. Overweeg nieuwe hoofdfoto of de woning opnieuw onder de aandacht te brengen.` });
  if (funnel.viewed >= 200 && funnel.saved / funnel.viewed < 0.03)
    advice.push({ key: "presentatie", text: `Maar ${pct(funnel.saved / funnel.viewed)} van de bekijkers bewaart de woning. De presentatie (foto's, titel) kan scherper.` });
  const firstMin = min.find((m) => m.theme !== "Prijs");
  if (firstMin && firstMin.count >= 3) advice.push({ key: "minpunt", text: `Meest genoemde minpunt na prijs: ${firstMin.theme.toLowerCase()} (${firstMin.count} keer). Bespreek wat de verkoper hieraan kan doen.` });
  const missing = past.length - feedbacks.length;
  if (missing > 0) advice.push({ key: "feedback", text: `Bij ${missing} ${missing === 1 ? "bezichtiging" : "bezichtigingen"} ontbreekt nog feedback. Vraag die op voor een volledig beeld.` });
  if (advice.length === 0) advice.push({ key: "op_koers", text: "Geen bijsturing nodig: interesse en feedback zijn in lijn met de vraagprijs." });

  return { daysLive, weeks, pastViewings: past.length, withFeedback: feedbacks.length, avgRating: avg(rated), plus, min, priceMinus, bids, funnel, advice };
}
