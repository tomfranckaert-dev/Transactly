/** Client-side deal actions that touch the database. Business rules live in deadlines.ts / drafts.ts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DealStage } from "@/types/database";
import { todayISO } from "./dates";
import { defaultConditionsFor } from "./deadlines";
import { countConditions, insertConditions } from "./condition-store";
import { ensureAfwikkelingMilestones } from "./afwikkeling-store";

/**
 * When a deal moves to Koopakte: remember the signing date (if empty) and create the default
 * conditions once. They are normal rows, so the agent can edit or delete them afterwards.
 * Safe to call repeatedly: it does nothing when the deal already has conditions.
 */
export async function ensureDefaultConditions(supabase: SupabaseClient, dealId: string, userId: string): Promise<number> {
  const { data: deal } = await supabase.from("deals").select("koopakte_date").eq("id", dealId).single();
  const koopakteDate = (deal as { koopakte_date?: string | null } | null)?.koopakte_date ?? todayISO();
  if (!(deal as { koopakte_date?: string | null } | null)?.koopakte_date) {
    await supabase.from("deals").update({ koopakte_date: koopakteDate }).eq("id", dealId);
  }
  if ((await countConditions(supabase, dealId)) > 0) { await ensureAfwikkelingMilestones(supabase, dealId, userId).catch(() => 0); return 0; }
  const rows = defaultConditionsFor(koopakteDate).map((c) => ({ deal_id: dealId, owner_id: userId, type: c.type, deadline: c.deadline }));
  await insertConditions(supabase, rows);
  // The rest of the road after the deed: bedenktijd, notary, deposit, invoice, inspection, transport, aftercare.
  await ensureAfwikkelingMilestones(supabase, dealId, userId).catch(() => 0);
  return rows.length;
}

export const onStageEntered = async (supabase: SupabaseClient, dealId: string, userId: string, stage: DealStage): Promise<void> => {
  if (stage === "koopakte") await ensureDefaultConditions(supabase, dealId, userId);
};
