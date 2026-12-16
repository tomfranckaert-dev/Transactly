/**
 * Loads what the dashboards need besides the deals themselves (conditions and last activity per deal)
 * and derives deadlines, alerts and metrics from it. Pipeline, Overview and Kantoor all go through
 * `buildDashboard`, so they cannot disagree.
 */
import { loadConditions } from "./condition-store";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Condition, Deal } from "@/types/database";
import { buildAlerts, type Alert } from "./alerts";
import type { ISODate } from "./dates";
import { deadlineItems, type DeadlineItem } from "./deadlines";
import { computeMetrics, type Metrics } from "./metrics";

export interface DashboardExtras {
  conditions: Condition[];
  /** Latest message time per deal id. */
  lastActivity: Record<string, string>;
}

/** RLS scopes both queries to the signed-in agent's own deals. */
export async function loadDashboardExtras(supabase: SupabaseClient): Promise<DashboardExtras> {
  const [conditions, { data: messages }] = await Promise.all([
    loadConditions(supabase).catch(() => [] as Condition[]),
    supabase.from("messages").select("deal_id, created_at").order("created_at", { ascending: false }).limit(1000),
  ]);
  const lastActivity: Record<string, string> = {};
  for (const m of (messages ?? []) as { deal_id: string | null; created_at: string }[]) {
    if (m.deal_id && !lastActivity[m.deal_id]) lastActivity[m.deal_id] = m.created_at; // newest first
  }
  return { conditions, lastActivity };
}

type DashDeal = Pick<Deal, "id" | "stage" | "address" | "title" | "city" | "agreed_price" | "asking_price" | "value" | "transfer_date" | "created_at" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date">;

export interface Dashboard {
  deadlines: DeadlineItem[];
  alerts: Alert[];
  metrics: Metrics;
}

export function buildDashboard(deals: DashDeal[], extras: DashboardExtras, today: ISODate): Dashboard {
  const deadlines = deadlineItems(deals, extras.conditions, today);
  return {
    deadlines,
    alerts: buildAlerts(deals, deadlines, extras.lastActivity, today),
    metrics: computeMetrics(deals, deadlines, today),
  };
}
