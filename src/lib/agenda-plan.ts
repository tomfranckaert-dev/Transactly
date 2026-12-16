/**
 * The agenda (K1): every date an estate agent plans around, from first contact to aftercare, in one list.
 * Pure: no database, no clock. Inputs are plain rows; `today` is passed in. Dates are "YYYY-MM-DD", times local
 * (Europe/Amsterdam) "HH:MM".
 *
 * Sources: viewings, appointments (things with a time), milestones (deadlines without a time), and a few
 * dates that follow from other dates (follow-ups after a waardebepaling, price evaluation after 6 weeks without a
 * bid, the weekly seller feedback and report, aftercare after 1 and 5 years, Wwft ID verification before the deed).
 */
import { addDays, parseISO, type ISODate } from "./dates";
import { localParts, MILESTONE_LABEL } from "./agenda";
import type { MilestoneStatus, MilestoneType } from "@/types/database";

export type Phase = "acquisitie" | "voorbereiding" | "verkoop" | "afwikkeling" | "nazorg" | "huur" | "wwft";
export const PHASES: readonly Phase[] = ["acquisitie", "voorbereiding", "verkoop", "afwikkeling", "nazorg", "huur", "wwft"];
export const PHASE_LABEL: Record<Phase, string> = {
  acquisitie: "Acquisitie", voorbereiding: "Voorbereiding", verkoop: "Verkoop", afwikkeling: "Afwikkeling", nazorg: "Nazorg", huur: "Huur", wwft: "Wwft",
};

export type AppointmentType =
  | "waardebepaling" | "intakegesprek" | "fotograaf" | "meting" | "energielabel_opname" | "open_huis"
  | "bouwkundige_keuring" | "taxatie" | "inspectie" | "sleuteloverdracht" | "terugbelafspraak";
export const APPOINTMENT_TYPES: readonly AppointmentType[] = ["waardebepaling", "intakegesprek", "fotograaf", "meting", "energielabel_opname", "open_huis", "bouwkundige_keuring", "taxatie", "inspectie", "sleuteloverdracht", "terugbelafspraak"];
export const APPOINTMENT_LABEL: Record<AppointmentType, string> = {
  waardebepaling: "Waardebepaling", intakegesprek: "Intakegesprek", fotograaf: "Fotograaf", meting: "Meting (NEN 2580)", energielabel_opname: "Energielabel-opname",
  open_huis: "Open huis", bouwkundige_keuring: "Bouwkundige keuring (koper)", taxatie: "Taxatie (koper)", inspectie: "Inspectie", sleuteloverdracht: "Sleuteloverdracht", terugbelafspraak: "Terugbelafspraak",
};
const APPOINTMENT_PHASE: Record<AppointmentType, Phase> = {
  waardebepaling: "acquisitie", intakegesprek: "acquisitie", terugbelafspraak: "acquisitie",
  fotograaf: "voorbereiding", meting: "voorbereiding", energielabel_opname: "voorbereiding",
  open_huis: "verkoop",
  bouwkundige_keuring: "afwikkeling", taxatie: "afwikkeling", inspectie: "afwikkeling", sleuteloverdracht: "afwikkeling",
};
/** Arranged by the buyer: shown for information, the agent does not attend or act. */
export const INFO_ONLY: readonly AppointmentType[] = ["bouwkundige_keuring", "taxatie"];
/** Deal tab per appointment type. */
const APPOINTMENT_SECTION: Record<AppointmentType, string> = {
  waardebepaling: "verkoper", intakegesprek: "verkoper", terugbelafspraak: "verkoper", fotograaf: "marketing", meting: "marketing", energielabel_opname: "documenten",
  open_huis: "bezichtigingen", bouwkundige_keuring: "afwikkeling", taxatie: "afwikkeling", inspectie: "afwikkeling", sleuteloverdracht: "afwikkeling",
};

export interface PlanDeal {
  id: string; address: string | null; title: string | null; city?: string | null; stage: string; agent_id?: string | null;
  transfer_date: ISODate | null; koopakte_date?: ISODate | null; transaction_type?: string | null; seller_id?: string | null; buyer_id?: string | null;
}
export interface PlanViewing { id: string; deal_id: string; scheduled_at: string; status: string | null }
export interface PlanAppointment {
  id: string; deal_id: string | null; contact_id: string | null; agent_id: string | null; type: AppointmentType;
  starts_at: string; ends_at: string; location: string | null; status: "gepland" | "gedaan" | "geannuleerd"; note: string | null;
}
export interface PlanMilestone { id: string; deal_id: string; type: MilestoneType; label: string | null; due_date: ISODate | null; extended_until: ISODate | null; status: MilestoneStatus }
export interface PlanBid { deal_id: string; status: string }
export interface WwftOpen { dealId: string; party: "verkoper" | "koper"; deadline: ISODate }
export interface PlanInput {
  deals: PlanDeal[]; viewings: PlanViewing[]; milestones: PlanMilestone[]; appointments: PlanAppointment[];
  bids?: PlanBid[]; wwftOpen?: WwftOpen[]; contactNames?: Record<string, string>;
}

export type PlanState = "open" | "te_laat" | "klaar";
export interface PlanItem {
  id: string; dealId: string | null; contactId: string | null; agentId: string | null;
  address: string; label: string; phase: Phase; date: ISODate; time: string | null; endTime: string | null; location: string | null;
  state: PlanState; kind: "afspraak" | "deadline" | "opvolging" | "info";
  section: string; href: string; note: string | null; warning: string | null;
}

/** Deal tab or Relaties page that shows this item. */
export const itemHref = (dealId: string | null, section: string): string => (dealId && section !== "relaties" ? `/dashboard/${dealId}?section=${section}` : "/dashboard/relaties");

// Milestones that are plain deadlines for the agent: phase, label, deal tab
const PLAN_MS: Partial<Record<MilestoneType, { phase: Phase; label: string; section: string }>> = {
  opdracht_getekend: { phase: "acquisitie", label: "Bemiddelingsopdracht getekend", section: "documenten" },
  opdracht_einde: { phase: "acquisitie", label: "Looptijd opdracht eindigt", section: "documenten" },
  plattegrond_klaar: { phase: "voorbereiding", label: "Plattegrond klaar", section: "marketing" },
  energielabel_aanvragen: { phase: "voorbereiding", label: "Energielabel aanvragen", section: "documenten" },
  energielabel_geldig_tot: { phase: "voorbereiding", label: "Energielabel geldig tot", section: "documenten" },
  vragenlijst_retour: { phase: "voorbereiding", label: "Vragenlijst retour van verkoper", section: "documenten" },
  lijst_van_zaken_retour: { phase: "voorbereiding", label: "Lijst van zaken retour van verkoper", section: "documenten" },
  bord_plaatsen: { phase: "voorbereiding", label: "Bord plaatsen", section: "marketing" },
  live_funda: { phase: "voorbereiding", label: "Live op Funda", section: "marketing" },
  bieddeadline: { phase: "verkoop", label: "Bieddeadline", section: "biedingen" },
  concept_akte: { phase: "afwikkeling", label: "Concept-akte ontvangen", section: "afwikkeling" },
  nota_afrekening: { phase: "afwikkeling", label: "Nota van afrekening ontvangen (controleer de courtage)", section: "afwikkeling" },
  bord_ophalen: { phase: "nazorg", label: "Bord ophalen", section: "afwikkeling" },
  reviewverzoek: { phase: "nazorg", label: "Reviewverzoek versturen", section: "afwikkeling" },
  huur_ingang: { phase: "huur", label: "Ingangsdatum huur", section: "overzicht" },
  huur_einde: { phase: "huur", label: "Einde huur (opzegtermijn loopt eerder af)", section: "overzicht" },
  na_transport: { phase: "nazorg", label: "Nazorg afronden", section: "afwikkeling" },
};
const AFWIKKELING_PHASE_TYPES: MilestoneType[] = ["koopakte_overhandigd", "bedenktijd", "notaris_gekoppeld", "voorwaarde_financiering", "voorwaarde_bouwkundige_keuring", "voorwaarde_nhg", "voorwaarde_overig", "bankgarantie", "waarborgsom", "courtage_factuur", "inspectie", "transport"];
const DONE_STATUS: MilestoneStatus[] = ["vervuld", "nvt", "ingeroepen"];

export const PRICE_EVALUATION_DAYS = 42;
export const FOLLOW_UP_DAYS = [2, 7, 14] as const;
export const VIEWING_MINUTES = 30;
export const TIGHT_GAP_MINUTES = 30;

const addYears = (iso: ISODate, n: number): ISODate => {
  const d = parseISO(iso);
  const y = d.getUTCFullYear() + n;
  // 29 February in a non-leap year becomes 28 February
  const last = new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate();
  return `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d.getUTCDate(), last)).padStart(2, "0")}`;
};
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** The Monday on or before `iso`. */
export const weekStart = (iso: ISODate): ISODate => addDays(iso, -((parseISO(iso).getUTCDay() + 6) % 7));
/** The next date on or after `iso` that falls on `weekday` (0 = Sunday ... 6 = Saturday). */
const nextWeekday = (iso: ISODate, weekday: number): ISODate => addDays(iso, (weekday - parseISO(iso).getUTCDay() + 7) % 7);

export function buildPlan(input: PlanInput, today: ISODate, timeZone = "Europe/Amsterdam"): PlanItem[] {
  const dealById = new Map(input.deals.map((d) => [d.id, d]));
  const addr = (id: string | null) => (id ? (dealById.get(id)?.address ?? dealById.get(id)?.title ?? "Onbekend adres") : "");
  const items: PlanItem[] = [];
  const add = (i: Omit<PlanItem, "href" | "warning" | "contactId" | "agentId" | "kind" | "note" | "endTime" | "location"> & Partial<Pick<PlanItem, "contactId" | "agentId" | "kind" | "note" | "endTime" | "location" | "warning">>) => {
    items.push({ contactId: null, agentId: i.dealId ? (dealById.get(i.dealId)?.agent_id ?? null) : null, kind: "deadline", note: null, endTime: null, location: null, warning: null, ...i, href: itemHref(i.dealId, i.section) });
  };
  const stateOf = (date: ISODate, done: boolean): PlanState => (done ? "klaar" : date < today ? "te_laat" : "open");

  // Viewings
  for (const v of input.viewings) {
    if (!dealById.has(v.deal_id) || v.status === "geannuleerd") continue;
    const { date, time } = localParts(v.scheduled_at, timeZone);
    add({
      id: `v-${v.id}`, dealId: v.deal_id, address: addr(v.deal_id), label: "Bezichtiging", phase: "verkoop", date, time,
      endTime: hhmm(minutes(time) + VIEWING_MINUTES), location: addr(v.deal_id), state: date < today || v.status === "afgerond" ? "klaar" : "open", kind: "afspraak", section: "bezichtigingen",
    });
  }

  // Appointments
  for (const a of input.appointments) {
    if (a.status === "geannuleerd") continue;
    const s = localParts(a.starts_at, timeZone), e = localParts(a.ends_at, timeZone);
    const info = INFO_ONLY.includes(a.type);
    const who = a.contact_id ? input.contactNames?.[a.contact_id] : undefined;
    add({
      id: `a-${a.id}`, dealId: a.deal_id, contactId: a.contact_id, agentId: a.agent_id ?? (a.deal_id ? dealById.get(a.deal_id)?.agent_id ?? null : null),
      address: a.deal_id ? addr(a.deal_id) : (who ?? a.location ?? "Zonder dossier"), label: APPOINTMENT_LABEL[a.type] + (info ? " (info)" : ""),
      phase: APPOINTMENT_PHASE[a.type], date: s.date, time: s.time, endTime: e.date === s.date ? e.time : null, location: a.location ?? (a.deal_id ? addr(a.deal_id) : null),
      state: stateOf(s.date, a.status === "gedaan" || s.date < today), kind: info ? "info" : "afspraak", section: a.deal_id ? APPOINTMENT_SECTION[a.type] : "relaties", note: a.note,
    });
  }

  // Follow-up after a waardebepaling without an assignment: 2, 7 and 14 days later
  const signed = new Set(input.milestones.filter((m) => m.type === "opdracht_getekend" && m.status === "vervuld").map((m) => m.deal_id));
  for (const a of input.appointments) {
    if (a.type !== "waardebepaling" || a.status === "geannuleerd") continue;
    if (a.deal_id && (signed.has(a.deal_id) || dealById.get(a.deal_id)?.stage !== "lead")) continue;
    const base = localParts(a.starts_at, timeZone).date;
    const who = a.contact_id ? input.contactNames?.[a.contact_id] : undefined;
    for (const n of FOLLOW_UP_DAYS) {
      const date = addDays(base, n);
      if (date < today) continue;
      add({
        id: `f-${a.id}-${n}`, dealId: a.deal_id, contactId: a.contact_id, address: a.deal_id ? addr(a.deal_id) : (who ?? a.location ?? "Zonder dossier"),
        label: `Opvolgen waardeadvies (na ${n} dagen)`, phase: "acquisitie", date, time: null, state: "open", kind: "opvolging", section: a.deal_id ? "verkoper" : "relaties",
      });
    }
  }

  // Milestones
  const transferOf = (dealId: string) => dealById.get(dealId)?.transfer_date ?? null;
  const live = new Map<string, ISODate>();
  for (const m of input.milestones) {
    const deal = dealById.get(m.deal_id);
    if (!deal) continue;
    const date = m.extended_until ?? m.due_date;
    if (m.type === "live_funda" && date) live.set(m.deal_id, date);
    if (!date) continue;
    const meta = PLAN_MS[m.type];
    const phase = meta?.phase ?? (AFWIKKELING_PHASE_TYPES.includes(m.type) ? "afwikkeling" : null);
    if (!phase) continue; // "verkocht" is derived on the afwikkeling tab
    let warning: string | null = null;
    let note: string | null = m.status === "verlengd" && m.due_date ? `Verlengd, was ${m.due_date}` : null;
    if (m.type === "energielabel_geldig_tot") {
      const tr = transferOf(m.deal_id);
      if (tr && date < tr) warning = "Het energielabel verloopt vóór de geplande overdracht";
      else if (date < today) warning = "Het energielabel is verlopen";
    }
    if (m.type === "huur_einde") note = `Opzeggen uiterlijk ${addDays(date, -30)}`;
    add({
      id: `m-${m.id}`, dealId: m.deal_id, address: addr(m.deal_id), label: m.label ?? meta?.label ?? MILESTONE_LABEL[m.type] ?? m.type, phase, date, time: null,
      state: stateOf(date, DONE_STATUS.includes(m.status)), section: meta?.section ?? "afwikkeling", note, warning,
    });
  }

  // Price evaluation: 6 weeks online without a bid
  const withBid = new Set((input.bids ?? []).filter((b) => b.status !== "ingetrokken").map((b) => b.deal_id));
  for (const [dealId, liveDate] of Array.from(live)) {
    const deal = dealById.get(dealId)!;
    if (!["lead", "bezichtiging"].includes(deal.stage) || withBid.has(dealId)) continue;
    const date = addDays(liveDate, PRICE_EVALUATION_DAYS);
    add({ id: `p-${dealId}`, dealId, address: addr(dealId), label: "Prijsevaluatie: 6 weken online zonder bod", phase: "verkoop", date, time: null, state: stateOf(date, false), kind: "opvolging", section: "biedingen" });
  }

  // Weekly feedback to the seller (Monday) and the seller report (Friday) for listed homes: the next one of each
  for (const d of input.deals) {
    const liveDate = live.get(d.id);
    if (!liveDate || liveDate > today || !["bezichtiging", "bod"].includes(d.stage)) continue;
    for (const [label, weekday, section, key] of [["Feedback naar verkoper", 1, "bezichtigingen", "fb"], ["Verkopersrapport", 5, "verkoper", "rp"]] as const) {
      for (let w = 0; w < 1; w++) {
        const date = addDays(nextWeekday(today, weekday), 7 * w);
        add({ id: `${key}-${d.id}-${date}`, dealId: d.id, address: addr(d.id), label, phase: "verkoop", date, time: null, state: "open", kind: "opvolging", section });
      }
    }
  }

  // Aftercare: 1 year and 5 years after the transfer (5 years links to the Relaties anniversaries)
  for (const d of input.deals) {
    if (!d.transfer_date || d.transaction_type === "huur" || !["overdracht", "gesloten"].includes(d.stage)) continue;
    const one = addYears(d.transfer_date, 1), five = addYears(d.transfer_date, 5);
    add({ id: `n1-${d.id}`, dealId: d.id, address: addr(d.id), label: "Nazorg na 1 jaar", phase: "nazorg", date: one, time: null, state: stateOf(one, false), kind: "opvolging", section: "afwikkeling" });
    add({ id: `n5-${d.id}`, dealId: d.id, address: addr(d.id), label: "5 jaar na aankoop (jubileum)", phase: "nazorg", date: five, time: null, state: stateOf(five, false), kind: "opvolging", section: "relaties" });
  }

  // Wwft: ID verification must be complete before the deed
  for (const w of input.wwftOpen ?? []) {
    if (!dealById.has(w.dealId)) continue;
    add({ id: `w-${w.dealId}-${w.party}`, dealId: w.dealId, address: addr(w.dealId), label: `ID-verificatie ${w.party}`, phase: "wwft", date: w.deadline, time: null, state: stateOf(w.deadline, false), section: "wwft" });
  }

  return items.sort((a, b) => (a.date + (a.time ?? "00:00")).localeCompare(b.date + (b.time ?? "00:00")) || a.address.localeCompare(b.address) || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------------------------------------
export interface PlanFilter { phase?: Phase | null; agentId?: string | null; dealId?: string | null }
/** `agentId` "geen" selects items of deals without an assigned agent. */
export function filterPlan(items: PlanItem[], f: PlanFilter): PlanItem[] {
  return items.filter((i) =>
    (!f.phase || i.phase === f.phase) && (!f.dealId || i.dealId === f.dealId) &&
    (!f.agentId || (f.agentId === "geen" ? !i.agentId : i.agentId === f.agentId)));
}
export function phaseCounts(items: PlanItem[]): Record<Phase, number> {
  const out = Object.fromEntries(PHASES.map((p) => [p, 0])) as Record<Phase, number>;
  for (const i of items) if (i.state !== "klaar") out[i.phase]++;
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Week view
// ---------------------------------------------------------------------------------------------------------
export interface Gap { from: string; to: string; minutes: number; tight: boolean; overlap: boolean }
/** `gaps` is keyed by the id of the item the gap follows (per agent: two agents can be busy at the same time). */
export interface DayColumn { date: ISODate; allDay: PlanItem[]; timed: PlanItem[]; gaps: Record<string, Gap> }

/**
 * Free time between consecutive timed items of one day. A gap under 30 minutes between two items in different
 * places is "krap". Items that run into each other are an overlap.
 */
export function gapsOf(timed: PlanItem[]): Gap[] {
  const out: Gap[] = [];
  for (let i = 0; i + 1 < timed.length; i++) {
    const a = timed[i]!, b = timed[i + 1]!;
    if (!a.endTime || !b.time) continue;
    const m = minutes(b.time) - minutes(a.endTime);
    const differentPlace = (a.location ?? a.address) !== (b.location ?? b.address);
    out.push({ from: a.endTime, to: b.time, minutes: m, overlap: m < 0, tight: m >= 0 && m < TIGHT_GAP_MINUTES && differentPlace });
  }
  return out;
}

export function weekGrid(items: PlanItem[], anchor: ISODate): DayColumn[] {
  const start = weekStart(anchor);
  return Array.from({ length: 7 }, (_, n) => {
    const date = addDays(start, n);
    const day = items.filter((i) => i.date === date);
    const timed = day.filter((i) => i.time).sort((a, b) => a.time!.localeCompare(b.time!));
    const gaps: Record<string, Gap> = {};
    const byAgent = new Map<string, PlanItem[]>();
    for (const i of timed) { const k = i.agentId ?? "-"; byAgent.set(k, [...(byAgent.get(k) ?? []), i]); }
    byAgent.forEach((list) => gapsOf(list).forEach((g, n) => { gaps[list[n]!.id] = g; }));
    return { date, allDay: day.filter((i) => !i.time), timed, gaps };
  });
}

// ---------------------------------------------------------------------------------------------------------
// New appointment: overlap check for the same agent
// ---------------------------------------------------------------------------------------------------------
export function overlapWarning(
  candidate: { agentId: string | null; date: ISODate; start: string; end: string; ignoreId?: string },
  items: PlanItem[],
): string | null {
  if (minutes(candidate.end) <= minutes(candidate.start)) return "Het einde ligt voor het begin.";
  const hit = items.find((i) =>
    i.time && i.endTime && i.date === candidate.date && i.state !== "klaar" && i.kind !== "info" && i.id !== candidate.ignoreId &&
    (candidate.agentId === null || i.agentId === null || i.agentId === candidate.agentId) &&
    minutes(i.time) < minutes(candidate.end) && minutes(candidate.start) < minutes(i.endTime));
  return hit ? `Overlapt met ${hit.label.toLowerCase()} bij ${hit.address} (${hit.time}-${hit.endTime}).` : null;
}

/** Local start and end time to UTC ISO strings for the database. */
export function localToUtc(date: ISODate, time: string, timeZone = "Europe/Amsterdam"): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = localParts(guess.toISOString(), timeZone);
  const shown = new Date(`${p.date}T${p.time}:00Z`).getTime();
  return new Date(guess.getTime() - (shown - guess.getTime())).toISOString();
}
