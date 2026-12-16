/**
 * Reading and writing Wwft files. Thin: every decision lives in wwft.ts. A write always appends
 * an audit row; there is no update or delete on the audit log anywhere in the app (N4).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditAction, WwftRecord } from "./wwft";

export interface AuditEntry { id: string; created_at: string; deal_id: string; contact_id: string | null; action: AuditAction; detail: Record<string, unknown>; actor_name: string }

export async function loadWwft(supabase: SupabaseClient, dealId: string): Promise<{ records: WwftRecord[]; audit: AuditEntry[] }> {
  const [r, a] = await Promise.all([
    supabase.from("wwft_entries").select("*").eq("deal_id", dealId),
    supabase.from("wwft_audit").select("*").eq("deal_id", dealId).order("created_at", { ascending: false }),
  ]);
  return { records: (r.data ?? []) as WwftRecord[], audit: a.error ? [] : ((a.data ?? []) as AuditEntry[]) };
}

/** Name shown in the log: the agent's name, else the e-mail address. */
export async function actorName(supabase: SupabaseClient): Promise<{ id: string; name: string } | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("agents").select("name").eq("id", user.id).maybeSingle();
  return { id: user.id, name: (data?.name as string | undefined) ?? user.email ?? "Onbekend" };
}

/** Writes the patch for one party and appends the audit row. Returns an error message or null. */
export async function saveParty(
  supabase: SupabaseClient,
  base: { deal_id: string; contact_id: string; party: "verkoper" | "koper"; role: "opdrachtgever" | "wederpartij"; existingId?: string },
  patch: Partial<WwftRecord>,
  audit: { action: AuditAction; detail?: Record<string, unknown> },
): Promise<string | null> {
  const actor = await actorName(supabase);
  if (!actor) return "Niet ingelogd.";
  const row = { ...patch, party: base.party, role: base.role };
  const res = base.existingId
    ? await supabase.from("wwft_entries").update(row).eq("id", base.existingId)
    : await supabase.from("wwft_entries").insert({ ...row, owner_id: actor.id, deal_id: base.deal_id, contact_id: base.contact_id });
  if (res.error) return `Opslaan mislukt: ${res.error.message}`;
  const log = await supabase.from("wwft_audit").insert({ owner_id: actor.id, deal_id: base.deal_id, contact_id: base.contact_id, action: audit.action, detail: { partij: base.party, ...(audit.detail ?? {}) }, actor_name: actor.name });
  if (log.error) return `Opgeslagen, maar het logboek kon niet worden bijgewerkt: ${log.error.message}`;
  return null;
}

/** W4: the override itself is a log entry, written before the stage changes. */
export async function logOverride(supabase: SupabaseClient, dealId: string, reason: string, missing: unknown): Promise<string | null> {
  const actor = await actorName(supabase);
  if (!actor) return "Niet ingelogd.";
  const { error } = await supabase.from("wwft_audit").insert({ owner_id: actor.id, deal_id: dealId, contact_id: null, action: "koopakte_override", detail: { reden: reason.trim(), ontbrak: missing }, actor_name: actor.name });
  return error ? `Het logboek kon niet worden bijgewerkt: ${error.message}` : null;
}
