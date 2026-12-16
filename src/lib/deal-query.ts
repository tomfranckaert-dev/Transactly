/**
 * The one deal query behind every KPI screen (Overzicht, Pipeline, Kantoor, Statistieken).
 * It selects `*` on purpose: naming a column the live database does not have (yet) makes PostgREST fail
 * the whole query. That is what made Statistieken show "Nog geen deals": it asked for deals.updated_at.
 * The v2 columns (koopakte_date, transaction_type, ...) arrive with migrations that are not applied yet;
 * until then they are simply undefined and metrics.ts treats them as empty / koop.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Deal } from "@/types/database";

/** The columns the KPI screens read. Documentation and test input; the query itself selects `*`. */
export const DASHBOARD_DEAL_COLUMNS =
  "id, stage, address, title, city, agreed_price, asking_price, value, transfer_date, created_at, koopakte_date, waarborgsom_deadline, waarborgsom_received, notary_date, transaction_type, agent_id, seller_id, buyer_id";

export type DashboardDeal = Pick<Deal, "id" | "stage" | "address" | "title" | "city" | "agreed_price" | "asking_price" | "value" | "transfer_date" | "created_at" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date" | "transaction_type" | "agent_id" | "seller_id" | "buyer_id">;

/** Deals of one agent, newest first. Throws on a query error instead of showing an empty portfolio. */
export async function loadOwnDeals(supabase: SupabaseClient, ownerId: string): Promise<DashboardDeal[]> {
  const { data, error } = await supabase
    .from("deals")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Deals laden mislukt: ${error.message}`);
  return (data ?? []) as unknown as DashboardDeal[];
}
