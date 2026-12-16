/**
 * Bid log of a deal: newest first, with the gap to the asking price. Pure, so the deal page,
 * the alerts and the seller report show the same numbers.
 */
import type { BidStatus } from "@/types/database";

export interface BidRow { id: string; amount: number; status: BidStatus; created_at: string; counter_amount: number | null; bidder_contact_id: string | null; conditions?: string[] | null }

export const BID_STATUS_LABEL: Record<BidStatus, string> = {
  uitgebracht: "Open", tegenbod: "Tegenbod", afgewezen: "Afgewezen", geaccepteerd: "Geaccepteerd", ingetrokken: "Ingetrokken",
};

export interface BidSummary { count: number; highest: number | null; open: number; accepted: BidRow | null; gapToAsking: number | null; sorted: BidRow[] }

export function summarizeBids(bids: BidRow[], askingPrice: number | null): BidSummary {
  const sorted = [...bids].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const live = bids.filter((b) => b.status !== "ingetrokken");
  const highest = live.length ? Math.max(...live.map((b) => b.amount)) : null;
  return {
    count: bids.length,
    highest,
    open: bids.filter((b) => b.status === "uitgebracht" || b.status === "tegenbod").length,
    accepted: bids.find((b) => b.status === "geaccepteerd") ?? null,
    gapToAsking: highest != null && askingPrice ? (highest - askingPrice) / askingPrice : null,
    sorted,
  };
}
