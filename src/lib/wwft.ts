/**
 * Wwft client due diligence (phase 4). One module decides the status of every party, so the
 * Wwft list, the dossier, the alerts and the export can never disagree (W1).
 * Pure: pass `today` and the records in; no clock, no database.
 */
import type { ISODate } from "./dates";
import type { DealStage } from "@/types/database";

export type WwftStep = "niet_gestart" | "verzoek_verstuurd" | "id_geverifieerd" | "risico_beoordeeld" | "compleet";
export const WWFT_STEPS: readonly WwftStep[] = ["niet_gestart", "verzoek_verstuurd", "id_geverifieerd", "risico_beoordeeld", "compleet"];
export const STEP_LABEL: Record<WwftStep, string> = {
  niet_gestart: "Niet gestart",
  verzoek_verstuurd: "Verzoek verstuurd",
  id_geverifieerd: "ID geverifieerd",
  risico_beoordeeld: "Risico beoordeeld",
  compleet: "Compleet",
};

export type Party = "verkoper" | "koper";
export type Role = "opdrachtgever" | "wederpartij";
export const ROLE_LABEL: Record<Role, string> = { opdrachtgever: "Opdrachtgever", wederpartij: "Wederpartij" };
export const PARTY_LABEL: Record<Party, string> = { verkoper: "Verkoper", koper: "Koper" };

export type RiskScore = "laag" | "middel" | "hoog";
export type FiuDecision = "geen_melding" | "gemeld";
export const RISK_LABEL: Record<RiskScore, string> = { laag: "Laag", middel: "Middel", hoog: "Hoog" };
export const FIU_LABEL: Record<FiuDecision, string> = { geen_melding: "Geen ongebruikelijke transactie: geen melding", gemeld: "Gemeld bij FIU-Nederland" };

/** A wwft_entries row. New columns are optional so rows from before migration 20261219 still read. */
export interface WwftRecord {
  id?: string;
  deal_id: string;
  contact_id: string;
  created_at?: string | null;
  party?: Party | null;
  role?: Role | null;
  request_sent_at?: string | null;
  id_method?: "handmatig" | "demo" | null;
  id_verified_at?: string | null;
  /** Legacy column: set when the old form was saved. Read as "ID verified", never as "risk assessed". */
  verified_at?: string | null;
  id_copy_recorded_at?: string | null;
  is_company?: boolean | null;
  ubo_names?: string | null;
  ubo_checked_at?: string | null;
  pep_check?: boolean | null;
  sanctions_eu?: boolean | null;
  sanctions_nl?: boolean | null;
  funding_source?: string | null;
  risk_score?: string | null;
  risk_assessed_at?: string | null;
  risk_assessed_by?: string | null;
  fiu_decision?: FiuDecision | null;
  fiu_decided_at?: string | null;
  fiu_decided_by?: string | null;
  retention_until?: string | null;
}

export interface Requirement { key: string; label: string; done: boolean }

export interface PartyStatus {
  party: Party;
  role: Role;
  contactId: string | null;
  step: WwftStep;
  /** Index in WWFT_STEPS, for progress bars. */
  stepIndex: number;
  requirements: Requirement[];
  missing: string[];
  record: WwftRecord | null;
}

const has = (s: string | null | undefined) => !!s && s.trim() !== "";

/** The office acts for the seller unless told otherwise: seller = opdrachtgever, buyer = wederpartij (W2). */
export function roleOf(party: Party, clientSide: Party = "verkoper"): Role {
  return party === clientSide ? "opdrachtgever" : "wederpartij";
}

/** True only when a risk score and an FIU decision were saved together, with who and when (W3). */
export function riskAssessed(r: WwftRecord | null): boolean {
  return !!r && isRisk(r.risk_score) && has(r.risk_assessed_at) && has(r.risk_assessed_by) && !!r.fiu_decision && has(r.fiu_decided_at) && has(r.fiu_decided_by);
}

export const isRisk = (v: unknown): v is RiskScore => v === "laag" || v === "middel" || v === "hoog";

export function requirementsOf(r: WwftRecord | null): Requirement[] {
  const req: Requirement[] = [
    { key: "verzoek", label: "Verzoek verstuurd", done: !!r && (has(r.request_sent_at) || has(r.id_verified_at) || has(r.verified_at)) },
    { key: "id", label: "ID-verificatie", done: !!r && (has(r.id_verified_at) || has(r.verified_at)) },
    { key: "id_kopie", label: "ID-kopie vastgelegd", done: !!r && has(r.id_copy_recorded_at) },
  ];
  if (r?.is_company) req.push({ key: "ubo", label: "UBO vastgesteld", done: has(r.ubo_checked_at) && has(r.ubo_names) });
  req.push(
    { key: "pep", label: "PEP-controle", done: r?.pep_check === true },
    { key: "sanctie_eu", label: "Sanctielijst EU", done: r?.sanctions_eu === true },
    { key: "sanctie_nl", label: "Nationale sanctielijst", done: r?.sanctions_nl === true },
    { key: "herkomst", label: "Herkomst van middelen", done: !!r && has(r.funding_source) },
    { key: "risico", label: "Risico en FIU-besluit", done: riskAssessed(r) },
  );
  return req;
}

/** Status of one party: the highest step whose earlier steps are all met. */
export function partyStatus(party: Party, contactId: string | null, record: WwftRecord | null, clientSide: Party = "verkoper"): PartyStatus {
  const requirements = requirementsOf(record);
  const done = (k: string) => requirements.find((q) => q.key === k)?.done ?? false;
  let step: WwftStep = "niet_gestart";
  if (done("verzoek")) {
    step = "verzoek_verstuurd";
    if (done("id")) {
      step = "id_geverifieerd";
      if (done("risico")) {
        step = "risico_beoordeeld";
        if (requirements.every((q) => q.done)) step = "compleet";
      }
    }
  }
  return {
    party, role: record?.role ?? roleOf(party, clientSide), contactId, step, stepIndex: WWFT_STEPS.indexOf(step),
    requirements, missing: requirements.filter((q) => !q.done).map((q) => q.label), record,
  };
}

export interface WwftDeal { id: string; seller_id: string | null; buyer_id: string | null; transaction_type?: string | null }

/** Both parties of a deal. A party without a contact yet is "niet gestart". */
export function dealParties(deal: WwftDeal, records: WwftRecord[], clientSide: Party = "verkoper"): PartyStatus[] {
  const find = (contact: string | null) => (contact ? records.find((r) => r.deal_id === deal.id && r.contact_id === contact) ?? null : null);
  return [
    partyStatus("verkoper", deal.seller_id, find(deal.seller_id), clientSide),
    partyStatus("koper", deal.buyer_id, find(deal.buyer_id), clientSide),
  ];
}

export const dealComplete = (parties: PartyStatus[]): boolean => parties.every((p) => p.step === "compleet");

/** The least advanced party decides the deal's status in the list. */
export function dealStep(parties: PartyStatus[]): WwftStep {
  return WWFT_STEPS[Math.min(...parties.map((p) => p.stepIndex))]!;
}

// ---- W4: moving to koopakte or later ----------------------------------------------------------

const GATED: readonly DealStage[] = ["koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

export interface Gate { blocked: boolean; missing: { party: Party; role: Role; items: string[] }[] }

/** Blocking check before a deal enters koopakte or a later stage with incomplete Wwft. Rentals are not gated. */
export function koopakteGate(target: DealStage, deal: WwftDeal, parties: PartyStatus[]): Gate {
  if (!GATED.includes(target) || deal.transaction_type === "huur") return { blocked: false, missing: [] };
  const missing = parties.filter((p) => p.step !== "compleet").map((p) => ({ party: p.party, role: p.role, items: p.contactId ? p.missing : ["Partij nog niet gekoppeld"] }));
  return { blocked: missing.length > 0, missing };
}

export const OVERRIDE_MIN_REASON = 15;
export const overrideReasonValid = (reason: string): boolean => reason.trim().length >= OVERRIDE_MIN_REASON;

// ---- W3: saving the risk assessment ------------------------------------------------------------

export interface RiskForm { risk_score: RiskScore | ""; fiu_decision: FiuDecision | ""; }

/** Saving needs both answers. Returns the columns to store, stamped with who and when, or the reason it cannot. */
export function riskPatch(form: RiskForm, actor: string, nowIso: string): { ok: true; patch: Partial<WwftRecord> } | { ok: false; error: string } {
  if (!form.risk_score && !form.fiu_decision) return { ok: false, error: "Kies een risico en een FIU-besluit." };
  if (!form.risk_score) return { ok: false, error: "Kies een risico." };
  if (!form.fiu_decision) return { ok: false, error: "Kies een FIU-besluit." };
  if (!has(actor)) return { ok: false, error: "Onbekend wie beoordeelt." };
  return { ok: true, patch: { risk_score: form.risk_score, risk_assessed_at: nowIso, risk_assessed_by: actor, fiu_decision: form.fiu_decision, fiu_decided_at: nowIso, fiu_decided_by: actor } };
}

// ---- W5: retention ------------------------------------------------------------------------------

export const RETENTION_YEARS = 5;

/** Five years after the end of the business relationship (Wwft art. 33). Null while it is still running. */
export function retentionEnd(relationshipEnd: ISODate | null): ISODate | null {
  if (!relationshipEnd) return null;
  const [y, m, d] = relationshipEnd.slice(0, 10).split("-").map(Number);
  const end = new Date(Date.UTC(y! + RETENTION_YEARS, m! - 1, d!));
  // 29 feb + 5 years does not exist: Date rolls over to 1 mar, which is the later (safe) reading.
  return end.toISOString().slice(0, 10);
}

/** The relationship ends at transfer (or when the deal is closed without one). */
export function relationshipEnd(deal: { stage: DealStage; transfer_date?: string | null }, today: ISODate): ISODate | null {
  const t = deal.transfer_date?.slice(0, 10) ?? null;
  if (deal.stage === "gesloten") return t ?? today;
  return t && t <= today ? t : null;
}

// ---- Audit log (append-only) ---------------------------------------------------------------------

export type AuditAction = "verzoek_verstuurd" | "id_geverifieerd" | "id_kopie" | "ubo" | "controles" | "herkomst" | "risico_beoordeeld" | "koopakte_override";
export const AUDIT_LABEL: Record<AuditAction, string> = {
  verzoek_verstuurd: "Verzoek verstuurd",
  id_geverifieerd: "ID geverifieerd",
  id_kopie: "ID-kopie vastgelegd",
  ubo: "UBO vastgesteld",
  controles: "PEP- en sanctiecontrole",
  herkomst: "Herkomst van middelen vastgelegd",
  risico_beoordeeld: "Risico en FIU-besluit",
  koopakte_override: "Koopakte ondanks onvolledige Wwft",
};

export interface AuditRow { deal_id: string; contact_id: string | null; action: AuditAction; detail: Record<string, unknown>; actor_name: string; created_at?: string }

export function auditRow(deal_id: string, contact_id: string | null, action: AuditAction, actor_name: string, detail: Record<string, unknown> = {}): AuditRow {
  return { deal_id, contact_id, action, detail, actor_name };
}

/** Chip colour per step: open is risk, in progress is deadline, done is done. */
export const STEP_CHIP: Record<WwftStep, "risk" | "deadline" | "done"> = {
  niet_gestart: "risk", verzoek_verstuurd: "deadline", id_geverifieerd: "deadline", risico_beoordeeld: "deadline", compleet: "done",
};

/** funding_source is free text; the old form stored JSON. Both read as one plain line. */
export function fundingText(source: string | null | undefined): string {
  if (!source || !source.trim()) return "";
  if (!source.trim().startsWith("{")) return source.trim();
  try {
    const f = JSON.parse(source) as { type?: string; bank?: string; mortgage_amount?: number | string; own_funds?: number | string; own_funds_source?: string };
    const euro = (v: number | string | undefined) => (v === undefined || v === "" ? null : `€ ${Number(v).toLocaleString("nl-NL")}`);
    const parts = [
      f.type,
      f.bank ? `bank ${f.bank}` : null,
      euro(f.mortgage_amount) ? `hypotheek ${euro(f.mortgage_amount)}` : null,
      euro(f.own_funds) ? `eigen geld ${euro(f.own_funds)}${f.own_funds_source ? ` (${f.own_funds_source.toLowerCase()})` : ""}` : null,
    ].filter(Boolean);
    return parts.join(", ");
  } catch {
    return source.trim();
  }
}
