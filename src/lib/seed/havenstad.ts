/**
 * Demo data for "Havenstad Makelaars" (F4). Pure: no database, no clock. The same seed and `today`
 * always give the same data. Everything is fictional: the office, the region, every person and address.
 *
 * The timeline of each deal is built backwards from its stage, so the data adds up (F5, see
 * invariants.ts): viewings come before bids, the accepted bid is the agreed price, conditions end before
 * the transfer, and the Funda funnel narrows from shown to bids.
 *
 * Viewings are on weekdays from 16:00 and on Saturdays during the day, never on Sundays or public holidays.
 * Times are local (Europe/Amsterdam); `localToUtcISO` converts them for the database.
 */
import { addDays, daysBetween, holidays, isWorkingDay, parseISO, type ISODate } from "../dates";
import { bedenktijd, isNonWorkingDay, messageDay } from "../bedenktijd";
import { previousWorkingDay } from "../afwikkeling";
import type { BidStatus, DealStage, MilestoneStatus, MilestoneType } from "@/types/database";

// ---------- Random numbers (mulberry32, fixed seed) ----------
export function rng(seed: number) {
  let s = seed | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  const between = (min: number, max: number) => min + next() * (max - min);
  return { next, int, pick, between };
}
type Rng = ReturnType<typeof rng>;

// ---------- Types ----------
export type Kind = "koop" | "huur";
export interface Staff { key: string; name: string; role: "makelaar" | "assistent"; email: string }
export interface SeedContact { key: string; name: string; email: string; phone: string; type: "seller" | "buyer" | "tenant" }
export interface SeedDeal {
  key: string;
  agent: string;
  kind: Kind;
  stage: DealStage;
  address: string;
  postcode: string;
  city: string;
  property_type: string;
  surface: number;
  rooms: number;
  /** Koop: asking price. Huur: monthly rent. */
  asking_price: number;
  agreed_price: number | null;
  created_at: ISODate;
  /** First day on Funda. Null while the deal is still a lead. */
  live_date: ISODate | null;
  koopakte_date: ISODate | null;
  notary_name: string | null;
  notary_date: ISODate | null;
  transfer_date: ISODate | null;
  /** The bedenktijd only applies to a buyer who is a consumer. Every seventh sold deal has a company as buyer. */
  buyer_is_consumer: boolean;
  waarborgsom_received: boolean;
  seller: string;
  buyer: string | null;
  lat: number;
  lng: number;
}
export interface SeedViewing {
  key: string;
  deal: string;
  contact: string;
  date: ISODate;
  /** Local time, "HH:MM". */
  time: string;
  status: "gepland" | "afgerond";
  feedback: string | null;
  rating: number | null;
  source: "funda" | "eigen" | "qr" | "overig";
}
export interface SeedBid {
  key: string;
  deal: string;
  contact: string;
  date: ISODate;
  amount: number;
  status: BidStatus;
  conditions: string[];
  proposed_transfer_date: ISODate | null;
}
export interface SeedMilestone {
  deal: string;
  type: MilestoneType;
  due_date: ISODate | null;
  extended_until: ISODate | null;
  status: MilestoneStatus;
  done_at: ISODate | null;
  evidence_kind: "mail" | "datum" | null;
  evidence_ref: string | null;
}
/** One party's Wwft file, shaped like a wwft_entries row (see src/lib/wwft.ts). Dates are Amsterdam days. */
export interface SeedWwft {
  deal: string;
  contact: string;
  party: "verkoper" | "koper";
  role: "opdrachtgever" | "wederpartij";
  request_sent_at: ISODate;
  id_verified_at: ISODate | null;
  id_copy_recorded_at: ISODate | null;
  is_company: boolean;
  ubo_names: string | null;
  ubo_checked_at: ISODate | null;
  pep_check: boolean | null;
  sanctions_eu: boolean | null;
  sanctions_nl: boolean | null;
  funding_source: string | null;
  risk_score: "laag" | "middel" | "hoog" | null;
  risk_assessed_at: ISODate | null;
  risk_assessed_by: string | null;
  fiu_decision: "geen_melding" | "gemeld" | null;
  fiu_decided_at: ISODate | null;
  fiu_decided_by: string | null;
}
/** A deal moved to koopakte while Wwft was not complete; the reason is logged (W4). */
export interface SeedOverride { deal: string; date: ISODate; actor: string; reason: string }
export interface SeedFundaDay { deal: string; export_date: ISODate; shown: number; viewed: number; saved: number; source: "demo" }
/** Funnel totals per deal; `requests` (viewing requests via Funda) is not a funda_stats column. */
export interface SeedFunnel { deal: string; shown: number; viewed: number; saved: number; requests: number }

/** A message the office sent to the seller (status update). Used for "verkoper niet gesproken". */
export interface SeedMessage { key: string; deal: string; contact: string; date: ISODate; channel: "whatsapp" | "email"; content: string }
/** Special cases so every dashboard insight has something real to point at. */
type Variant = "lang_te_koop" | "prijs_feedback";

/** Something with a time: valuation, intake, photographer, open house, inspection, key hand-over, buyer's survey, callback. */
export interface SeedAppointment {
  key: string; deal: string | null; contact: string | null; agent: string;
  type: "waardebepaling" | "intakegesprek" | "fotograaf" | "meting" | "energielabel_opname" | "open_huis" | "bouwkundige_keuring" | "taxatie" | "inspectie" | "sleuteloverdracht" | "terugbelafspraak";
  date: ISODate; start: string; end: string; location: string | null; status: "gepland" | "gedaan";
}

export interface SeedData {
  office: { name: string; region: string };
  today: ISODate;
  staff: Staff[];
  contacts: SeedContact[];
  deals: SeedDeal[];
  viewings: SeedViewing[];
  bids: SeedBid[];
  milestones: SeedMilestone[];
  appointments: SeedAppointment[];
  wwft: SeedWwft[];
  funda: SeedFundaDay[];
  funnels: SeedFunnel[];
  messages: SeedMessage[];
  overrides: SeedOverride[];
}

// ---------- Fictional reference data ----------
export const OFFICE = { name: "Havenstad Makelaars", region: "Havenstad en omstreken" };
const STAFF: Omit<Staff, "email">[] = [
  { key: "a1", name: "Sanne Verhoef", role: "makelaar" },
  { key: "a2", name: "Joost Dekkers", role: "makelaar" },
  { key: "a3", name: "Mila van Rijn", role: "makelaar" },
  { key: "a4", name: "Thijs Brouwer", role: "makelaar" },
  { key: "as", name: "Noor Hendriks", role: "assistent" },
];
const TOWNS = [
  { name: "Havenstad", pc: 2961, lat: 51.952, lng: 4.452 },
  { name: "Westerdijk", pc: 2965, lat: 51.968, lng: 4.391 },
  { name: "Lindewaard", pc: 2971, lat: 51.931, lng: 4.507 },
  { name: "Kreekhaven", pc: 2975, lat: 51.917, lng: 4.418 },
] as const;
const STREETS = ["Kadeweg", "Zeilmakerspad", "Lijnbaan", "Dijkstraat", "Molenpad", "Havikstraat", "Reigerlaan", "Meidoornlaan", "Ankerplein", "Schipperswal", "Touwslagerij", "Visserskade", "Boegstraat", "Kastanjepad"];
/** Floor area and price per m² (koop) or rent per m² per month (huur). Assumed levels for a Randstad-like region. */
const TYPES: Record<string, { m2: [number, number]; ppm2: [number, number]; rentM2: [number, number] }> = {
  appartement: { m2: [55, 95], ppm2: [4300, 5300], rentM2: [19, 26] },
  bovenwoning: { m2: [70, 100], ppm2: [3900, 4800], rentM2: [18, 23] },
  tussenwoning: { m2: [100, 130], ppm2: [3800, 4600], rentM2: [15, 19] },
  hoekwoning: { m2: [110, 140], ppm2: [3800, 4600], rentM2: [15, 19] },
  "twee-onder-een-kapwoning": { m2: [130, 170], ppm2: [4000, 4900], rentM2: [14, 18] },
  "vrijstaande woning": { m2: [160, 230], ppm2: [4300, 5500], rentM2: [13, 17] },
};
const FIRST = ["Anouk", "Bram", "Carlijn", "Daan", "Esmee", "Floris", "Gwen", "Hidde", "Iris", "Jesse", "Kyra", "Luuk", "Maud", "Niels", "Olivier", "Puck", "Rutger", "Saar", "Teun", "Vera", "Wout", "Yara", "Ziggy", "Lotte"];
const LAST = ["Aalbers", "Bergsma", "Cornelissen", "De Rooij", "Evers", "Fontein", "Gerritsen", "Hoekstra", "Ilbrink", "Jongbloed", "Kuipers", "Lammers", "Mensink", "Nijboer", "Oosterhuis", "Pothoven", "Quist", "Rademaker", "Smeets", "Tuinman", "Van Gelder", "Wijnands"];
const NOTARIES = ["Notariaat Kadeweg", "Notariskantoor Zeilmaker & Partners", "Notaris Havenstad-West", "Notariaat De Windroos"];
const BANKS = ["Hypotheekbank Noord (fictief)", "Spaarbank Havenstad (fictief)", "Woonkrediet NL (fictief)"];

/** Agent shorthand, the way a makelaar notes it after a viewing. */
const FEEDBACK = {
  positive: ["Enthousiast over de lichtinval, vraagt naar VvE-stukken.", "Woonkamer ruim gevonden, overweegt bod.", "Tuin op het zuiden doet het goed, tweede bezichtiging gevraagd.", "Indeling past, financiering al rond. Komt met bod.", "Staat van onderhoud prima, wil bouwkundige keuring."],
  neutral: ["Leuk huis, maar twijfelt over de ligging aan de doorgaande weg.", "Keuken moet op termijn vervangen, neemt mee in bod.", "Vindt de vraagprijs aan de hoge kant, denkt na.", "Ziet nog een woning in Westerdijk, laat het weten.", "Slaapkamers aan de kleine kant, verder positief."],
  negative: ["Te weinig bergruimte, valt af.", "Geen buitenruimte, haakt af.", "Parkeren is een probleem voor ze, geen interesse.", "Te veel werk aan het huis, niet voor hen."],
};
/** Viewers who name the price as the reason to hold back. */
const PRICE_MINUS = ["Mooi huis, maar te duur voor wat het is.", "Vindt de vraagprijs aan de hoge kant, denkt na.", "Ziet het zitten, maar niet voor deze prijs.", "Prijs te hoog in vergelijking met de buurt.", "Zou ruim onder de vraagprijs bieden.", "Vraagprijs past niet bij de staat van de keuken."];
const RENT_FEEDBACK = ["Huurder wil per 1e van de maand in, inkomen voldoet.", "Vindt servicekosten hoog, twijfelt.", "Wil graag, levert stukken aan.", "Te klein voor het gezin, valt af."];

// ---------- Stage plan: per agent 8 koop + 1 or 2 huur ----------
const KOOP_PLAN: DealStage[] = ["lead", "bezichtiging", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten", "gesloten"];
const HUUR_PLAN: DealStage[] = ["bezichtiging", "gesloten"];
export const SALE_STAGES: readonly DealStage[] = ["koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];
const stageIdx = (s: DealStage) => (["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"] as DealStage[]).indexOf(s);

// ---------- Calendar helpers ----------
export const weekday = (d: ISODate) => parseISO(d).getUTCDay(); // 0 = Sunday, 6 = Saturday
/** A day viewings can be planned on: a working day, or a Saturday that is not a public holiday. */
export const isViewingDay = (d: ISODate) => isWorkingDay(d) || (weekday(d) === 6 && !holidays(Number(d.slice(0, 4))).has(d));
const WEEKDAY_SLOTS = ["16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00"];
const SATURDAY_SLOTS = ["10:00", "10:30", "11:00", "11:30", "12:00", "13:00", "13:30", "14:00", "14:30", "15:00"];
export const isViewingSlot = (d: ISODate, time: string) => isViewingDay(d) && (weekday(d) === 6 ? SATURDAY_SLOTS : WEEKDAY_SLOTS).includes(time);

/** `count` distinct viewing days within [from, to], ascending. Returns fewer when the window is too small. */
function viewingDays(r: Rng, from: ISODate, to: ISODate, count: number): ISODate[] {
  const days: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (isViewingDay(d)) days.push(d);
  const chosen = new Set<ISODate>();
  while (chosen.size < Math.min(count, days.length)) chosen.add(r.pick(days));
  return Array.from(chosen).sort();
}

/** Europe/Amsterdam local date and time to a UTC ISO timestamp (CET +1, CEST +2 from the last Sunday of March to the last Sunday of October). */
export function localToUtcISO(date: ISODate, time: string): string {
  const y = Number(date.slice(0, 4));
  const lastSunday = (month: number) => { const d = new Date(Date.UTC(y, month + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
  const summer = date >= lastSunday(2) && date < lastSunday(9);
  const [h, m] = time.split(":").map(Number);
  return new Date(Date.UTC(y, Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), h! - (summer ? 2 : 1), m!)).toISOString();
}

/** Split `total` into integer parts proportional to `weights` (largest remainder). */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) out[order[k]![1]]! += 1;
  return out;
}

const round = (v: number, step: number) => Math.round(v / step) * step;

// ---------- Generator ----------
export function generateHavenstad(opts: { seed?: number; today: ISODate }): SeedData {
  const r = rng(opts.seed ?? 20261215);
  const today = opts.today;
  const data: SeedData = {
    office: OFFICE, today,
    staff: STAFF.map((s) => ({ ...s, email: `${s.name.toLowerCase().replace(/[^a-z]+/g, ".")}@havenstad-makelaars.example` })),
    contacts: [], deals: [], viewings: [], bids: [], milestones: [], appointments: [], wwft: [], funda: [], funnels: [], messages: [], overrides: [],
  };
  let n = 0;
  const person = (type: SeedContact["type"]): string => {
    const key = `c${data.contacts.length + 1}`;
    const name = `${r.pick(FIRST)} ${r.pick(LAST)}`;
    data.contacts.push({ key, name, type, email: `${type}${data.contacts.length + 1}@example.invalid`, phone: `06 ${r.int(10, 99)} ${r.int(10, 99)} ${r.int(10, 99)} ${r.int(10, 99)}` });
    return key;
  };

  const agents = STAFF.filter((s) => s.role === "makelaar");
  for (const agent of agents) {
    const plan: [Kind, DealStage][] = [...KOOP_PLAN.map((s) => ["koop", s] as [Kind, DealStage]), ...HUUR_PLAN.slice(0, agent.key === "a1" || agent.key === "a3" ? 2 : 1).map((s) => ["huur", s] as [Kind, DealStage])];
    for (const [kind, stage] of plan) buildDeal(r, data, `d${++n}`, agent.key, kind, stage, today, person);
  }
  // Appended after the regular plan, so the deals above stay the same.
  buildDeal(r, data, `d${++n}`, "a2", "koop", "bezichtiging", today, person, "lang_te_koop");
  buildDeal(r, data, `d${++n}`, "a4", "koop", "bezichtiging", today, person, "prijs_feedback");
  addSellerMessages(rng((opts.seed ?? 20261215) + 1), data, today);
  addPlanning(data, today);
  return data;
}

function buildDeal(r: Rng, data: SeedData, key: string, agent: string, kind: Kind, stage: DealStage, today: ISODate, person: (t: SeedContact["type"]) => string, variant?: Variant) {
  const town = r.pick(TOWNS);
  const type = kind === "huur" ? r.pick(["appartement", "bovenwoning", "tussenwoning"]) : r.pick(Object.keys(TYPES));
  const spec = TYPES[type]!;
  const surface = r.int(spec.m2[0], spec.m2[1]);
  const asking = kind === "koop" ? round(surface * r.int(spec.ppm2[0], spec.ppm2[1]), 5000) : round(surface * r.between(spec.rentM2[0], spec.rentM2[1]), 25);
  const seller = person("seller");
  const idx = stageIdx(stage);
  const sold = kind === "koop" && SALE_STAGES.includes(stage);

  // ---- Key dates, built backwards from the stage ----
  let koopakte: ISODate | null = null, accept: ISODate | null = null, transfer: ISODate | null = null, live: ISODate | null = null;
  if (sold) {
    if (stage === "gesloten") { transfer = addDays(today, -r.int(10, 240)); koopakte = addDays(transfer, -r.int(56, 90)); }
    else {
      koopakte = addDays(today, -({ koopakte: r.int(0, 4), voorwaarden: r.int(6, 11), financiering: r.int(22, 34), overdracht: r.int(42, 70) } as Record<string, number>)[stage]!);
      transfer = stage === "overdracht" ? addDays(today, r.int(3, 28)) : addDays(koopakte, r.int(70, 95));
    }
    accept = addDays(koopakte, -r.int(3, 8));
    live = addDays(accept, -r.int(24, 60));
  } else if (kind === "huur" && stage === "gesloten") {
    accept = addDays(today, -r.int(20, 200)); // tenant chosen
    transfer = addDays(accept, r.int(10, 30)); // start of the lease
    live = addDays(accept, -r.int(14, 30));
  } else if (stage !== "lead") {
    live = addDays(today, -({ bezichtiging: r.int(16, 40), bod: r.int(25, 55) } as Record<string, number>)[stage]!);
    if (variant === "lang_te_koop") live = addDays(today, -r.int(96, 130));
    if (variant === "prijs_feedback") live = addDays(today, -r.int(45, 60));
  }
  const created = live ? addDays(live, -r.int(3, 9)) : addDays(today, -r.int(1, 12));

  // ---- Viewings ----
  const viewingsEnd = accept ? addDays(accept, -1) : addDays(today, -1);
  const pastCount = variant ? r.int(6, 8) : live ? (sold ? r.int(3, 8) : stage === "bod" ? r.int(3, 6) : kind === "huur" ? r.int(2, 5) : r.int(1, 4)) : 0;
  const pastDays = live ? viewingDays(r, addDays(live, 2), viewingsEnd, pastCount) : [];
  const futureCount = !accept && live ? (stage === "bezichtiging" ? r.int(1, 2) : stage === "bod" ? r.int(0, 1) : 0) : 0;
  const futureDays = futureCount ? viewingDays(r, today, addDays(today, 10), futureCount) : [];
  const viewers: string[] = [];
  const dealViewings: SeedViewing[] = [];
  const allDays = [...pastDays, ...futureDays];
  for (let i = 0; i < allDays.length; i++) {
    const date = allDays[i]!;
    const past = date < today;
    const contact = person(kind === "huur" ? "tenant" : "buyer");
    viewers.push(contact);
    const time = r.pick(weekday(date) === 6 ? SATURDAY_SLOTS : WEEKDAY_SLOTS);
    const mood = r.next();
    const feedback = !past ? null : variant === "prijs_feedback" && i < 6 ? PRICE_MINUS[i % PRICE_MINUS.length]!
      : kind === "huur" ? r.pick(RENT_FEEDBACK) : r.pick(mood < 0.45 ? FEEDBACK.positive : mood < 0.8 ? FEEDBACK.neutral : FEEDBACK.negative);
    dealViewings.push({
      key: `${key}-v${i + 1}`, deal: key, contact, date, time, status: past ? "afgerond" : "gepland", feedback,
      rating: past ? (mood < 0.45 ? r.int(4, 5) : mood < 0.8 ? 3 : r.int(1, 2)) : null,
      source: r.pick(["funda", "funda", "funda", "eigen", "qr", "overig"] as const),
    });
  }
  data.viewings.push(...dealViewings);

  // ---- Bids (koop, from stage bod) ----
  let agreed: number | null = kind === "huur" && stage === "gesloten" ? asking : null;
  let buyer: string | null = kind === "huur" && stage === "gesloten" ? viewers[viewers.length - 1] ?? null : null;
  if (kind === "koop" && idx >= stageIdx("bod") && pastDays.length > 0) {
    const firstViewing = pastDays[0]!;
    const lastBidDay = accept ?? addDays(today, -1);
    // A sold house always had competition or a negotiation: at least 2 bids, often 3 or 4.
    const count = Math.min(accept ? r.int(2, 4) : r.int(1, 3), pastDays.length);
    // Bidders are people who viewed; each bids after their own viewing.
    const order = dealViewings.filter((v) => v.status === "afgerond").slice(-count);
    let amount = round(asking * r.between(0.92, 0.97), 1000);
    for (let i = 0; i < order.length; i++) {
      const v = order[i]!;
      const isLast = i === order.length - 1;
      const date = isLast && accept ? accept : (() => { const from = addDays(v.date, 1); return from >= lastBidDay ? lastBidDay : addDays(from, r.int(0, Math.max(0, daysBetween(from, lastBidDay)))); })();
      const status: BidStatus = isLast && accept ? "geaccepteerd" : isLast ? r.pick(["uitgebracht", "tegenbod"] as const) : "afgewezen";
      data.bids.push({
        key: `${key}-b${i + 1}`, deal: key, contact: v.contact, date: date < addDays(firstViewing, 1) ? addDays(firstViewing, 1) : date, amount, status,
        conditions: r.next() < 0.8 ? ["financiering", "bouwkundige_keuring"] : ["financiering"],
        proposed_transfer_date: transfer ?? addDays(lastBidDay, r.int(60, 100)),
      });
      if (status === "geaccepteerd") { agreed = amount; buyer = v.contact; }
      amount = round(amount + asking * r.between(0.01, 0.03), 1000);
    }
    // Bids are dated in order.
    const dealBids = data.bids.filter((b) => b.deal === key).sort((a, b) => (a.date < b.date ? -1 : 1));
    for (let i = 1; i < dealBids.length; i++) if (dealBids[i]!.date < dealBids[i - 1]!.date) dealBids[i]!.date = dealBids[i - 1]!.date;
  }

  // ---- Milestones ----
  const ms = (type: MilestoneType, due: ISODate | null, opts: Partial<SeedMilestone> = {}) => {
    const done = due != null && due < today;
    data.milestones.push({
      deal: key, type, due_date: due, extended_until: null,
      status: done ? "vervuld" : "open", done_at: done ? due : null,
      evidence_kind: done ? "datum" : null, evidence_ref: done ? "Datum vastgelegd in dossier" : null, ...opts,
    });
  };
  let waarborgsomReceived = false;
  const consumer = !(sold && data.deals.filter((x) => x.kind === "koop" && SALE_STAGES.includes(x.stage)).length % 7 === 3);
  if (sold && koopakte && transfer) {
    ms("koopakte_overhandigd", koopakte, { status: "vervuld", done_at: koopakte, evidence_kind: "datum", evidence_ref: "Getekende koopakte overhandigd" });
    const bt = bedenktijd(koopakte).end;
    // Without a consumer buyer there is no bedenktijd. In the koopakte stage the step stays open until the message
    // day has passed, so the agent still gets the question "is er een ontbinding binnengekomen?" (A4).
    if (consumer) {
      const pending = stage === "koopakte" && messageDay(bt) >= today;
      ms("bedenktijd", bt, pending ? { status: "open", done_at: null, evidence_kind: null, evidence_ref: null } : bt < today ? { evidence_ref: "Bedenktijd verstreken zonder ontbinding" } : {});
    }
    // In the voorwaarden stage the inspection deadline falls in the coming week, so "Vandaag doen" always has work.
    const keuring = stage === "voorwaarden" ? addDays(today, r.int(1, 6)) : addDays(koopakte, r.int(10, 14));
    const financiering = addDays(koopakte, r.int(28, 35));
    const cond = (type: MilestoneType, due: ISODate) => {
      if (due < today || stage === "overdracht" || stage === "gesloten") {
        const end = due < today ? due : addDays(today, -1);
        ms(type, due, { status: "vervuld", done_at: end, evidence_kind: "mail", evidence_ref: type === "voorwaarde_financiering" ? "Mail koper: financiering rond" : "Mail koper: keuring akkoord" });
      } else ms(type, due);
    };
    cond("voorwaarde_bouwkundige_keuring", keuring);
    if (stage === "financiering" && financiering < today) {
      // The buyer asked for more time in writing: an extension needs a mail and a new date (A2).
      ms("voorwaarde_financiering", financiering, { status: "verlengd", extended_until: addDays(today, r.int(5, 12)), evidence_kind: "mail", evidence_ref: "Mail hypotheekadviseur: verzoek verlenging financieringsvoorbehoud", done_at: null });
    } else cond("voorwaarde_financiering", financiering);
    const waarborg = addDays(bt, r.int(10, 14));
    ms("waarborgsom", waarborg, waarborg < today ? { evidence_kind: "mail", evidence_ref: "Mail notaris: waarborgsom ontvangen" } : {});
    waarborgsomReceived = waarborg < today;
    // Notary linked right after the deed; commission invoice a week before transfer; inspection 1-2 days before.
    const notaris = addDays(koopakte, 2);
    ms("notaris_gekoppeld", notaris, notaris < today ? { evidence_kind: "mail", evidence_ref: "Mail notaris: dossier geopend" } : { status: "open", done_at: null, evidence_kind: null, evidence_ref: null });
    const factuur = addDays(transfer, -7);
    ms("courtage_factuur", factuur, factuur < today ? { evidence_kind: "mail", evidence_ref: "Mail aan notaris: courtagefactuur verstuurd" } : { status: "open", done_at: null, evidence_kind: null, evidence_ref: null });
    const inspectie = previousWorkingDay(transfer);
    ms("inspectie", inspectie, inspectie < today ? { evidence_kind: "mail", evidence_ref: "Mail koper: inspectie akkoord, meterstanden vastgelegd" } : { status: "open", done_at: null, evidence_kind: null, evidence_ref: null });
    ms("transport", transfer, stage === "gesloten" ? { evidence_ref: "Akte van levering getekend" } : { status: "open", done_at: null, evidence_kind: null, evidence_ref: null });
    // Aftercare: courtage paid, sign collected, review asked. Done one week after transfer when that day has passed.
    const nazorg = addDays(transfer, 7);
    ms("na_transport", nazorg, nazorg < today ? { evidence_ref: "Nazorg afgerond: courtage betaald, bord opgehaald, review gevraagd" } : { status: "open", done_at: null, evidence_kind: null, evidence_ref: null });
  }

  // ---- Wwft (phase 4): seller at intake, buyer from the accepted bid. From voorwaarden both are complete;
  // a deal in koopakte may still be open, but then the move was overridden with a reason. ----
  const agentName = STAFF.find((s) => s.key === agent)!.name;
  type Depth = "verzoek" | "id" | "risico" | "compleet";
  const wwft = (contact: string, party: SeedWwft["party"], start: ISODate, depth: Depth) => {
    const name = data.contacts.find((c) => c.key === contact)?.name ?? "";
    const company = party === "verkoper" && r.next() < 0.12;
    const idDay = addDays(start, r.int(1, 3)), riskDay = addDays(idDay, r.int(0, 2));
    const reach = (want: Depth, day: ISODate) => ["verzoek", "id", "risico", "compleet"].indexOf(depth) >= ["verzoek", "id", "risico", "compleet"].indexOf(want) && day <= today;
    const id = reach("id", idDay), risk = id && reach("risico", riskDay), full = risk && reach("compleet", riskDay);
    const score = r.next() < 0.85 ? "laag" : "middel";
    data.wwft.push({
      deal: key, contact, party, role: party === "verkoper" ? "opdrachtgever" : "wederpartij",
      request_sent_at: start > today ? today : start,
      id_verified_at: id ? idDay : null,
      // "risico" depth: assessed, but the ID copy is not stored yet.
      id_copy_recorded_at: full ? idDay : null,
      is_company: company, ubo_names: company && id ? `${name} (100%)` : null, ubo_checked_at: company && full ? idDay : null,
      pep_check: id ? true : null, sanctions_eu: id ? true : null, sanctions_nl: id ? true : null,
      funding_source: !id ? null : party === "koper"
        ? JSON.stringify({ type: "Hypotheek", bank: r.pick(BANKS), mortgage_amount: round((agreed ?? asking) * 0.8, 1000), own_funds: round((agreed ?? asking) * 0.2, 1000), own_funds_source: "Spaargeld" })
        : `Eigen woning, in bezit sinds ${r.int(1998, 2019)}`,
      risk_score: risk ? score : null, risk_assessed_at: risk ? riskDay : null, risk_assessed_by: risk ? agentName : null,
      fiu_decision: risk ? "geen_melding" : null, fiu_decided_at: risk ? riskDay : null, fiu_decided_by: risk ? agentName : null,
    });
    return full;
  };
  if (kind === "koop" && stage !== "lead") {
    const sellerDepth: Depth = sold ? "compleet" : (["compleet", "compleet", "compleet", "risico", "id"] as const)[r.int(0, 4)];
    wwft(seller, "verkoper", addDays(created, r.int(0, 3)), sellerDepth);
  }
  if (sold && buyer && koopakte) {
    const buyerDepth: Depth = stage === "koopakte" ? (["compleet", "compleet", "id", "verzoek"] as const)[r.int(0, 3)] : "compleet";
    const complete = wwft(buyer, "koper", addDays(koopakte, -r.int(4, 7)), buyerDepth);
    if (!complete) data.overrides.push({ deal: key, date: koopakte, actor: agentName, reason: r.pick([
      "Koper legitimeert zich bij de notaris; ID-verificatie volgt voor het passeren.",
      "Koopakte getekend op verzoek van verkoper; Wwft-dossier koper wordt deze week afgerond.",
      "Financieringsstukken koper nog onderweg; risicobeoordeling volgt na ontvangst.",
    ]) });
  }

  // ---- Funda: daily figures from going live until the sale (or yesterday) ----
  if (live) {
    const end = accept && accept < today ? accept : addDays(today, -1);
    const days: ISODate[] = [];
    for (let d = live; d <= end; d = addDays(d, 1)) days.push(d);
    if (days.length > 0) {
      const weights = days.map((_, i) => Math.exp(-i / 18) * (0.85 + r.next() * 0.3) + 0.25);
      const requests = Math.max(dealViewings.length, 1) + r.int(0, 3);
      const rView = r.between(0.11, 0.17), rSave = r.between(0.045, 0.065);
      let shown = Math.round(days.length * r.int(140, 420) * (kind === "huur" ? 0.6 : 1));
      // Enough people must have saved the listing to account for every viewing request.
      while (Math.round(Math.round(shown * rView) * rSave) < requests) shown = Math.ceil(shown * 1.15);
      const viewed = Math.round(shown * rView), saved = Math.round(viewed * rSave);
      const s = distribute(shown, weights), v = distribute(viewed, weights), sv = distribute(saved, weights);
      for (let i = 0; i < days.length; i++) {
        const d = days[i]!;
        const viewedDay = Math.min(v[i]!, s[i]!), savedDay = Math.min(sv[i]!, viewedDay);
        data.funda.push({ deal: key, export_date: d, shown: s[i]!, viewed: viewedDay, saved: savedDay, source: "demo" });
      }
      const rows = data.funda.filter((f) => f.deal === key);
      const tot = (k: "shown" | "viewed" | "saved") => rows.reduce((a, f) => a + f[k], 0);
      data.funnels.push({ deal: key, shown: tot("shown"), viewed: tot("viewed"), saved: tot("saved"), requests: Math.min(requests, tot("saved")) });
    }
  }

  const street = r.pick(STREETS);
  data.deals.push({
    key, agent, kind, stage,
    address: `${street} ${r.int(1, 140)}`, postcode: `${town.pc} ${String.fromCharCode(65 + r.int(0, 25))}${String.fromCharCode(65 + r.int(0, 25))}`, city: town.name,
    property_type: type, surface, rooms: Math.max(2, Math.min(7, Math.round(surface / 28))),
    asking_price: asking, agreed_price: agreed, created_at: created, live_date: live, koopakte_date: koopakte,
    notary_name: sold ? r.pick(NOTARIES) : null, notary_date: sold && (stage === "overdracht" || stage === "gesloten") ? transfer : null,
    transfer_date: transfer, buyer_is_consumer: consumer, waarborgsom_received: waarborgsomReceived, seller, buyer,
    lat: +(town.lat + (r.next() - 0.5) * 0.03).toFixed(5), lng: +(town.lng + (r.next() - 0.5) * 0.05).toFixed(5),
  });
}

/**
 * Status updates to sellers of listed houses: roughly weekly from going live, through WhatsApp or mail.
 * Every third listing has had no update for 11-20 days, which the dashboard should flag.
 */
function addSellerMessages(r: Rng, data: SeedData, today: ISODate) {
  const listed = data.deals.filter((d) => d.live_date && d.live_date < today && !["gesloten"].includes(d.stage));
  listed.forEach((d, i) => {
    const quiet = i % 3 === 1;
    const last = quiet ? addDays(today, -r.int(11, 20)) : addDays(today, -r.int(1, 7));
    const dates: ISODate[] = [];
    for (let x = last; x > d.live_date!; x = addDays(x, -r.int(6, 9))) dates.unshift(x);
    for (const date of dates) {
      const seen = data.viewings.filter((v) => v.deal === d.key && v.date <= date && v.date > addDays(date, -8)).length;
      const content = d.stage === "lead" ? "Foto's en plattegrond zijn binnen, we gaan online zodra u de tekst heeft goedgekeurd."
        : seen > 0 ? `Update ${d.address}: afgelopen week ${seen} bezichtiging${seen === 1 ? "" : "en"}. Ik bel u morgen met de reacties.`
        : `Update ${d.address}: rustige week, geen bezichtigingen. Zullen we de presentatie op Funda bespreken?`;
      data.messages.push({ key: `${d.key}-msg${data.messages.length + 1}`, deal: d.key, contact: d.seller, date, channel: r.next() < 0.7 ? "whatsapp" : "email", content });
    }
  });
}

/**
 * The dates around each listing (B6): valuation and intake, preparation (photographer, measuring, floor plan,
 * energy label, questionnaire, sign, Funda), sale (open house, bid deadline), settlement and aftercare. No random
 * numbers, so adding this does not change any other data. Everything follows from the deal's own dates:
 * preparation lies before going live, nothing about the sale happens before it, aftercare only after the transfer.
 */
function addPlanning(data: SeedData, today: ISODate) {
  const workday = (d: ISODate, dir: 1 | -1): ISODate => { let x = d; while (isNonWorkingDay(parseISO(x))) x = addDays(x, dir); return x; };
  const SLOTS = ["09:00", "10:30", "13:00", "14:30", "16:00"];
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let seq = 0;
  /** Puts an appointment on the first free slot of that agent on or before (dir -1) or after (dir 1) the date. */
  const place = (deal: SeedDeal | null, agent: string, contact: string | null, type: SeedAppointment["type"], date: ISODate, dir: 1 | -1, minutes: number, location: string | null, preferred = 0) => {
    let day = workday(date, dir);
    for (let guard = 0; guard < 30; guard++) {
      const taken = data.appointments.filter((a) => a.agent === agent && a.date === day);
      for (let k = 0; k < SLOTS.length; k++) {
        const start = SLOTS[(k + preferred) % SLOTS.length]!;
        if (!taken.some((a) => mins(start) < mins(a.end) && mins(a.start) < mins(start) + minutes)) {
          data.appointments.push({ key: `ap${++seq}`, deal: deal?.key ?? null, contact, agent, type, date: day, start, end: hhmm(mins(start) + minutes), location, status: day < today ? "gedaan" : "gepland" });
          return day;
        }
      }
      day = workday(addDays(day, dir), dir);
    }
    throw new Error("No free slot for an appointment");
  };
  const pm = (deal: string, type: MilestoneType, due: ISODate) => {
    const done = due < today;
    data.milestones.push({ deal, type, due_date: due, extended_until: null, status: done ? "vervuld" : "open", done_at: done ? due : null, evidence_kind: done ? "datum" : null, evidence_ref: done ? "Datum vastgelegd in dossier" : null });
  };
  const hash = (k: string) => Array.from(k).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

  // Inspection and key hand-over come first: they are tied to the transfer date and must not be pushed to another day.
  for (const d of data.deals) {
    if (d.kind !== "koop" || !d.transfer_date || !d.koopakte_date || !d.live_date) continue;
    const where = `${d.address}, ${d.city}`;
    place(d, d.agent, d.buyer, "inspectie", previousWorkingDay(d.transfer_date), -1, 60, where, 0);
    place(d, d.agent, d.buyer, "sleuteloverdracht", d.transfer_date, 1, 30, where, 4);
  }
  data.deals.forEach((d, i) => {
    const place0 = `${d.address}, ${d.city}`;
    if (!d.live_date) {
      // A lead: valued, not yet signed. A callback is planned.
      place(d, d.agent, d.seller, "waardebepaling", addDays(d.created_at, -2), -1, 60, place0, i);
      place(d, d.agent, d.seller, "terugbelafspraak", addDays(today, 1 + (i % 3)), 1, 15, null, i + 1);
      return;
    }
    const live = d.live_date, created = d.created_at;
    const onOrAfterCreated = (k: number) => (addDays(live, -k) < created ? created : addDays(live, -k));
    // Acquisition
    place(d, d.agent, d.seller, "waardebepaling", addDays(created, -3), -1, 60, place0, i);
    place(d, d.agent, d.seller, "intakegesprek", created, -1, 45, place0, i + 2);
    pm(d.key, "opdracht_getekend", created);
    pm(d.key, "opdracht_einde", addDays(created, 183));
    // Preparation, all before the listing goes live
    pm(d.key, "vragenlijst_retour", onOrAfterCreated(3));
    pm(d.key, "lijst_van_zaken_retour", onOrAfterCreated(3));
    place(d, d.agent, d.seller, "meting", workday(onOrAfterCreated(3), -1), -1, 60, place0, i + 1);
    place(d, d.agent, d.seller, "energielabel_opname", workday(onOrAfterCreated(3), -1), -1, 45, place0, i + 3);
    pm(d.key, "energielabel_aanvragen", onOrAfterCreated(3));
    // Every sixth home with a transfer date has a label that runs out before the transfer: the agenda warns.
    pm(d.key, "energielabel_geldig_tot", d.transfer_date && hash(d.key) % 6 === 0 ? addDays(d.transfer_date, -20) : addDays(live, 3650 - 400));
    place(d, d.agent, d.seller, "fotograaf", workday(addDays(live, -2), -1), -1, 90, place0, i);
    pm(d.key, "plattegrond_klaar", workday(addDays(live, -1), -1));
    pm(d.key, "bord_plaatsen", workday(addDays(live, -1), -1));
    pm(d.key, "live_funda", live);
    // Sale
    if (d.stage === "bezichtiging" && i % 4 === 0 && addDays(live, 14) <= today) {
      let sat = addDays(today, 1);
      while (parseISO(sat).getUTCDay() !== 6) sat = addDays(sat, 1);
      data.appointments.push({ key: `ap${++seq}`, deal: d.key, contact: null, agent: d.agent, type: "open_huis", date: sat, start: "14:00", end: "16:00", location: place0, status: "gepland" });
    }
    if (d.stage === "bod" && i % 3 === 0) pm(d.key, "bieddeadline", workday(addDays(today, 3), 1));
    // Settlement and aftercare (sold koop deals)
    const tr = d.transfer_date;
    if (d.kind === "koop" && tr && d.koopakte_date) {
      pm(d.key, "concept_akte", workday(addDays(tr, -14), -1));
      pm(d.key, "nota_afrekening", workday(addDays(tr, -5), -1));
      const keuring = data.milestones.find((m) => m.deal === d.key && m.type === "voorwaarde_bouwkundige_keuring")?.due_date;
      if (keuring) place(d, d.agent, d.buyer, "bouwkundige_keuring", addDays(keuring, -2), -1, 90, place0, 2);
      if (["financiering", "overdracht", "gesloten"].includes(d.stage)) place(d, d.agent, d.buyer, "taxatie", addDays(d.koopakte_date, 14), -1, 60, place0, 3);
      pm(d.key, "bord_ophalen", workday(addDays(tr, 1), 1));
      pm(d.key, "reviewverzoek", workday(addDays(tr, 3), 1));
    }
    // Rentals: lease start and end (the transfer date of a rented-out home is the start of the lease)
    if (d.kind === "huur" && d.stage === "gesloten" && tr) {
      pm(d.key, "huur_ingang", tr);
      pm(d.key, "huur_einde", addDays(tr, 365));
    }
  });
}
