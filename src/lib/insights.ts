/**
 * Inzichten (L2): fixed rules over the agent's own data, in plain Dutch. No AI. Every insight links to the
 * records it is based on, so the agent can check it in one click.
 *
 * Rules
 *  - geen_bod:      a sale on the market (lead, bezichtiging or bod) for more than 90 days without any bid
 *  - prijs:         at least 5 viewers named the price as a minus in their feedback
 *  - feedback:      past viewings without feedback
 *  - verkoper:      seller of a listed house not contacted for more than 10 days
 *  - voorwaarde:    an open condition that expires within 2 working days
 */
import { addDays, daysBetween, workingDaysBetween, type ISODate } from "./dates";
import { dayDate } from "./format";
import { namesPriceAsMinus } from "./feedback";

export type InsightRule = "voorwaarde" | "geen_bod" | "prijs" | "verkoper" | "feedback";
export interface Evidence { label: string; href: string }
export interface Insight { id: string; rule: InsightRule; dealId: string; dealLabel: string; text: string; evidence: Evidence[] }

export const NO_BID_AFTER_DAYS = 90;
export const PRICE_MINUS_VIEWERS = 5;
export const SELLER_QUIET_DAYS = 10;
export const CONDITION_WORKING_DAYS = 2;

export const RULE_TITLE: Record<InsightRule, string> = {
  voorwaarde: "Voorwaarde verloopt binnen 2 werkdagen",
  geen_bod: "Langer dan 90 dagen zonder bod",
  prijs: "Prijs genoemd als minpunt",
  verkoper: "Verkoper niet gesproken",
  feedback: "Bezichtigingen zonder feedback",
};
const ORDER: InsightRule[] = ["voorwaarde", "geen_bod", "prijs", "verkoper", "feedback"];

export interface InsightInput {
  today: ISODate;
  deals: { id: string; stage: string; address: string | null; title: string | null; city: string | null; created_at: string; transaction_type?: string | null; seller_id?: string | null }[];
  viewings: { id: string; deal_id: string; date: ISODate; time: string; feedback: string | null }[];
  bids: { deal_id: string }[];
  /** Messages sent to a contact (any channel). */
  messages: { deal_id: string | null; contact_id: string | null; created_at: string }[];
  conditions: { id: string; deal_id: string; label: string; deadline: ISODate | null; extended_until: ISODate | null; status: string }[];
  contactName?: Record<string, string>;
}

const deal = (id: string) => `/dashboard/${id}`;
const section = (id: string, s: string) => `/dashboard/${id}?section=${s}`;
const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function buildInsights(input: InsightInput): Insight[] {
  const { today } = input;
  const out: Insight[] = [];
  const active = input.deals.filter((d) => d.stage !== "gesloten");
  const label = (d: InsightInput["deals"][number]) => [d.address ?? d.title, d.city].filter(Boolean).join(", ");

  for (const d of active) {
    const views = input.viewings.filter((v) => v.deal_id === d.id);
    const past = views.filter((v) => v.date < today);
    const sale = d.transaction_type !== "huur";
    const base = { dealId: d.id, dealLabel: label(d) };

    // Open condition within 2 working days (today counts as 0).
    for (const c of input.conditions.filter((x) => x.deal_id === d.id && (x.status === "open" || x.status === "verlengd"))) {
      const due = c.extended_until ?? c.deadline;
      if (!due || due < today) continue;
      const left = workingDaysBetween(today, due);
      if (left > CONDITION_WORKING_DAYS) continue;
      out.push({ ...base, id: `voorwaarde-${c.id}`, rule: "voorwaarde",
        text: `${c.label} verloopt ${due === today ? "vandaag" : due === addDays(today, 1) ? `morgen (${dayDate(due)})` : `${dayDate(due)}, over ${n(left, "werkdag", "werkdagen")}`}.`,
        evidence: [{ label: "Voorwaarden", href: section(d.id, "voorwaarden") }] });
    }

    // On the market for more than 90 days, no bid.
    const age = daysBetween(d.created_at.slice(0, 10), today);
    if (sale && ["lead", "bezichtiging", "bod"].includes(d.stage) && age > NO_BID_AFTER_DAYS && !input.bids.some((b) => b.deal_id === d.id)) {
      out.push({ ...base, id: `geen_bod-${d.id}`, rule: "geen_bod",
        text: `Staat ${age} dagen in de verkoop zonder één bod, na ${n(past.length, "bezichtiging", "bezichtigingen")}. Tijd om prijs en presentatie te bespreken.`,
        evidence: [{ label: "Bezichtigingen", href: section(d.id, "bezichtigingen") }, { label: "Verkopersrapport", href: `${deal(d.id)}/weekrapport` }] });
    }

    // Price named as a minus by at least 5 viewers.
    const priceMinus = past.filter((v) => namesPriceAsMinus(v.feedback));
    if (sale && priceMinus.length >= PRICE_MINUS_VIEWERS) {
      out.push({ ...base, id: `prijs-${d.id}`, rule: "prijs",
        text: `${priceMinus.length} van ${past.length} bezoekers noemen de prijs als minpunt.`,
        evidence: [{ label: "Feedback per bezichtiging", href: section(d.id, "bezichtigingen") }, { label: "Verkopersrapport", href: `${deal(d.id)}/weekrapport` }] });
    }

    // Seller of a listed house not contacted for more than 10 days.
    if (d.seller_id && ["bezichtiging", "bod"].includes(d.stage)) {
      const last = input.messages.filter((m) => m.deal_id === d.id && m.contact_id === d.seller_id).map((m) => m.created_at.slice(0, 10)).sort().pop();
      const since = daysBetween(last ?? d.created_at.slice(0, 10), today);
      if (since > SELLER_QUIET_DAYS) {
        const who = input.contactName?.[d.seller_id] ?? "De verkoper";
        out.push({ ...base, id: `verkoper-${d.id}`, rule: "verkoper",
          text: last ? `${who} heeft sinds ${dayDate(last)} niets van ons gehoord (${since} dagen).` : `${who} heeft nog geen bericht van ons gehad.`,
          evidence: [{ label: who === "De verkoper" ? "Verkoper" : who, href: section(d.id, "verkoper") }, { label: "Berichten", href: section(d.id, "whatsapp") }] });
      }
    }

    // Past viewings without feedback.
    const missing = past.filter((v) => !v.feedback?.trim());
    if (missing.length > 0) {
      const last = missing.map((v) => v.date).sort().pop()!;
      out.push({ ...base, id: `feedback-${d.id}`, rule: "feedback",
        text: `${n(missing.length, "bezichtiging", "bezichtigingen")} zonder feedback, de laatste op ${dayDate(last)}.`,
        evidence: [{ label: "Bezichtigingen", href: section(d.id, "bezichtigingen") }] });
    }
  }

  return out.sort((a, b) => ORDER.indexOf(a.rule) - ORDER.indexOf(b.rule) || a.dealLabel.localeCompare(b.dealLabel));
}

/** Insights grouped per rule, in a fixed order, for the dashboard panel. */
export function groupInsights(list: Insight[]): { rule: InsightRule; title: string; items: Insight[] }[] {
  return ORDER.map((rule) => ({ rule, title: RULE_TITLE[rule], items: list.filter((i) => i.rule === rule) })).filter((g) => g.items.length > 0);
}

