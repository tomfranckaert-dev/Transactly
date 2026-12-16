/** Loads everything the agenda needs for one agent. Thin: the decisions live in agenda-plan.ts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPlan, type PlanAppointment, type PlanBid, type PlanDeal, type PlanItem, type PlanMilestone, type PlanViewing, type WwftOpen } from "./agenda-plan";
import { dealParties, type WwftRecord } from "./wwft";
import type { ISODate } from "./dates";

export interface PlanData {
  deals: PlanDeal[]; viewings: PlanViewing[]; milestones: PlanMilestone[]; appointments: PlanAppointment[]; bids: PlanBid[]; wwftOpen: WwftOpen[];
  contacts: { id: string; name: string }[]; agents: { id: string; name: string }[];
}

/** A table that is not live yet (appointments before the migration) gives an empty list, not a broken page. */
async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  return error ? [] : ((data ?? []) as T[]);
}

export async function loadPlanData(supabase: SupabaseClient, ownerId: string): Promise<PlanData> {
  const deals = await rows<PlanDeal & { seller_id: string | null; buyer_id: string | null; koopakte_date: string | null }>(supabase.from("deals").select("*").eq("owner_id", ownerId));
  const ids = deals.map((d) => d.id);
  const [viewings, milestones, appointments, bids, wwft, contacts, team] = await Promise.all([
    ids.length ? rows<PlanViewing>(supabase.from("viewings").select("id, deal_id, scheduled_at, status").in("deal_id", ids)) : [],
    ids.length ? rows<PlanMilestone>(supabase.from("milestones").select("id, deal_id, type, label, due_date, extended_until, status").in("deal_id", ids)) : [],
    rows<PlanAppointment>(supabase.from("appointments").select("*").eq("owner_id", ownerId)),
    ids.length ? rows<PlanBid>(supabase.from("bids").select("deal_id, status").in("deal_id", ids)) : [],
    ids.length ? rows<WwftRecord>(supabase.from("wwft_entries").select("*").in("deal_id", ids)) : [],
    rows<{ id: string; name: string | null }>(supabase.from("contacts").select("id, name").eq("owner_id", ownerId).limit(500)),
    rows<{ id: string; name: string }>(supabase.from("team_members").select("id, name").eq("owner_id", ownerId)),
  ]);
  // Wwft: ID verification must be complete before the deed; only deals in the koopakte stage have that date.
  const wwftOpen: WwftOpen[] = deals.filter((d) => d.stage === "koopakte" && d.koopakte_date).flatMap((d) =>
    dealParties({ id: d.id, seller_id: d.seller_id ?? null, buyer_id: d.buyer_id ?? null }, wwft).filter((p) => p.step !== "compleet").map((p) => ({ dealId: d.id, party: p.party, deadline: d.koopakte_date! })));
  return { deals, viewings, milestones, appointments, bids, wwftOpen, contacts: contacts.map((c) => ({ id: c.id, name: c.name ?? "Zonder naam" })), agents: team };
}

export function planOf(data: PlanData, today: ISODate): PlanItem[] {
  return buildPlan({ ...data, contactNames: Object.fromEntries(data.contacts.map((c) => [c.id, c.name])) }, today);
}
