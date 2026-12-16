/**
 * Afwikkeling (A1-A5): everything between the signed deed and the key hand-over, as pure functions.
 * No database, no clock: callers pass `today`. Dates are "YYYY-MM-DD".
 *
 * - buildTimeline: the milestones of one deal as one ordered list with state, owner, evidence and one action (A1)
 * - reminderDates / reminderState: reminders 5, 2 and 1 working days before a deadline (A2)
 * - rescheduleForTransfer: moving the transfer date moves inspection and commission invoice (A3)
 * - dissolution / sameHomeAgain: a dissolved deal goes back on the market, earlier bidders become calls (A3)
 * - bedenktijdAction / bedenktijdMessages: the "bedenktijd verstreken" message and its approval flow (A4)
 * - weekRows: "Afwikkeling deze week" on the dashboard (A5)
 */
import { addDays, daysBetween, parseISO, type ISODate } from "./dates";
import { bedenktijd, isNonWorkingDay, messageDay } from "./bedenktijd";
import type { AfwikkelingMilestoneType, DealStage, Milestone, MilestoneStatus, MilestoneType } from "@/types/database";

export const AFWIKKELING_TYPES: readonly string[] = ["koopakte_overhandigd", "bedenktijd", "notaris_gekoppeld", "voorwaarde_financiering", "voorwaarde_bouwkundige_keuring", "voorwaarde_nhg", "voorwaarde_overig", "bankgarantie", "waarborgsom", "verkocht", "courtage_factuur", "inspectie", "transport", "na_transport"];

export const nonWorking = (iso: ISODate): boolean => isNonWorkingDay(parseISO(iso));

/** The date `n` working days before `iso` (Saturdays, Sundays and public holidays do not count). */
export function workingDaysBefore(iso: ISODate, n: number): ISODate {
  let d = iso, left = n;
  while (left > 0) { d = addDays(d, -1); if (!nonWorking(d)) left--; }
  return d;
}
/** Working days from `from` (exclusive) to `to` (inclusive); negative when `to` is earlier. */
export function workingDaysUntil(from: ISODate, to: ISODate): number {
  if (to === from) return 0;
  const sign = to > from ? 1 : -1;
  const [a, b] = sign === 1 ? [from, to] : [to, from];
  let n = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) if (!nonWorking(d)) n++;
  return n * sign;
}
/** The last working day before `iso`. */
export const previousWorkingDay = (iso: ISODate): ISODate => workingDaysBefore(iso, 1);

// ---------------------------------------------------------------------------------------------------------
// A2: reminders
// ---------------------------------------------------------------------------------------------------------
export const REMINDER_OFFSETS = [5, 2, 1] as const;
export function reminderDates(due: ISODate): ISODate[] { return REMINDER_OFFSETS.map((n) => workingDaysBefore(due, n)); }

export type Urgency = "te_laat" | "red" | "amber" | "green";
/** Red: late or due within 1 working day. Amber: within 5 working days. Green: later. */
export function urgency(due: ISODate, today: ISODate): Urgency {
  if (due < today) return "te_laat";
  const n = workingDaysUntil(today, due);
  return n <= 1 ? "red" : n <= 5 ? "amber" : "green";
}
/** The reminder that falls on `today` (5, 2 or 1 working days before), or null. */
export function reminderToday(due: ISODate, today: ISODate): 5 | 2 | 1 | null {
  const i = reminderDates(due).indexOf(today);
  return i < 0 ? null : REMINDER_OFFSETS[i]!;
}

// ---------------------------------------------------------------------------------------------------------
// A1: timeline
// ---------------------------------------------------------------------------------------------------------
export interface TimelineDeal {
  id: string; address: string | null; stage: DealStage; koopakte_date: ISODate | null; transfer_date: ISODate | null;
  notary_name: string | null; buyer_is_consumer?: boolean | null;
}
export type TimelineMilestone = Pick<Milestone, "id" | "type" | "label" | "due_date" | "extended_until" | "status" | "done_at" | "evidence_kind" | "evidence_ref" | "note"> & { detail?: MilestoneDetail | null };
export type StepState = "klaar" | "open" | "te_laat" | "ontbonden";
export type ActionKind = "bewijs" | "courtage" | "inspectie" | "nazorg" | "geen";

export interface TimelineStep {
  key: string;
  type: MilestoneType;
  milestoneId: string | null;
  title: string;
  date: ISODate | null;
  who: string;
  state: StepState;
  evidence: string | null;
  action: { kind: ActionKind; label: string } | null;
  urgency: Urgency | null;
  /** Condition steps can be extended with written proof or invoked. */
  isCondition: boolean;
}

export const STEP_TITLE: Record<AfwikkelingMilestoneType, string> = {
  koopakte_overhandigd: "Koopakte overhandigd",
  bedenktijd: "Bedenktijd koper",
  notaris_gekoppeld: "Notaris gekoppeld",
  voorwaarde_financiering: "Ontbindende voorwaarde: financiering",
  voorwaarde_bouwkundige_keuring: "Ontbindende voorwaarde: bouwkundige keuring",
  voorwaarde_nhg: "Ontbindende voorwaarde: NHG",
  voorwaarde_overig: "Ontbindende voorwaarde",
  bankgarantie: "Bankgarantie bij notaris",
  waarborgsom: "Waarborgsom bij notaris",
  verkocht: "Verkocht",
  courtage_factuur: "Courtagefactuur",
  inspectie: "Inspectie",
  transport: "Transport",
  na_transport: "Na transport",
};
const WHO: Record<AfwikkelingMilestoneType, string> = {
  koopakte_overhandigd: "Makelaar", bedenktijd: "Koper", notaris_gekoppeld: "Makelaar",
  voorwaarde_financiering: "Koper", voorwaarde_bouwkundige_keuring: "Koper", voorwaarde_nhg: "Koper", voorwaarde_overig: "Koper",
  bankgarantie: "Koper", waarborgsom: "Koper", verkocht: "Makelaar", courtage_factuur: "Makelaar", inspectie: "Makelaar en koper",
  transport: "Notaris", na_transport: "Makelaar",
};
const titleOf = (t: MilestoneType): string => (STEP_TITLE as Record<string, string>)[t] ?? t;
const whoOf = (t: MilestoneType): string => (WHO as Record<string, string>)[t] ?? "Makelaar";
export const isConditionType = (t: MilestoneType) => t.startsWith("voorwaarde_");
const DONE: MilestoneStatus[] = ["vervuld", "nvt"];

/** Courtage invoice ladder (A1): concept -> verzonden -> op nota van afrekening -> betaald. */
export const COURTAGE_STAGES = ["concept", "verzonden", "op_nota", "betaald"] as const;
export type CourtageStage = (typeof COURTAGE_STAGES)[number];
export const COURTAGE_LABEL: Record<CourtageStage, string> = { concept: "Concept", verzonden: "Verzonden", op_nota: "Op nota van afrekening", betaald: "Betaald" };

export interface InspectionChecklist {
  meters?: { gas?: string; stroom?: string; water?: string };
  keys?: number | null;
  lijst_van_zaken?: boolean;
  photos?: number;
  signed_by?: string | null;
  signed_at?: string | null;
}
export interface AftercareChecklist { courtage_betaald?: boolean; bord_opgehaald?: boolean; review_gevraagd?: boolean }
export interface MilestoneDetail { courtage?: CourtageStage; inspectie?: InspectionChecklist; nazorg?: AftercareChecklist }

/** What is still missing on the inspection checklist; empty = complete. */
export function inspectionMissing(c: InspectionChecklist | null | undefined): string[] {
  const out: string[] = [];
  const m = c?.meters;
  if (!m?.gas?.trim() || !m?.stroom?.trim() || !m?.water?.trim()) out.push("meterstanden (gas, stroom, water)");
  if (!c?.keys || c.keys < 1) out.push("aantal sleutels");
  if (!c?.lijst_van_zaken) out.push("lijst van zaken doorgelopen");
  if (!c?.photos || c.photos < 1) out.push("foto's");
  if (!c?.signed_by?.trim()) out.push("handtekening");
  return out;
}
export function aftercareMissing(c: AftercareChecklist | null | undefined): string[] {
  const out: string[] = [];
  if (!c?.courtage_betaald) out.push("courtage betaald");
  if (!c?.bord_opgehaald) out.push("bord ophalen");
  if (!c?.review_gevraagd) out.push("reviewverzoek");
  return out;
}

export function evidenceText(m: Pick<TimelineMilestone, "evidence_kind" | "evidence_ref" | "done_at">): string | null {
  if (!m.evidence_kind) return null;
  const kind = m.evidence_kind === "mail" ? "Mail" : m.evidence_kind === "document" ? "Document" : "Datum";
  return m.evidence_ref ? `${kind}: ${m.evidence_ref}` : kind;
}

const effective = (m: Pick<TimelineMilestone, "due_date" | "extended_until">) => m.extended_until ?? m.due_date;

/**
 * One ordered list of steps. Steps without a stored milestone are shown with a computed date (and no action),
 * so the agent sees the whole road. Bedenktijd is left out when the buyer is not a consumer.
 */
export function buildTimeline(deal: TimelineDeal, milestones: TimelineMilestone[], today: ISODate): TimelineStep[] {
  const by = (t: MilestoneType) => milestones.filter((m) => m.type === t);
  const one = (t: MilestoneType) => by(t)[0] ?? null;
  const consumer = deal.buyer_is_consumer !== false;
  const steps: TimelineStep[] = [];

  const push = (type: MilestoneType, m: TimelineMilestone | null, fallbackDate: ISODate | null, action: TimelineStep["action"], titleOverride?: string) => {
    const date = m ? effective(m) : fallbackDate;
    const done = !!m && DONE.includes(m.status);
    const invoked = !!m && m.status === "ingeroepen";
    const state: StepState = invoked ? "ontbonden" : done ? "klaar" : date && date < today ? "te_laat" : "open";
    const cond = isConditionType(type);
    steps.push({
      key: m?.id ?? `${type}-computed`, type, milestoneId: m?.id ?? null,
      title: titleOverride ?? (type === "voorwaarde_overig" && m?.label ? `Ontbindende voorwaarde: ${m.label}` : titleOf(type)),
      date, who: whoOf(type), state, evidence: m ? evidenceText(m) : null,
      action: m && state !== "klaar" && state !== "ontbonden" ? action : null,
      urgency: date && state !== "klaar" && state !== "ontbonden" ? urgency(date, today) : null,
      isCondition: cond,
    });
  };
  const evidenceAction = { kind: "bewijs" as const, label: "Afvinken met bewijs" };

  const deed = one("koopakte_overhandigd");
  push("koopakte_overhandigd", deed, deal.koopakte_date, evidenceAction);

  if (consumer) {
    const bt = one("bedenktijd");
    push("bedenktijd", bt, deal.koopakte_date ? bedenktijd(deal.koopakte_date).end : null, { kind: "bewijs", label: "Bedenktijd verstreken" });
  }
  push("notaris_gekoppeld", one("notaris_gekoppeld"), deal.koopakte_date ? addDays(deal.koopakte_date, 2) : null,
    { kind: "bewijs", label: deal.notary_name ? "Notaris bevestigd" : "Notaris koppelen" });

  const conditions = milestones.filter((m) => isConditionType(m.type)).sort((a, b) => (effective(a) ?? "9").localeCompare(effective(b) ?? "9"));
  for (const c of conditions) push(c.type, c, null, { kind: "bewijs", label: "Vervuld, verlengd of ingeroepen" });

  const guarantee = one("bankgarantie") ?? one("waarborgsom");
  push(guarantee?.type ?? "waarborgsom", guarantee, null, { kind: "bewijs", label: "Ontvangen bij notaris" });

  // "Verkocht" is derived: it is true when every condition is fulfilled and nothing was invoked.
  const invoked = conditions.some((c) => c.status === "ingeroepen");
  const allDone = conditions.length > 0 && conditions.every((c) => DONE.includes(c.status));
  const btDone = !consumer || (one("bedenktijd") ? DONE.includes(one("bedenktijd")!.status) : false);
  const lastCond = conditions.map(effective).filter(Boolean).sort().pop() ?? null;
  steps.push({
    key: "verkocht-derived", type: "verkocht", milestoneId: null, title: STEP_TITLE.verkocht, date: lastCond, who: WHO.verkocht,
    state: invoked ? "ontbonden" : allDone && btDone ? "klaar" : lastCond && lastCond < today ? "te_laat" : "open",
    evidence: allDone && btDone ? "Alle voorwaarden vervuld" : null, action: null, urgency: null, isCondition: false,
  });

  const cf = one("courtage_factuur");
  const stage = cf?.detail?.courtage ?? "concept";
  push("courtage_factuur", cf, deal.transfer_date ? addDays(deal.transfer_date, -7) : null,
    { kind: "courtage", label: stage === "betaald" ? "Betaald" : `Volgende: ${COURTAGE_LABEL[COURTAGE_STAGES[COURTAGE_STAGES.indexOf(stage) + 1] ?? "betaald"]}` },
    `Courtagefactuur: ${COURTAGE_LABEL[stage].toLowerCase()}`);
  push("inspectie", one("inspectie"), deal.transfer_date ? previousWorkingDay(deal.transfer_date) : null, { kind: "inspectie", label: "Inspectie invullen" });
  push("transport", one("transport"), deal.transfer_date, { kind: "bewijs", label: "Akte getekend" });
  const nt = one("na_transport");
  push("na_transport", nt, deal.transfer_date ? addDays(deal.transfer_date, 7) : null, { kind: "nazorg", label: "Nazorg afronden" });
  return steps;
}

/** The first step that still has to happen (not klaar, not ontbonden). */
export function nextStep(steps: TimelineStep[]): TimelineStep | null {
  return steps.find((s) => (s.state === "open" || s.state === "te_laat") && s.type !== "verkocht") ?? null;
}

// ---------------------------------------------------------------------------------------------------------
// A1: milestones created at Koopakte, with dates from the deed
// ---------------------------------------------------------------------------------------------------------
export interface DeedInput {
  koopakte_date: ISODate; transfer_date: ISODate | null; buyer_is_consumer?: boolean;
  financiering_until?: ISODate | null; keuring_until?: ISODate | null; waarborgsom_until?: ISODate | null;
}
export interface NewMilestone { type: MilestoneType; due_date: ISODate | null; status: "open" | "vervuld"; evidence_kind?: "datum"; evidence_ref?: string; done_at?: string }

/** Defaults at Koopakte. Conditions default to 4 and 2 weeks after the deed unless the deed says otherwise. */
export function milestonesForDeed(d: DeedInput): NewMilestone[] {
  const out: NewMilestone[] = [{ type: "koopakte_overhandigd", due_date: d.koopakte_date, status: "vervuld", evidence_kind: "datum", evidence_ref: "Koopakte overhandigd", done_at: d.koopakte_date }];
  const bt = bedenktijd(d.koopakte_date).end;
  if (d.buyer_is_consumer !== false) out.push({ type: "bedenktijd", due_date: bt, status: "open" });
  out.push({ type: "notaris_gekoppeld", due_date: addDays(d.koopakte_date, 2), status: "open" });
  out.push({ type: "voorwaarde_financiering", due_date: d.financiering_until ?? addDays(d.koopakte_date, 28), status: "open" });
  out.push({ type: "voorwaarde_bouwkundige_keuring", due_date: d.keuring_until ?? addDays(d.koopakte_date, 14), status: "open" });
  out.push({ type: "waarborgsom", due_date: d.waarborgsom_until ?? addDays(bt, 10), status: "open" });
  if (d.transfer_date) {
    out.push({ type: "courtage_factuur", due_date: addDays(d.transfer_date, -7), status: "open" });
    out.push({ type: "inspectie", due_date: previousWorkingDay(d.transfer_date), status: "open" });
    out.push({ type: "transport", due_date: d.transfer_date, status: "open" });
    out.push({ type: "na_transport", due_date: addDays(d.transfer_date, 7), status: "open" });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// A3: moving the transfer date
// ---------------------------------------------------------------------------------------------------------
export interface DatePatch { id: string; type: MilestoneType; from: ISODate | null; to: ISODate }
/** Open milestones that follow the transfer date: inspection (1 working day before), invoice (7 days before), transport, nazorg (7 days after). */
export function rescheduleForTransfer(milestones: Pick<Milestone, "id" | "type" | "status" | "due_date">[], newTransfer: ISODate): DatePatch[] {
  const target: Partial<Record<MilestoneType, ISODate>> = {
    transport: newTransfer, inspectie: previousWorkingDay(newTransfer), courtage_factuur: addDays(newTransfer, -7), na_transport: addDays(newTransfer, 7),
  };
  return milestones
    .filter((m) => target[m.type] && (m.status === "open" || m.status === "verlopen") && m.due_date !== target[m.type])
    .map((m) => ({ id: m.id, type: m.type, from: m.due_date, to: target[m.type]! }));
}

// ---------------------------------------------------------------------------------------------------------
// A3: dissolution
// ---------------------------------------------------------------------------------------------------------
export type DissolutionReason = "voorwaarde" | "bedenktijd";
export interface BidLite { id: string; contact_id: string | null; amount: number; status: string; created_at: string }
export interface DissolutionPlan {
  /** The deal goes back to the marketing phase ("te koop"). History stays: nothing is deleted. */
  stage: DealStage;
  buyerCleared: boolean;
  milestonePatch: { type: MilestoneType; status: MilestoneStatus }[];
  /** Earlier bidders to call, highest bid first, without the buyer who dissolved. */
  callSuggestions: { contactId: string; amount: number }[];
  eventKind: string;
}
export function dissolutionPlan(reason: DissolutionReason, buyerId: string | null, bids: BidLite[], milestones: Pick<Milestone, "type" | "status">[], conditionType?: MilestoneType): DissolutionPlan {
  const best = new Map<string, number>();
  for (const b of bids) if (b.contact_id && b.contact_id !== buyerId && b.status !== "ingetrokken") best.set(b.contact_id, Math.max(best.get(b.contact_id) ?? 0, b.amount));
  const patch: DissolutionPlan["milestonePatch"] = [];
  if (reason === "bedenktijd") patch.push({ type: "bedenktijd", status: "ingeroepen" });
  else if (conditionType) patch.push({ type: conditionType, status: "ingeroepen" });
  // Everything after the dissolution no longer applies.
  for (const m of milestones) if (AFWIKKELING_TYPES.includes(m.type) && !DONE.includes(m.status) && m.status !== "ingeroepen" && !patch.some((p) => p.type === m.type)) patch.push({ type: m.type, status: "nvt" });
  return {
    stage: "bezichtiging", buyerCleared: true, milestonePatch: patch,
    callSuggestions: Array.from(best).map(([contactId, amount]) => ({ contactId, amount })).sort((a, b) => b.amount - a.amount),
    eventKind: reason === "bedenktijd" ? "ontbonden_bedenktijd" : "ontbonden_voorwaarde",
  };
}

export interface DissolvedDeal { address: string; sellerId: string | null; buyerId: string | null; date: ISODate; reason: DissolutionReason }
/** Warns when the same parties sign again for the same home after a bedenktijd dissolution. */
export function sameHomeAgain(candidate: { address: string | null; sellerId: string | null; buyerId: string | null }, history: DissolvedDeal[]): string | null {
  if (!candidate.address || !candidate.sellerId || !candidate.buyerId) return null;
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const hit = history.find((h) => h.reason === "bedenktijd" && h.sellerId === candidate.sellerId && h.buyerId === candidate.buyerId && norm(h.address) === norm(candidate.address!));
  return hit ? `Let op: dezelfde koper en verkoper hebben voor ${candidate.address} eerder getekend en de koop is ontbonden in de bedenktijd (${hit.date}). Controleer of dit niet bedoeld is om de bedenktijd te omzeilen.` : null;
}

// ---------------------------------------------------------------------------------------------------------
// A4: "bedenktijd verstreken"
// ---------------------------------------------------------------------------------------------------------
export type BedenktijdState = "geen" | "gevraagd" | "nee" | "ontbonden" | "verzonden";
export interface BedenktijdEvent { kind: string; at: string }
/** The state of the message flow from the deal events (latest relevant event wins; ontbonden and verzonden are final). */
export function bedenktijdState(events: BedenktijdEvent[]): BedenktijdState {
  let state: BedenktijdState = "geen";
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (state === "ontbonden" || state === "verzonden") break;
    if (e.kind === "bedenktijd_gevraagd") state = "gevraagd";
    else if (e.kind === "bedenktijd_geen_ontbinding") state = "nee";
    else if (e.kind === "ontbonden_bedenktijd") state = "ontbonden";
    else if (e.kind === "bedenktijd_verzonden") state = "verzonden";
  }
  return state;
}

export const ASK_TIME = "08:30";
export const SEND_TIME = "09:00";
export type BedenktijdAction = "wacht" | "vraag" | "verstuur" | "niets";

/**
 * What the scheduler (or the screen) should do now. `end` is the last day of the bedenktijd; `localDate` and
 * `localTime` are Amsterdam time. Missed runs catch up: from the message day on, every later run still asks or sends.
 * - Ja (ontbonden): nothing is ever sent.
 * - Nee: both messages go out from 09:00.
 * - No answer: stays a draft, unless the office chose "altijd automatisch versturen, tenzij ik een ontbinding registreer".
 */
export function bedenktijdAction(input: { end: ISODate; localDate: ISODate; localTime: string; state: BedenktijdState; autoSend: boolean }): BedenktijdAction {
  const day = messageDay(input.end);
  if (input.state === "ontbonden" || input.state === "verzonden") return "niets";
  const askReady = input.localDate > day || (input.localDate === day && input.localTime >= ASK_TIME);
  if (!askReady) return "wacht";
  const sendReady = input.localDate > day || input.localTime >= SEND_TIME;
  if (input.state === "nee" && sendReady) return "verstuur";
  if (input.state === "geen") return input.autoSend && sendReady ? "verstuur" : "vraag";
  if (input.state === "gevraagd" && input.autoSend && sendReady) return "verstuur";
  return "wacht";
}

export interface MessageContext {
  buyerName: string; sellerName: string; address: string; agentName: string; notary: string | null;
  transferDate: ISODate | null; end: ISODate; sendDate: ISODate;
  /** Conditions that are still open, including bankgarantie/waarborgsom. */
  open: { type: MilestoneType; label: string; date: ISODate }[];
}

const MONTHS = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const WEEKDAYS = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
/** "woensdag 16 december 2026" */
export function longDate(iso: ISODate): string {
  const d = parseISO(iso);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "gisteren" when the message goes out the day after the end, otherwise the weekday ("vrijdag 18 december"). */
export function whenEnded(end: ISODate, sendDate: ISODate): string {
  if (daysBetween(end, sendDate) === 1) return "gisteren";
  const d = parseISO(end);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export const DEFAULT_TEMPLATES = {
  buyer: `Beste {naam},

De wettelijke bedenktijd voor de aankoop van {adres} is {gisteren} om 23:59 verstreken. De koop staat daarmee vast{#voorwaarden}, behalve de ontbindende voorwaarden die we hebben afgesproken{/voorwaarden}.

De volgende stappen:
{stappen}

Vragen? Bel of app mij gerust.
{makelaar}`,
  seller: `Beste {naam},

De bedenktijd van de koper voor {adres} is verstreken zonder dat de koper de koop heeft ontbonden.{#voorwaarden} Er lopen nog ontbindende voorwaarden tot en met {laatste_voorwaarde}; daarna is de verkoop definitief. Ik houd je op de hoogte.{/voorwaarden}
{#overdracht}
De overdracht staat gepland op {overdracht} bij {notaris}.
{/overdracht}
{makelaar}`,
};
export type Templates = { buyer: string; seller: string };
export const PLACEHOLDERS = ["naam", "adres", "gisteren", "stappen", "laatste_voorwaarde", "overdracht", "notaris", "makelaar"];

/** Tiny template engine: {name} placeholders and {#block}...{/block} sections that vanish when the block is empty. */
export function renderTemplate(tpl: string, values: Record<string, string>, blocks: Record<string, boolean>): string {
  const withBlocks = tpl.replace(/\{#(\w+)\}([\s\S]*?)\{\/\1\}/g, (_m, name: string, inner: string) => (blocks[name] ? inner : ""));
  const filled = withBlocks.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
  return filled.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

export interface BedenktijdMessages { buyer: { subject: string; body: string }; seller: { subject: string; body: string } }
const first = (n: string) => n.trim().split(/\s+/)[0] || "relatie";

/** Both drafts. Only open conditions are listed; with none open the conditions sentences are dropped. */
export function bedenktijdMessages(c: MessageContext, templates: Partial<Templates> = {}): BedenktijdMessages {
  const open = [...c.open].sort((a, b) => a.date.localeCompare(b.date));
  const conditions = open.filter((o) => isConditionType(o.type));
  const lines = open.map((o) => `- ${o.label} tot en met ${longDate(o.date)}`);
  if (c.transferDate) lines.push(`- Overdracht${c.notary ? ` bij ${c.notary}` : ""} op ${longDate(c.transferDate)}`);
  const blocks = { voorwaarden: conditions.length > 0, overdracht: !!c.transferDate };
  const values = (name: string) => ({
    naam: first(name), adres: c.address, gisteren: whenEnded(c.end, c.sendDate), stappen: lines.join("\n"),
    laatste_voorwaarde: conditions.length ? longDate(conditions[conditions.length - 1]!.date) : "",
    overdracht: c.transferDate ? longDate(c.transferDate) : "", notaris: c.notary ?? "de notaris", makelaar: c.agentName,
  });
  const t = { ...DEFAULT_TEMPLATES, ...templates };
  return {
    buyer: { subject: `Bedenktijd verstreken: ${c.address}`, body: renderTemplate(t.buyer, values(c.buyerName), blocks) },
    seller: { subject: `Bedenktijd koper verstreken: ${c.address}`, body: renderTemplate(t.seller, values(c.sellerName), blocks) },
  };
}

/** Rejects a template that would send a literal "{placeholder}" because of a typo. */
export function templateProblems(tpl: string): string[] {
  const names = Array.from(tpl.matchAll(/\{[#/]?(\w+)\}/g)).map((m) => m[1]!);
  const known = new Set([...PLACEHOLDERS, "voorwaarden", "overdracht"]);
  return Array.from(new Set(names.filter((n) => !known.has(n)))).map((n) => `Onbekende plaatshouder {${n}}`);
}

// ---------------------------------------------------------------------------------------------------------
// A5: Afwikkeling deze week
// ---------------------------------------------------------------------------------------------------------
export interface WeekRow {
  dealId: string; address: string; tone: "green" | "amber" | "red";
  /** The milestone that is missing or due next. */
  milestoneId: string | null; type: MilestoneType; title: string; date: ISODate; detail: string;
}
export function weekRows(deals: (TimelineDeal & { city?: string | null })[], milestones: (TimelineMilestone & { deal_id: string })[], today: ISODate, horizonDays = 7): WeekRow[] {
  const rows: WeekRow[] = [];
  for (const deal of deals) {
    if (deal.stage === "gesloten" || !deal.koopakte_date) continue;
    const ms = milestones.filter((m) => m.deal_id === deal.id);
    if (ms.length === 0) continue;
    const next = nextStep(buildTimeline(deal, ms, today));
    if (!next?.date || !next.milestoneId) continue;
    const late = next.date < today;
    if (!late && daysBetween(today, next.date) > horizonDays) continue;
    const u = urgency(next.date, today);
    const left = workingDaysUntil(today, next.date);
    rows.push({
      dealId: deal.id, address: deal.address ?? "Onbekend adres", tone: u === "te_laat" || u === "red" ? "red" : u === "amber" ? "amber" : "green",
      milestoneId: next.milestoneId, type: next.type, title: next.title, date: next.date,
      detail: late ? `${workingDaysUntil(next.date, today)} werkdag${workingDaysUntil(next.date, today) === 1 ? "" : "en"} te laat` : left === 0 ? "vandaag" : `over ${left} werkdag${left === 1 ? "" : "en"}`,
    });
  }
  const rank = { red: 0, amber: 1, green: 2 } as const;
  return rows.sort((a, b) => rank[a.tone] - rank[b.tone] || a.date.localeCompare(b.date) || a.address.localeCompare(b.address));
}
