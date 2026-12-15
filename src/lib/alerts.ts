/**
 * "Vandaag doen": at most ONE alert per deal (the most important one), ranked across deals by
 *   1. deadline  (nearest first; deals without a deadline come after those with one),
 *   2. money     (courtage at stake, highest first),
 *   3. days idle (longest first).
 * The same function feeds the Pipeline page and the Overview page, so they always agree.
 */
import type { Deal } from "@/types/database";
import { daysBetween, type ISODate } from "./dates";
import { courtageOf, isActive } from "./metrics";
import type { DeadlineItem } from "./deadlines";

export type AlertKind = "deadline" | "missing" | "idle";
export type AlertSection = "voorwaarden" | "overdracht" | "whatsapp" | "documenten" | "";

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

type AlertDeal = Pick<Deal, "id" | "stage" | "address" | "title" | "city" | "agreed_price" | "transfer_date" | "created_at">;

const SECTION_BY_KIND: Record<DeadlineItem["kind"], AlertSection> = {
  voorwaarde: "voorwaarden", bedenktijd: "voorwaarden", waarborgsom: "documenten", notaris: "overdracht", overdracht: "overdracht",
};

function whenText(i: DeadlineItem): string {
  if (i.workingDaysLeft < 0) return `${Math.abs(i.calendarDaysLeft)} dag${Math.abs(i.calendarDaysLeft) === 1 ? "" : "en"} te laat`;
  if (i.calendarDaysLeft === 0) return "vandaag";
  if (i.calendarDaysLeft === 1) return "morgen";
  return `over ${i.calendarDaysLeft} dagen (${i.workingDaysLeft} werkdagen)`;
}

/** Candidate alerts of one deal, most important first: deadline, then a missing key date, then idle. */
function candidates(deal: AlertDeal, items: DeadlineItem[], lastActivity: ISODate, today: ISODate): Alert[] {
  const label = [deal.address ?? deal.title, deal.city].filter(Boolean).join(", ");
  const base = { dealId: deal.id, dealLabel: label, courtage: courtageOf(deal), daysIdle: Math.max(0, daysBetween(lastActivity, today)) };
  const out: Alert[] = [];

  // Only deadlines inside the reminder window (or late) are alerts; far-away dates are not noise.
  const near = items.filter((i) => i.dealId === deal.id && i.level !== "later").sort((a, b) => a.workingDaysLeft - b.workingDaysLeft);
  if (near[0]) {
    const i = near[0];
    out.push({ ...base, kind: "deadline", title: `${i.label}: ${whenText(i)}`, subtitle: i.derived ? "Datum afgeleid uit de koopakte (standaardregel)" : `Deadline ${i.date}`,
      cta: i.kind === "voorwaarde" ? "Voorwaarden bekijken" : "Deal openen", section: SECTION_BY_KIND[i.kind], workingDaysLeft: i.workingDaysLeft });
  }

  if (deal.stage === "overdracht" && !deal.transfer_date) {
    out.push({ ...base, kind: "missing", title: "Overdrachtsdatum ontbreekt", subtitle: "Stel de datum in zodat de notaris geïnformeerd kan worden", cta: "Datum instellen", section: "overdracht", workingDaysLeft: null });
  }

  if (base.daysIdle > IDLE_AFTER_DAYS) {
    out.push({ ...base, kind: "idle", title: `Geen activiteit sinds ${base.daysIdle} dagen`, subtitle: "Neem contact op met koper of verkoper", cta: "Bericht opstellen", section: "whatsapp", workingDaysLeft: null });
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
export function buildAlerts(deals: AlertDeal[], items: DeadlineItem[], lastActivity: Record<string, string>, today: ISODate): Alert[] {
  const perDeal: Alert[] = [];
  for (const deal of deals.filter(isActive)) {
    const first = candidates(deal, items, (lastActivity[deal.id] ?? deal.created_at).slice(0, 10), today)[0];
    if (first) perDeal.push(first);
  }
  return perDeal.sort(compareAlerts);
}

export const splitTodo = (alerts: Alert[], limit: number = TODO_LIMIT) => ({ top: alerts.slice(0, limit), rest: alerts.slice(limit) });
