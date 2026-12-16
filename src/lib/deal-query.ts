/**
 * The one deal query behind every KPI screen (Overzicht, Pipeline, Kantoor, Statistieken).
 * Selecting only columns that exist keeps PostgREST from failing the whole query, which is what
 * made Statistieken show "Nog geen deals": it asked for deals.updated_at, a column deals does not have.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Deal } from "@/types/database";

export const DASHBOARD_DEAL_COLUMNS =
  "id, stage, address, title, city, agreed_price, asking_price, value, transfer_date, created_at, koopakte_date, waarborgsom_deadline, waarborgsom_received, notary_date";

export type DashboardDeal = Pick<Deal, "id" | "stage" | "address" | "title" | "city" | "agreed_price" | "asking_price" | "value" | "transfer_date" | "created_at" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date">;

/** Deals of one agent, newest first. Throws on a query error instead of showing an empty portfolio. */
export async function loadOwnDeals(supabase: SupabaseClient, ownerId: string): Promise<DashboardDeal[]> {
  const { data, error } = await supabase
    .from("deals")
    .select(DASHBOARD_DEAL_COLUMNS)
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Deals laden mislukt: ${error.message}`);
  return (data ?? []) as unknown as DashboardDeal[];
}
