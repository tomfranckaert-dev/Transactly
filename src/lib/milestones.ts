/**
 * Milestones are the single store for everything after the deed, conditions included.
 * The deadline logic still speaks in `Condition`s; these pure functions translate both ways
 * and hold the evidence rule (A2): nothing is ticked without a document, a mail or a date.
 */
import type { Condition, ConditionStatus, ConditionType, EvidenceKind, Milestone, MilestoneStatus, MilestoneType } from "@/types/database";

const TYPE_TO_MILESTONE: Record<ConditionType, MilestoneType> = {
  financiering: "voorwaarde_financiering",
  bouwkundige_keuring: "voorwaarde_bouwkundige_keuring",
  nhg: "voorwaarde_nhg",
  overig: "voorwaarde_overig",
};
const MILESTONE_TO_TYPE: Partial<Record<MilestoneType, ConditionType>> = Object.fromEntries(
  Object.entries(TYPE_TO_MILESTONE).map(([k, v]) => [v, k]),
) as Partial<Record<MilestoneType, ConditionType>>;

export const CONDITION_MILESTONE_TYPES = Object.values(TYPE_TO_MILESTONE);

export function isConditionMilestone(m: Pick<Milestone, "type">): boolean {
  return m.type in MILESTONE_TO_TYPE;
}

/** A milestone row of type voorwaarde_* as the Condition the deadline logic expects. */
export function milestoneToCondition(m: Milestone): Condition {
  const type = MILESTONE_TO_TYPE[m.type];
  if (!type) throw new Error(`Milestone ${m.id} (${m.type}) is not a condition`);
  // An extension with written proof is still running: for the deadline logic it is open until the new date.
  const status: ConditionStatus = m.status === "verlengd" ? "open" : m.status === "nvt" ? "vervuld" : (m.status as ConditionStatus);
  return {
    id: m.id, deal_id: m.deal_id, owner_id: m.owner_id ?? "", type, deadline: m.due_date, status,
    extended_until: m.extended_until, note: m.note, label: m.label, created_at: m.created_at, updated_at: m.updated_at,
  };
}

export type ConditionPatch = Partial<Pick<Condition, "type" | "deadline" | "status" | "extended_until" | "note" | "label">>;
export type Evidence = { kind: EvidenceKind; documentId?: string | null; ref?: string | null; date?: string | null };

export class EvidenceRequiredError extends Error {}

/** The evidence rule (A2). Returns a reason in Dutch when the change is not allowed, else null. */
export function evidenceProblem(status: MilestoneStatus, evidence: Evidence | null | undefined, extendedUntil?: string | null): string | null {
  if (status === "vervuld" || status === "ingeroepen") {
    if (!evidence) return "Afvinken kan alleen met bewijs: een document, een mail of een datum.";
    if (evidence.kind === "document" && !evidence.documentId) return "Kies het document dat dit bewijst.";
    if (evidence.kind === "datum" && !evidence.date) return "Vul de datum in.";
    if (evidence.kind === "mail" && !evidence.ref?.trim()) return "Noem de mail (onderwerp of datum).";
  }
  if (status === "verlengd") {
    if (!evidence || evidence.kind === "datum") return "Verlengen kan alleen met schriftelijk bewijs (document of mail).";
    if (!extendedUntil) return "Vul de nieuwe datum in.";
    if (evidence.kind === "document" && !evidence.documentId) return "Kies het document dat dit bewijst.";
    if (evidence.kind === "mail" && !evidence.ref?.trim()) return "Noem de mail (onderwerp of datum).";
  }
  return null;
}

/** Translates an edit in the conditions editor into a milestone update. Throws when evidence is missing. */
export function conditionPatchToMilestone(patch: ConditionPatch, evidence?: Evidence | null): Partial<Milestone> {
  const out: Partial<Milestone> = {};
  if (patch.type) out.type = TYPE_TO_MILESTONE[patch.type];
  if ("deadline" in patch) out.due_date = patch.deadline ?? null;
  if ("extended_until" in patch) out.extended_until = patch.extended_until ?? null;
  if ("note" in patch) out.note = patch.note ?? null;
  if ("label" in patch) out.label = patch.label ?? null;
  if (patch.status) {
    const status = patch.status as MilestoneStatus;
    const problem = evidenceProblem(status, evidence, patch.extended_until);
    if (problem) throw new EvidenceRequiredError(problem);
    out.status = status;
    if (status === "vervuld" || status === "ingeroepen") {
      out.done_at = evidence?.date ? `${evidence.date}T12:00:00Z` : new Date().toISOString();
      out.evidence_kind = evidence!.kind;
      out.evidence_document_id = evidence!.documentId ?? null;
      out.evidence_ref = evidence!.ref ?? null;
    } else {
      out.done_at = null;
    }
  }
  return out;
}

/** New condition rows (e.g. the defaults at Koopakte) as milestone inserts. */
export function conditionToMilestoneInsert(c: { deal_id: string; owner_id: string; type: ConditionType; deadline: string | null; label?: string | null; note?: string | null }) {
  return {
    deal_id: c.deal_id, owner_id: c.owner_id, type: TYPE_TO_MILESTONE[c.type], due_date: c.deadline,
    label: c.label ?? null, note: c.note ?? null, status: "open" as const,
  };
}
