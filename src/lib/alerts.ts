/**
 * "Vandaag doen": at most ONE alert per deal (the most important one), ranked across deals by
 *   1. deadline  (nearest first; deals without a deadline come after those with one),
 *   2. money     (courtage at stake, highest first),
 *   3. days idle (longest first).
 * The same function feeds the Pipeline page and the Overview page, so they always agree.
 */
import type { Deal } from "@/types/database";
import { addDays, daysBetween, type ISODate } from "./dates";
import { dayDate, euro } from "./format";
import { courtageOf, isActive } from "./metrics";
import type { DeadlineItem } from "./deadlines";

export type AlertKind = "deadline" | "bod" | "missing" | "wwft" | "feedback" | "afspraak" | "verkoper" | "idle";
export type AlertSection = "voorwaarden" | "overdracht" | "whatsapp" | "documenten" | "biedingen" | "bezichtigingen" | "wwft" | "";

/** What the alerts know about a deal besides the deal row. All optional: without it only deadlines and idle show. */
export interface AlertContext {
  bids?: { deal_id: string; amount: number; status: string; created_at: string; bidder?: string | null }[];
  /** scheduled_at is a timestamp; `date`/`time` are its local (Amsterdam) parts. */
  viewings?: { deal_id: string; date: ISODate; time: string; feedback: string | null; status: string | null; visitor?: string | null }[];
  /** Deal ids whose buyer and seller both have a complete Wwft entry. */
  wwftComplete?: Set<string>;
  /** Last message to the seller per deal id (ISO date or timestamp). */
  sellerContact?: Record<string, string>;
  sellerName?: Record<string, string>;
}

export const SELLER_QUIET_AFTER_DAYS = 10;
const LISTED = ["bezichtiging", "bod"];
const SOLD = ["koopakte", "voorwaarden", "financiering", "overdracht"];

/** The usual next step when nothing else is pressing, per stage. */
const IDLE_ACTION: Record<string, { title: string; cta: string; section: AlertSection }> = {
  lead: { title: "Opdracht afronden en woning online zetten", cta: "Deal openen", section: "" },
  bezichtiging: { title: "Nieuwe bezichtigingen plannen", cta: "Bezichtigingen", section: "bezichtigingen" },
  bod: { title: "Onderhandeling opvolgen", cta: "Biedingen", section: "biedingen" },
  koopakte: { title: "Getekende koopakte en bedenktijd nalopen", cta: "Voorwaarden", section: "voorwaarden" },
  voorwaarden: { title: "Voortgang keuring en financiering navragen", cta: "Voorwaarden", section: "voorwaarden" },
  financiering: { title: "Financieringsstand navragen bij de koper", cta: "Voorwaarden", section: "voorwaarden" },
  overdracht: { title: "Afspraken met de notaris bevestigen", cta: "Overdracht", section: "overdracht" },
};

export interface Alert {
  dealId: string;
  dealLabel: string;
  kind: AlertKind;
  title: string;
  subtitle: string;
  cta: string;
  section: AlertSection;
  /** Working days until the deadline; null when the alert is not about a deadline. */
  workingDaysLeft: number | null;
  courtage: number;
  daysIdle: number;
}

export const IDLE_AFTER_DAYS = 7;
export const TODO_LIMIT = 5;

type AlertDeal = Pick<Deal, "id" | "stage" | "address" | "title" | "city" | "agreed_price" | "transfer_date" | "created_at"> & Partial<Pick<Deal, "asking_price" | "transaction_type">>;

const SECTION_BY_KIND: Record<DeadlineItem["kind"], AlertSection> = {
  voorwaarde: "voorwaarden", bedenktijd: "voorwaarden", waarborgsom: "documenten", notaris: "overdracht", overdracht: "overdracht",
};

function whenText(i: DeadlineItem): string {
  if (i.workingDaysLeft < 0) return `${Math.abs(i.calendarDaysLeft)} dag${Math.abs(i.calendarDaysLeft) === 1 ? "" : "en"} te laat`;
  if (i.calendarDaysLeft === 0) return "vandaag";
  if (i.calendarDaysLeft === 1) return "morgen";
  return `over ${i.calendarDaysLeft} dagen (${i.workingDaysLeft} werkdagen)`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Candidate alerts of one deal, most important first: deadline, open bid, missing transfer date,
 * Wwft before the sale goes further, missing viewing feedback, a viewing today or tomorrow,
 * seller not updated, and finally the usual next step for the stage when the deal has gone quiet.
 */
function candidates(deal: AlertDeal, items: DeadlineItem[], lastActivity: ISODate, today: ISODate, ctx: AlertContext = {}): Alert[] {
  const label = [deal.address ?? deal.title, deal.city].filter(Boolean).join(", ");
  const base = { dealId: deal.id, dealLabel: label, courtage: courtageOf(deal), daysIdle: Math.max(0, daysBetween(lastActivity, today)) };
  const out: Alert[] = [];

  // Only deadlines inside the reminder window (or late) are alerts; far-away dates are not noise.
  const near = items.filter((i) => i.dealId === deal.id && i.level !== "later").sort((a, b) => a.workingDaysLeft - b.workingDaysLeft);
  if (near[0]) {
    const i = near[0];
    out.push({ ...base, kind: "deadline", title: `${i.label}: ${whenText(i)}`, subtitle: i.derived ? `${dayDate(i.date)}, afgeleid uit de koopakte (standaardregel)` : `Deadline ${dayDate(i.date)}`,
      cta: i.kind === "voorwaarde" ? "Voorwaarden bekijken" : "Deal openen", section: SECTION_BY_KIND[i.kind], workingDaysLeft: i.workingDaysLeft });
  }

  const bids = (ctx.bids ?? []).filter((b) => b.deal_id === deal.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const open = bids[0] && (bids[0].status === "uitgebracht" || bids[0].status === "tegenbod") && !SOLD.includes(deal.stage) ? bids[0] : null;
  if (open) {
    const below = deal.asking_price ? Math.round((1 - open.amount / deal.asking_price) * 100) : null;
    out.push({ ...base, kind: "bod", title: `${open.status === "tegenbod" ? "Reactie op tegenbod" : "Bod"} van ${euro(open.amount)} ${open.status === "tegenbod" ? "opvolgen" : "beantwoorden"}`,
      subtitle: [open.bidder, `uitgebracht ${dayDate(open.created_at)}`, below != null && below > 0 ? `${below}% onder vraagprijs` : null].filter(Boolean).join(" · "),
      cta: "Bod bekijken", section: "biedingen", workingDaysLeft: null });
  }

  if (deal.stage === "overdracht" && !deal.transfer_date) {
    out.push({ ...base, kind: "missing", title: "Overdrachtsdatum ontbreekt", subtitle: "Stel de datum in zodat de notaris geïnformeerd kan worden", cta: "Datum instellen", section: "overdracht", workingDaysLeft: null });
  }

  if (ctx.wwftComplete && SOLD.includes(deal.stage) && deal.transaction_type !== "huur" && !ctx.wwftComplete.has(deal.id)) {
    out.push({ ...base, kind: "wwft", title: "Wwft-onderzoek koper en verkoper afronden", subtitle: "Verplicht cliëntenonderzoek voor beide partijen ontbreekt nog", cta: "Wwft openen", section: "wwft", workingDaysLeft: null });
  }

  const views = (ctx.viewings ?? []).filter((v) => v.deal_id === deal.id);
  const noFeedback = views.filter((v) => v.date < today && !v.feedback?.trim()).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (noFeedback[0]) {
    const last = noFeedback[0];
    out.push({ ...base, kind: "feedback", title: `Feedback vastleggen van ${plural(noFeedback.length, "bezichtiging", "bezichtigingen")}`,
      subtitle: `Laatste: ${dayDate(last.date)} ${last.time}${last.visitor ? `, ${last.visitor}` : ""}`, cta: "Bezichtigingen", section: "bezichtigingen", workingDaysLeft: null });
  }

  const tomorrow = addDays(today, 1);
  const soon = views.filter((v) => (v.date === today || v.date === tomorrow) && v.status !== "geannuleerd").sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1))[0];
  if (soon) {
    out.push({ ...base, kind: "afspraak", title: `Bezichtiging ${soon.date === today ? "vandaag" : "morgen"} om ${soon.time} voorbereiden`,
      subtitle: soon.visitor ? `Met ${soon.visitor}` : "Bezoeker nog niet bekend", cta: "Bezichtigingen", section: "bezichtigingen", workingDaysLeft: null });
  }

  const contact = ctx.sellerContact?.[deal.id];
  if (ctx.sellerContact && LISTED.includes(deal.stage)) {
    const since = contact ? daysBetween(contact.slice(0, 10), today) : daysBetween(deal.created_at.slice(0, 10), today);
    if (since > SELLER_QUIET_AFTER_DAYS) {
      const after = contact ? views.filter((v) => v.date > contact.slice(0, 10) && v.date < today).length : 0;
      const who = ctx.sellerName?.[deal.id] ?? "verkoper";
      out.push({ ...base, kind: "verkoper", title: after > 0 ? `${who} bijpraten over ${plural(after, "bezichtiging", "bezichtigingen")}` : `${who} een update sturen`,
        subtitle: contact ? `Laatste bericht ${dayDate(contact)}, ${since} dagen geleden` : "Nog geen bericht verstuurd", cta: "Bericht opstellen", section: "whatsapp", workingDaysLeft: null });
    }
  }

  if (base.daysIdle > IDLE_AFTER_DAYS) {
    const next = IDLE_ACTION[deal.stage] ?? { title: "Deal bijwerken", cta: "Deal openen", section: "" as AlertSection };
    out.push({ ...base, kind: "idle", title: next.title, subtitle: `Geen activiteit sinds ${base.daysIdle} dagen`, cta: next.cta, section: next.section, workingDaysLeft: null });
  }
  return out;
}

/** deadline → money → days idle. Alerts without a deadline sort after those with one. */
export function compareAlerts(a: Alert, b: Alert): number {
  const da = a.workingDaysLeft ?? Number.POSITIVE_INFINITY;
  const db = b.workingDaysLeft ?? Number.POSITIVE_INFINITY;
  if (da !== db) return da < db ? -1 : 1;
  if (a.courtage !== b.courtage) return b.courtage - a.courtage;
  return b.daysIdle - a.daysIdle;
}

/**
 * @param lastActivity latest activity per deal id (ISO date or timestamp); falls back to the creation date
 */
export function buildAlerts(deals: AlertDeal[], items: DeadlineItem[], lastActivity: Record<string, string>, today: ISODate, ctx: AlertContext = {}): Alert[] {
  const perDeal: Alert[] = [];
  for (const deal of deals.filter(isActive)) {
    const first = candidates(deal, items, (lastActivity[deal.id] ?? deal.created_at).slice(0, 10), today, ctx)[0];
    if (first) perDeal.push(first);
  }
  return perDeal.sort(compareAlerts);
}

export const splitTodo = (alerts: Alert[], limit: number = TODO_LIMIT) => ({ top: alerts.slice(0, limit), rest: alerts.slice(limit) });

