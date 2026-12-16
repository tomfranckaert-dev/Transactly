/**
 * Fictional demo data, built without touching a database. Used by scripts/seed-demo.ts (nightly reset),
 * by the invariant tests and by the local screenshot mock. All names, addresses and companies are invented.
 * Random numbers use a fixed seed, so every build gives the same data (dates are relative to `now`).
 */
import type { DealStage } from "@/types/database";

export const DEMO_STAGE_ORDER: DealStage[] = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

// 26 deals across every stage
const STAGE_PLAN: DealStage[] = [
  ...Array<DealStage>(4).fill("lead"), ...Array<DealStage>(4).fill("bezichtiging"), ...Array<DealStage>(3).fill("bod"),
  ...Array<DealStage>(3).fill("koopakte"), ...Array<DealStage>(3).fill("voorwaarden"), ...Array<DealStage>(2).fill("financiering"),
  ...Array<DealStage>(3).fill("overdracht"), ...Array<DealStage>(4).fill("gesloten"),
];

const STREETS = ["Wilgenhof", "Kruidentuin", "Bloemlaan", "Zeilmakerspad", "Boerhaavestraat", "Windroos", "Hazelaarsweg", "Meidoornlaan", "Tulpenstraat", "Kastanjepad", "Reigerlaan", "Havikstraat"];
const CITIES = [
  { name: "Utrecht", postcode: "3511", lat: 52.0907, lng: 5.1214 }, { name: "Breda", postcode: "4811", lat: 51.5719, lng: 4.7683 },
  { name: "Zwolle", postcode: "8011", lat: 52.5168, lng: 6.083 }, { name: "Arnhem", postcode: "6811", lat: 51.9851, lng: 5.8987 },
  { name: "Haarlem", postcode: "2011", lat: 52.3874, lng: 4.6462 }, { name: "Eindhoven", postcode: "5611", lat: 51.4416, lng: 5.4697 },
  { name: "Groningen", postcode: "9711", lat: 53.2194, lng: 6.5665 }, { name: "Amersfoort", postcode: "3811", lat: 52.1561, lng: 5.3878 },
];
const TYPES = ["appartement", "eengezinswoning", "bovenwoning", "vrijstaande woning", "twee-onder-een-kapwoning", "hoekwoning", "tussenwoning"];
const FIRST = ["Anouk", "Bram", "Carlijn", "Daan", "Esmee", "Floris", "Gwen", "Hidde", "Iris", "Joris", "Kyra", "Luuk", "Maud", "Niels", "Olivier", "Puck", "Rutger", "Saar", "Teun", "Vera"];
const LAST = ["Aalbers", "Bergsma", "Cornelissen", "De Rooij", "Evers", "Fontein", "Gerritsen", "Hoekstra", "Ilbrink", "Jongbloed", "Kuipers", "Lammers", "Mensink", "Nijboer", "Oosterhuis", "Pothoven", "Quist", "Rademaker", "Smeets", "Tuinman"];
const NOTARIES = ["Notariaat Wilgenhof", "Notariskantoor Zeilmaker & Partners", "Notaris Boerhaave", "Notariaat De Windroos"];
const DOC_TYPES = ["Energielabel", "Foto's", "Plattegrond", "Opdracht tot dienstverlening", "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst", "Getekend koopovereenkomst", "Wwft verificatie", "Hypotheekakte", "Transportakte"];
const FEEDBACK = ["Ruim en licht, past bij het budget.", "Mooie tuin, keuken aan de kleine kant.", "Prima staat van onderhoud, ligging is ideaal.", "Twijfel over de parkeermogelijkheden."];

export type DemoContact = { id: string; owner_id: string; name: string; email: string; phone: string; type: "buyer" | "seller"; partner_name: string | null; partner_email: string | null; partner_phone: string | null; created_at: string };
export type DemoDeal = {
  id: string; owner_id: string; title: string; address: string; postcode: string; city: string; property_type: string; stage: DealStage;
  asking_price: number; agreed_price: number | null; surface: number; rooms: number; seller_id: string; buyer_id: string | null;
  notary_name: string | null; transfer_date: string | null; notes: null; lat: number; lng: number; company: string; value: null;
  contact_name: null; contact_email: null; created_at: string;
};
export type DemoDocument = { id: string; owner_id: string; deal_id: string; name: string; type: string; signed: boolean; created_at: string };
export type DemoViewing = { id: string; deal_id: string; contact_id: string | null; scheduled_at: string; status: "afgerond" | "gepland"; feedback: string | null; rating: number | null; source: "funda" | "eigen"; created_at: string };
export type DemoBid = { id: string; deal_id: string; owner_id: string; amount: number; created_at: string };
export type DemoFundaStat = { id: string; deal_id: string; export_date: string; shown: number; viewed: number; saved: number; source: "demo"; created_by: string; created_at: string };

export type DemoData = {
  agent: { id: string; email: string; name: string; office_name: string };
  contacts: DemoContact[];
  deals: DemoDeal[];
  documents: DemoDocument[];
  viewings: DemoViewing[];
  bids: DemoBid[];
  fundaStats: DemoFundaStat[];
};

function makeRng(seed: number) {
  let state = seed;
  const rnd = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  return { rnd, int, pick };
}

/** Deterministic UUID-shaped ids, so tests and the mock are stable. The seed script passes crypto.randomUUID. */
export function sequentialUuid(prefix = 0) {
  let n = 0;
  return () => {
    n++;
    const hex = (prefix * 1_000_000 + n).toString(16).padStart(12, "0");
    return `00000000-0000-4000-8000-${hex}`;
  };
}

const isoDate = (d: Date) => d.toISOString().split("T")[0]!;

/** Splits `total` over `weights` (largest remainder), so the parts add up exactly. */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) out[order[k]![1]]!++;
  return out;
}

export function buildDemoData(opts: { ownerId: string; email: string; now?: Date; uuid?: () => string }): DemoData {
  const { ownerId, email } = opts;
  const now = opts.now ?? new Date();
  const uuid = opts.uuid ?? sequentialUuid();
  const { rnd, int, pick } = makeRng(20240601);
  const daysFromToday = (n: number) => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
  const phone = () => `+31 6 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`;
  const fullName = () => `${pick(FIRST)} ${pick(LAST)}`;

  const data: DemoData = {
    agent: { id: ownerId, email, name: "Demo Makelaar", office_name: "Voorbeeld Makelaars (demo)" },
    contacts: [], deals: [], documents: [], viewings: [], bids: [], fundaStats: [],
  };

  STAGE_PLAN.forEach((stage, count) => {
    const idx = DEMO_STAGE_ORDER.indexOf(stage);
    const city = pick(CITIES);
    const street = pick(STREETS);
    const number = int(1, 120);
    const asking = pick([229000, 259000, 289000, 319000, 349000, 379000, 415000, 449000, 489000, 535000, 585000]);
    const agreed = idx >= DEMO_STAGE_ORDER.indexOf("bod") ? Math.round((asking * (0.95 + rnd() * 0.07)) / 1000) * 1000 : null;
    // Closed deals sit in the past (spread over ~11 months) so statistics have history; open deals are recent.
    const createdDaysAgo = stage === "gesloten" ? int(60, 330) : int(2, 120);
    const transfer = stage === "gesloten" ? daysFromToday(-int(5, createdDaysAgo - 20)) : stage === "overdracht" ? daysFromToday(int(3, 30)) : idx >= DEMO_STAGE_ORDER.indexOf("voorwaarden") ? daysFromToday(int(30, 90)) : null;
    const createdAt = daysFromToday(-createdDaysAgo);

    const seller: DemoContact = { id: uuid(), owner_id: ownerId, name: fullName(), email: `verkoper${count}@example.invalid`, phone: phone(), type: "seller", partner_name: null, partner_email: null, partner_phone: null, created_at: createdAt.toISOString() };
    data.contacts.push(seller);
    let buyerId: string | null = null;
    if (idx >= DEMO_STAGE_ORDER.indexOf("bezichtiging")) {
      const couple = rnd() < 0.3;
      const buyer: DemoContact = {
        id: uuid(), owner_id: ownerId, name: fullName(), email: `koper${count}@example.invalid`, phone: phone(), type: "buyer",
        partner_name: couple ? fullName() : null, partner_email: couple ? `partner${count}@example.invalid` : null, partner_phone: couple ? phone() : null,
        created_at: createdAt.toISOString(),
      };
      data.contacts.push(buyer);
      buyerId = buyer.id;
    }

    const dealId = uuid();
    data.deals.push({
      id: dealId, owner_id: ownerId, title: `${street} ${number}, ${city.name}`, address: `${street} ${number}`,
      postcode: `${city.postcode} ${String.fromCharCode(65 + int(0, 25))}${String.fromCharCode(65 + int(0, 25))}`, city: city.name,
      property_type: pick(TYPES), stage, asking_price: asking, agreed_price: agreed, surface: int(62, 240), rooms: int(2, 7),
      seller_id: seller.id, buyer_id: buyerId, notary_name: idx >= DEMO_STAGE_ORDER.indexOf("koopakte") ? pick(NOTARIES) : null,
      transfer_date: transfer ? isoDate(transfer) : null, notes: null,
      lat: +(city.lat + (rnd() - 0.5) * 0.04).toFixed(5), lng: +(city.lng + (rnd() - 0.5) * 0.06).toFixed(5), company: "", value: null, contact_name: null, contact_email: null,
      created_at: createdAt.toISOString(),
    });

    // Dossier: documents expected for the stage; most received, some signed.
    const docCount = Math.min(DOC_TYPES.length, (4 + Math.max(0, idx - 1) * 1.4) | 0);
    for (const type of DOC_TYPES.slice(0, docCount)) {
      data.documents.push({ id: uuid(), owner_id: ownerId, deal_id: dealId, name: `${type}.pdf`, type, signed: idx >= 3 && rnd() < 0.5, created_at: createdAt.toISOString() });
    }

    // Viewings (from Funda viewing requests) for deals past the lead stage. Deals in the "bezichtiging"
    // stage also get one viewing later today, so the "today" panel on the pipeline page is never empty.
    const dealViewings: DemoViewing[] = [];
    if (idx >= 1) {
      const at = (daysAgo: number) => { const d = daysFromToday(-Math.min(daysAgo, createdDaysAgo - 1)); d.setHours(int(9, 17), pick([0, 30]), 0, 0); return d.toISOString(); };
      const n = int(1, 3);
      for (let i = 0; i < n; i++) {
        const when = at(int(1, 60));
        dealViewings.push({ id: uuid(), deal_id: dealId, contact_id: buyerId, scheduled_at: when, status: "afgerond", feedback: pick(FEEDBACK), rating: int(2, 5), source: "funda", created_at: when });
      }
      if (stage === "bezichtiging") {
        const later = new Date(now); later.setHours(Math.min(20, Math.max(later.getHours() + 1, 10)), 30, 0, 0);
        dealViewings.push({ id: uuid(), deal_id: dealId, contact_id: buyerId, scheduled_at: later.toISOString(), status: "gepland", feedback: null, rating: null, source: "funda", created_at: now.toISOString() });
      }
      data.viewings.push(...dealViewings);
    }

    // Bids: every deal from "bod" onwards has at least one; never more bids than completed viewings.
    const completed = dealViewings.filter((v) => v.status === "afgerond").length;
    if (idx >= DEMO_STAGE_ORDER.indexOf("bod")) {
      const nBids = int(1, Math.max(1, completed));
      for (let i = 0; i < nBids; i++) {
        const last = i === nBids - 1;
        const amount = last && agreed ? agreed : Math.round((asking * (0.9 + rnd() * 0.06)) / 1000) * 1000;
        data.bids.push({ id: uuid(), deal_id: dealId, owner_id: ownerId, amount, created_at: daysFromToday(-Math.max(1, createdDaysAgo - 10 - i)).toISOString() });
      }
    }

    // Funda statistics: one row per day online, labelled "demo". Leads are not online yet.
    // Totals are drawn first so the ratios are exact: viewed 11–17% of shown, saved 4,5–6,5% of viewed.
    if (idx >= 1) {
      const days = stage === "gesloten" ? int(21, 45) : Math.max(3, Math.min(createdDaysAgo, 42));
      const firstDay = stage === "gesloten" ? -createdDaysAgo + 1 : -days + 1;
      const daily = Array.from({ length: days }, (_, d) => Math.round(int(380, 1100) * (1 - (0.5 * d) / days)));
      const shownTotal = daily.reduce((a, b) => a + b, 0);
      const viewedTotal = Math.round(shownTotal * (0.11 + rnd() * 0.06));
      let savedTotal = Math.round(viewedTotal * (0.045 + rnd() * 0.02));
      savedTotal = Math.max(savedTotal, dealViewings.length); // requests can never exceed saves
      const viewed = distribute(viewedTotal, daily);
      const saved = distribute(savedTotal, viewed);
      for (let d = 0; d < days; d++) {
        data.fundaStats.push({
          id: uuid(), deal_id: dealId, export_date: isoDate(daysFromToday(firstDay + d)), shown: daily[d]!, viewed: viewed[d]!, saved: saved[d]!,
          source: "demo", created_by: ownerId, created_at: now.toISOString(),
        });
      }
    }
  });

  return data;
}
