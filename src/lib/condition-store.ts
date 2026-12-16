/**
 * Database access for conditions. They are stored as milestones (type voorwaarde_*), see milestones.ts.
 * RLS scopes every query to the signed-in agent's own deals.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Condition, ConditionType, Milestone } from "@/types/database";
import { CONDITION_MILESTONE_TYPES, conditionPatchToMilestone, conditionToMilestoneInsert, milestoneToCondition, type ConditionPatch, type Evidence } from "./milestones";

export async function loadConditions(supabase: SupabaseClient, opts: { dealIds?: string[]; openOnly?: boolean } = {}): Promise<Condition[]> {
  if (opts.dealIds && opts.dealIds.length === 0) return [];
  let q = supabase.from("milestones").select("*").in("type", CONDITION_MILESTONE_TYPES).order("created_at", { ascending: true });
  if (opts.dealIds) q = q.in("deal_id", opts.dealIds);
  if (opts.openOnly) q = q.in("status", ["open", "verlengd"]);
  const { data, error } = await q;
  if (error) throw new Error(`Voorwaarden laden mislukt: ${error.message}`);
  return ((data ?? []) as Milestone[]).map(milestoneToCondition);
}

export async function countConditions(supabase: SupabaseClient, dealId: string): Promise<number> {
  const { count } = await supabase.from("milestones").select("id", { count: "exact", head: true }).eq("deal_id", dealId).in("type", CONDITION_MILESTONE_TYPES);
  return count ?? 0;
}

export async function insertConditions(supabase: SupabaseClient, rows: { deal_id: string; owner_id: string; type: ConditionType; deadline: string | null; note?: string | null }[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase.from("milestones").insert(rows.map(conditionToMilestoneInsert));
  if (error) throw new Error(`Voorwaarde opslaan mislukt: ${error.message}`);
}

/** Throws EvidenceRequiredError (with a Dutch message) when a condition is ticked without evidence. */
export async function updateCondition(supabase: SupabaseClient, id: string, patch: ConditionPatch, evidence?: Evidence | null): Promise<void> {
  const row = conditionPatchToMilestone(patch, evidence);
  const { error } = await supabase.from("milestones").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(`Voorwaarde opslaan mislukt: ${error.message}`);
}

export async function deleteCondition(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from("milestones").delete().eq("id", id);
  if (error) throw new Error(`Voorwaarde verwijderen mislukt: ${error.message}`);
}
