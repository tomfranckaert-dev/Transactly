/**
 * Loads what the dashboards need besides the deals themselves (conditions and last activity per deal)
 * and derives deadlines, alerts and metrics from it. Pipeline, Overview and Kantoor all go through
 * `buildDashboard`, so they cannot disagree.
 */
import { loadConditions } from "./condition-store";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Condition } from "@/types/database";
import { buildAlerts, type Alert, type AlertContext } from "./alerts";
import { buildInsights, type Insight } from "./insights";
import { localParts } from "./agenda";
import { conditionLabel } from "./deadlines";
import type { ISODate } from "./dates";
import { deadlineItems, type DeadlineItem } from "./deadlines";
import { computeMetrics, type Metrics } from "./metrics";
import type { DashboardDeal } from "./deal-query";

export interface ExtraViewing { id: string; deal_id: string; scheduled_at: string; status: string | null; feedback: string | null; contact_id: string | null }
export interface ExtraBid { deal_id: string; amount: number; status: string; created_at: string; bidder_contact_id: string | null }
export interface ExtraMessage { deal_id: string | null; contact_id: string | null; created_at: string }
export interface ExtraWwft { deal_id: string; contact_id: string | null; pep_check: boolean | null; sanctions_check: boolean | null; verified_at: string | null }

export interface DashboardExtras {
  conditions: Condition[];
  /** Latest message time per deal id. */
  lastActivity: Record<string, string>;
  viewings?: ExtraViewing[];
  bids?: ExtraBid[];
  messages?: ExtraMessage[];
  wwft?: ExtraWwft[];
  contactName?: Record<string, string>;
}

/** RLS scopes both queries to the signed-in agent's own deals. */
export async function loadDashboardExtras(supabase: SupabaseClient): Promise<DashboardExtras> {
  // A table that is not live yet (bids before the v2 migration) must not break the dashboard: empty instead.
  const rows = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => { const { data, error } = await q; return error ? [] : ((data ?? []) as T[]); };
  const [conditions, messages, viewings, bids, wwft, contacts] = await Promise.all([
    loadConditions(supabase).catch(() => [] as Condition[]),
    rows<ExtraMessage>(supabase.from("messages").select("deal_id, contact_id, created_at").order("created_at", { ascending: false }).limit(1000)),
    rows<ExtraViewing>(supabase.from("viewings").select("id, deal_id, scheduled_at, status, feedback, contact_id").limit(1000)),
    rows<ExtraBid>(supabase.from("bids").select("deal_id, amount, status, created_at, bidder_contact_id").limit(1000)),
    rows<ExtraWwft>(supabase.from("wwft_entries").select("deal_id, contact_id, pep_check, sanctions_check, verified_at").limit(1000)),
    rows<{ id: string; name: string | null }>(supabase.from("contacts").select("id, name").limit(1000)),
  ]);
  const lastActivity: Record<string, string> = {};
  for (const m of (messages ?? []) as { deal_id: string | null; created_at: string }[]) {
    if (m.deal_id && !lastActivity[m.deal_id]) lastActivity[m.deal_id] = m.created_at; // newest first
  }
  const contactName = Object.fromEntries(contacts.filter((c) => c.name).map((c) => [c.id, c.name!]));
  return { conditions, lastActivity, viewings, bids, messages, wwft, contactName };
}

type DashDeal = DashboardDeal & { seller_id?: string | null; buyer_id?: string | null };

/** Wwft complete for a party: identity, PEP and sanctions checks done. (Phase 4 replaces this with the status ladder.) */
export function wwftCompleteDeals(deals: DashDeal[], wwft: ExtraWwft[]): Set<string> {
  const done = (dealId: string, contact: string | null | undefined) => !!contact && wwft.some((w) => w.deal_id === dealId && w.contact_id === contact && w.pep_check && w.sanctions_check && w.verified_at);
  return new Set(deals.filter((d) => done(d.id, d.seller_id) && done(d.id, d.buyer_id)).map((d) => d.id));
}

/** The context the alerts and insights read, built once from the extras. */
export function alertContext(deals: DashDeal[], x: DashboardExtras): AlertContext {
  const name = x.contactName ?? {};
  const sellerOf = new Map(deals.map((d) => [d.id, d.seller_id ?? null]));
  const sellerContact: Record<string, string> = {};
  for (const m of x.messages ?? []) {
    if (m.deal_id && m.contact_id && m.contact_id === sellerOf.get(m.deal_id) && (!sellerContact[m.deal_id] || m.created_at > sellerContact[m.deal_id]!)) sellerContact[m.deal_id] = m.created_at;
  }
  return {
    bids: x.bids?.map((b) => ({ ...b, amount: Number(b.amount), bidder: b.bidder_contact_id ? name[b.bidder_contact_id] ?? null : null })),
    viewings: x.viewings?.map((v) => ({ deal_id: v.deal_id, ...localParts(v.scheduled_at), feedback: v.feedback, status: v.status, visitor: v.contact_id ? name[v.contact_id] ?? null : null })),
    wwftComplete: x.wwft ? wwftCompleteDeals(deals, x.wwft) : undefined,
    sellerContact: x.messages ? sellerContact : undefined,
    sellerName: Object.fromEntries(deals.filter((d) => d.seller_id && name[d.seller_id]).map((d) => [d.id, name[d.seller_id!]!])),
  };
}

export interface Dashboard {
  deadlines: DeadlineItem[];
  alerts: Alert[];
  insights: Insight[];
  metrics: Metrics;
}

export function buildDashboard(deals: DashDeal[], extras: DashboardExtras, today: ISODate): Dashboard {
  const deadlines = deadlineItems(deals, extras.conditions, today);
  return {
    deadlines,
    alerts: buildAlerts(deals, deadlines, extras.lastActivity, today, alertContext(deals, extras)),
    insights: buildInsights({
      today, deals,
      viewings: (extras.viewings ?? []).map((v) => ({ id: v.id, deal_id: v.deal_id, ...localParts(v.scheduled_at), feedback: v.feedback })),
      bids: extras.bids ?? [], messages: extras.messages ?? [], contactName: extras.contactName,
      conditions: extras.conditions.map((c) => ({ id: c.id, deal_id: c.deal_id, label: conditionLabel(c), deadline: c.deadline, extended_until: c.extended_until, status: c.status })),
    }),
    metrics: computeMetrics(deals, deadlines, today),
  };
}
