/**
 * One metrics layer for the whole app (Pipeline, Overzicht, Kantoor, digest).
 * Every number on a dashboard comes from here, so two screens can never disagree.
 * Definitions are in docs/data-dictionary.md. Pure functions: pass `today` in, no clock inside.
 */
import type { Deal } from "@/types/database";
import { isUrgent, type DeadlineItem } from "./deadlines";
import { daysBetween, addDays, type ISODate } from "./dates";

/** Assumption: courtage = 1.5% of the agreed price (excl. VAT). Not read from a contract. */
export const COURTAGE_RATE = 0.015;

export type MetricDeal = Pick<Deal, "stage" | "agreed_price" | "asking_price" | "value" | "transfer_date" | "created_at" | "koopakte_date" | "transaction_type">;

/** Columns every KPI needs. Pages that show KPIs select at least these (see deal-query.ts). */
export const METRIC_DEAL_COLUMNS = "id, stage, agreed_price, asking_price, value, transfer_date, created_at, koopakte_date, transaction_type";

/** Stages in which the house is sold (koopakte signed). */
export const SOLD_STAGES: readonly Deal["stage"][] = ["koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

/** Best known price of a deal: agreed price, else asking price, else the legacy `value` field, else 0. */
export const dealPrice = (d: Pick<Deal, "agreed_price" | "asking_price" | "value">): number => d.agreed_price ?? d.asking_price ?? d.value ?? 0;

/** Rentals carry a monthly rent, not a sale price: they count as deals but not in value, courtage or sales. */
export const isSale = (d: Pick<Deal, "transaction_type">): boolean => d.transaction_type !== "huur";

export const isActive = (d: Pick<Deal, "stage">): boolean => d.stage !== "gesloten";

/** A deal counts as closed on its transfer date; without one, on the day it was created. */
export const closedDate = (d: Pick<Deal, "transfer_date" | "created_at">): ISODate => (d.transfer_date ?? d.created_at).slice(0, 10);

/**
 * The day a deal was sold: its koopakte date. A closed deal without one falls back to its closing date.
 * A deal in a sold stage without any known date is not counted (null), rather than guessed.
 */
export const soldDate = (d: Pick<Deal, "stage" | "koopakte_date" | "transfer_date" | "created_at" | "transaction_type">): ISODate | null => {
  if (!isSale(d) || !SOLD_STAGES.includes(d.stage)) return null;
  if (d.koopakte_date) return d.koopakte_date.slice(0, 10);
  return d.stage === "gesloten" ? closedDate(d) : null;
};

export const quarterOf = (iso: ISODate): string => `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;

export const courtageOf = (d: Pick<Deal, "agreed_price">): number => (d.agreed_price ?? 0) * COURTAGE_RATE;

export interface Metrics {
  /** Deals that are not closed. */
  activeDeals: number;
  /** Sum of the best known price of active deals. */
  pipelineValue: number;
  /** Closed deals whose closing date lies in the current calendar year. */
  closedThisYear: number;
  /** Deals taken in (created_at) in the current calendar month. */
  newThisMonth: number;
  /** Courtage on deals closed this year (closing date as above). */
  courtageThisYear: number;
  /** Deals sold (koopakte date, see soldDate) in the current calendar quarter. */
  soldThisQuarter: number;
  /** Mean calendar days from intake (created_at) to sale, over sales in the last 365 days. Null without sales. */
  avgDaysToSale: number | null;
  /** Courtage on active deals with an agreed price whose transfer date falls in the current month. */
  courtageExpectedThisMonth: number;
  /** How many active deals that is. */
  dealsTransferringThisMonth: number;
  /** Open deadlines due within 7 calendar days or already late (see deadlines.ts). */
  urgentDeadlines: number;
}

export function computeMetrics(deals: MetricDeal[], deadlines: DeadlineItem[], today: ISODate): Metrics {
  const active = deals.filter(isActive);
  const year = today.slice(0, 4);
  const month = today.slice(0, 7);
  const closedYear = deals.filter((d) => d.stage === "gesloten" && closedDate(d).slice(0, 4) === year);
  const sold = deals.map((d) => ({ d, sold: soldDate(d) })).filter((x): x is { d: MetricDeal; sold: ISODate } => x.sold != null);
  const yearAgo = addDays(today, -365);
  const recent = sold.filter((x) => x.sold > yearAgo && x.sold <= today);
  const thisMonth = active.filter((d) => isSale(d) && d.agreed_price != null && d.transfer_date?.slice(0, 7) === month);
  return {
    activeDeals: active.length,
    pipelineValue: active.filter(isSale).reduce((s, d) => s + dealPrice(d), 0),
    closedThisYear: closedYear.length,
    newThisMonth: deals.filter((d) => d.created_at.slice(0, 7) === month).length,
    courtageThisYear: closedYear.filter(isSale).reduce((s, d) => s + courtageOf(d), 0),
    soldThisQuarter: sold.filter((x) => quarterOf(x.sold) === quarterOf(today)).length,
    avgDaysToSale: recent.length
      ? Math.round(recent.reduce((s, x) => s + daysBetween(x.d.created_at.slice(0, 10), x.sold), 0) / recent.length)
      : null,
    courtageExpectedThisMonth: thisMonth.reduce((s, d) => s + courtageOf(d), 0),
    dealsTransferringThisMonth: thisMonth.length,
    urgentDeadlines: deadlines.filter(isUrgent).length,
  };
}
