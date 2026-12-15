/**
 * One metrics layer for the whole app (Pipeline, Overzicht, Kantoor, digest).
 * Every number on a dashboard comes from here, so two screens can never disagree.
 * Definitions are in docs/data-dictionary.md. Pure functions: pass `today` in, no clock inside.
 */
import type { Deal } from "@/types/database";
import { isUrgent, type DeadlineItem } from "./deadlines";
import type { ISODate } from "./dates";

/** Assumption: courtage = 1.5% of the agreed price (excl. VAT). Not read from a contract. */
export const COURTAGE_RATE = 0.015;

type MetricDeal = Pick<Deal, "stage" | "agreed_price" | "asking_price" | "value" | "transfer_date" | "created_at">;

/** Best known price of a deal: agreed price, else asking price, else the legacy `value` field, else 0. */
export const dealPrice = (d: Pick<Deal, "agreed_price" | "asking_price" | "value">): number => d.agreed_price ?? d.asking_price ?? d.value ?? 0;

export const isActive = (d: Pick<Deal, "stage">): boolean => d.stage !== "gesloten";

/** A deal counts as closed on its transfer date; without one, on the day it was created. */
export const closedDate = (d: Pick<Deal, "transfer_date" | "created_at">): ISODate => (d.transfer_date ?? d.created_at).slice(0, 10);

export const courtageOf = (d: Pick<Deal, "agreed_price">): number => (d.agreed_price ?? 0) * COURTAGE_RATE;

export interface Metrics {
  /** Deals that are not closed. */
  activeDeals: number;
  /** Sum of the best known price of active deals. */
  pipelineValue: number;
  /** Closed deals whose closing date lies in the current calendar year. */
  closedThisYear: number;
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
  const thisMonth = active.filter((d) => d.agreed_price != null && d.transfer_date?.slice(0, 7) === month);
  return {
    activeDeals: active.length,
    pipelineValue: active.reduce((s, d) => s + dealPrice(d), 0),
    closedThisYear: deals.filter((d) => d.stage === "gesloten" && closedDate(d).slice(0, 4) === year).length,
    courtageExpectedThisMonth: thisMonth.reduce((s, d) => s + courtageOf(d), 0),
    dealsTransferringThisMonth: thisMonth.length,
    urgentDeadlines: deadlines.filter(isUrgent).length,
  };
}
