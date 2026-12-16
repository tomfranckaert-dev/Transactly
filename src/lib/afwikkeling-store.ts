/**
 * Database access for the afwikkeling tab. Thin: every decision lives in afwikkeling.ts and milestones.ts.
 * RLS scopes every query to the signed-in agent's own deals.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Milestone, MilestoneStatus, MilestoneType } from "@/types/database";
import { dissolutionPlan, milestonesForDeed, rescheduleForTransfer, type BidLite, type DatePatch, type DissolutionReason, type MilestoneDetail, type Templates } from "./afwikkeling";
import { evidenceProblem, type Evidence } from "./milestones";
import type { ISODate } from "./dates";

export interface DealEvent { id: string; deal_id: string; kind: string; detail: Record<string, unknown>; actor_name: string | null; created_at: string }
export interface AfwikkelingData { milestones: Milestone[]; events: DealEvent[]; documents: { id: string; name: string }[] }
export interface OfficeSettings { autoSend: boolean; templates: Partial<Templates> | null; agentName: string }

/** A table that is not live yet (deal_events before the migration) gives an empty list, not a broken page. */
async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  return error ? [] : ((data ?? []) as T[]);
}

export async function loadAfwikkeling(supabase: SupabaseClient, dealId: string): Promise<AfwikkelingData> {
  const [milestones, events, documents] = await Promise.all([
    rows<Milestone>(supabase.from("milestones").select("*").eq("deal_id", dealId).order("due_date", { ascending: true })),
    rows<DealEvent>(supabase.from("deal_events").select("*").eq("deal_id", dealId).order("created_at", { ascending: true })),
    rows<{ id: string; name: string }>(supabase.from("documents").select("id, name").eq("deal_id", dealId)),
  ]);
  return { milestones, events, documents };
}

export async function loadOffice(supabase: SupabaseClient, userId: string): Promise<OfficeSettings> {
  const { data } = await supabase.from("agents").select("name, bedenktijd_auto_send, bedenktijd_templates").eq("id", userId).maybeSingle();
  const a = (data ?? {}) as { name?: string; bedenktijd_auto_send?: boolean; bedenktijd_templates?: Partial<Templates> | null };
  return { autoSend: a.bedenktijd_auto_send === true, templates: a.bedenktijd_templates ?? null, agentName: a.name ?? "Uw makelaar" };
}

export async function saveOffice(supabase: SupabaseClient, userId: string, patch: { autoSend?: boolean; templates?: Partial<Templates> | null }): Promise<string | null> {
  const row: Record<string, unknown> = {};
  if (patch.autoSend !== undefined) row.bedenktijd_auto_send = patch.autoSend;
  if (patch.templates !== undefined) row.bedenktijd_templates = patch.templates;
  const { error } = await supabase.from("agents").update(row).eq("id", userId);
  return error ? `Opslaan mislukt: ${error.message}` : null;
}

export async function addEvent(supabase: SupabaseClient, dealId: string, ownerId: string, kind: string, detail: Record<string, unknown> = {}, actor?: string): Promise<string | null> {
  const { error } = await supabase.from("deal_events").insert({ deal_id: dealId, owner_id: ownerId, kind, detail, actor_name: actor ?? null });
  return error ? `Logboek bijwerken mislukt: ${error.message}` : null;
}

/**
 * At Koopakte: the steps after the deed. Conditions are created by ensureDefaultConditions; this adds the rest
 * (deed handed over, bedenktijd, notary, deposit, invoice, inspection, transport, aftercare), once.
 */
export async function ensureAfwikkelingMilestones(supabase: SupabaseClient, dealId: string, ownerId: string): Promise<number> {
  const { data: deal } = await supabase.from("deals").select("koopakte_date, transfer_date, buyer_is_consumer").eq("id", dealId).single();
  const d = deal as { koopakte_date: string | null; transfer_date: string | null; buyer_is_consumer?: boolean | null } | null;
  if (!d?.koopakte_date) return 0;
  const existing = await rows<{ type: MilestoneType }>(supabase.from("milestones").select("type").eq("deal_id", dealId));
  const have = new Set(existing.map((m) => m.type));
  const fresh = milestonesForDeed({ koopakte_date: d.koopakte_date, transfer_date: d.transfer_date, buyer_is_consumer: d.buyer_is_consumer !== false })
    .filter((m) => !m.type.startsWith("voorwaarde_") && !have.has(m.type) && !(m.type === "waarborgsom" && have.has("bankgarantie")));
  if (fresh.length === 0) return 0;
  const { error } = await supabase.from("milestones").insert(fresh.map((m) => ({ deal_id: dealId, owner_id: ownerId, ...m })));
  if (error) throw new Error(`Afwikkeling aanmaken mislukt: ${error.message}`);
  return fresh.length;
}

export interface MilestoneChange { status?: MilestoneStatus; evidence?: Evidence | null; extendedUntil?: string | null; detail?: MilestoneDetail; note?: string | null }
/** Ticks, extends or invokes a milestone. Returns a Dutch error message (e.g. evidence missing) or null. */
export async function changeMilestone(supabase: SupabaseClient, m: Pick<Milestone, "id" | "detail">, change: MilestoneChange): Promise<string | null> {
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (change.status) {
    const problem = evidenceProblem(change.status, change.evidence, change.extendedUntil);
    if (problem) return problem;
    row.status = change.status;
    if (change.status === "vervuld" || change.status === "ingeroepen") {
      row.done_at = change.evidence?.date ? `${change.evidence.date}T12:00:00Z` : new Date().toISOString();
      row.evidence_kind = change.evidence!.kind; row.evidence_document_id = change.evidence!.documentId ?? null; row.evidence_ref = change.evidence!.ref ?? null;
    } else if (change.status === "verlengd") {
      row.extended_until = change.extendedUntil; row.evidence_kind = change.evidence!.kind;
      row.evidence_document_id = change.evidence!.documentId ?? null; row.evidence_ref = change.evidence!.ref ?? null; row.done_at = null;
    }
  }
  if (change.detail) row.detail = { ...(m.detail ?? {}), ...change.detail };
  if (change.note !== undefined) row.note = change.note;
  const { error } = await supabase.from("milestones").update(row).eq("id", m.id);
  return error ? `Opslaan mislukt: ${error.message}` : null;
}

/** A3: a new transfer date moves the open follow-up steps. Returns what moved. */
export async function moveTransferDate(supabase: SupabaseClient, dealId: string, ownerId: string, newDate: ISODate, milestones: Pick<Milestone, "id" | "type" | "status" | "due_date">[], actor: string): Promise<{ patches: DatePatch[]; error: string | null }> {
  const patches = rescheduleForTransfer(milestones, newDate);
  const d = await supabase.from("deals").update({ transfer_date: newDate }).eq("id", dealId);
  if (d.error) return { patches: [], error: `Opslaan mislukt: ${d.error.message}` };
  for (const p of patches) {
    const r = await supabase.from("milestones").update({ due_date: p.to, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (r.error) return { patches, error: `Opslaan mislukt: ${r.error.message}` };
  }
  const err = await addEvent(supabase, dealId, ownerId, "overdracht_verplaatst", { naar: newDate, verschoven: patches.map((p) => ({ type: p.type, van: p.from, naar: p.to })) }, actor);
  return { patches, error: err };
}

/** A3: invoked condition or used bedenktijd. The deal goes back to marketing; history stays (bid, milestones, events). */
export async function dissolveDeal(
  supabase: SupabaseClient,
  deal: { id: string; buyer_id: string | null; agreed_price: number | null; koopakte_date: string | null; transfer_date: string | null; seller_id: string | null; address: string | null },
  ownerId: string, reason: DissolutionReason, milestones: Milestone[], bids: BidLite[], actor: string, conditionId?: string,
): Promise<{ suggestions: { contactId: string; amount: number }[]; error: string | null }> {
  const cond = milestones.find((m) => m.id === conditionId);
  const plan = dissolutionPlan(reason, deal.buyer_id, bids, milestones, cond?.type);
  const today = new Date().toISOString();
  for (const m of milestones) {
    const p = plan.milestonePatch.find((x) => x.type === m.type && (!cond || m.type !== cond.type || m.id === cond.id));
    if (!p || p.status === m.status) continue;
    const row: Record<string, unknown> = { status: p.status, updated_at: today };
    if (p.status === "ingeroepen") Object.assign(row, { done_at: today, evidence_kind: "datum", evidence_ref: reason === "bedenktijd" ? "Ontbinding binnen de bedenktijd" : "Ontbindende voorwaarde ingeroepen" });
    const r = await supabase.from("milestones").update(row).eq("id", m.id);
    if (r.error) return { suggestions: [], error: `Opslaan mislukt: ${r.error.message}` };
  }
  const accepted = bids.find((b) => b.status === "geaccepteerd");
  if (accepted) await supabase.from("bids").update({ status: "ingetrokken" }).eq("id", accepted.id);
  const r = await supabase.from("deals").update({ stage: plan.stage, buyer_id: null, agreed_price: null, koopakte_date: null, transfer_date: null }).eq("id", deal.id);
  if (r.error) return { suggestions: [], error: `Opslaan mislukt: ${r.error.message}` };
  const err = await addEvent(supabase, deal.id, ownerId, plan.eventKind, {
    koper: deal.buyer_id, verkoper: deal.seller_id, adres: deal.address, overeengekomen_prijs: deal.agreed_price, koopakte: deal.koopakte_date, overdracht: deal.transfer_date,
    voorwaarde: cond?.type ?? null, belvoorstel: plan.callSuggestions.map((c) => c.contactId),
  }, actor);
  return { suggestions: plan.callSuggestions, error: err };
}

/** Ontbonden deals of this agent, for the "same parties again" warning. */
export async function loadDissolvedHistory(supabase: SupabaseClient): Promise<{ address: string; sellerId: string | null; buyerId: string | null; date: string; reason: "bedenktijd" | "voorwaarde" }[]> {
  const ev = await rows<DealEvent>(supabase.from("deal_events").select("*").in("kind", ["ontbonden_bedenktijd", "ontbonden_voorwaarde"]));
  return ev.map((e) => ({
    address: String(e.detail.adres ?? ""), sellerId: (e.detail.verkoper as string | null) ?? null, buyerId: (e.detail.koper as string | null) ?? null,
    date: e.created_at.slice(0, 10), reason: e.kind === "ontbonden_bedenktijd" ? "bedenktijd" : "voorwaarde",
  }));
}
