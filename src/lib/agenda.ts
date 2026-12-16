/**
 * Agenda: one time-ordered list of everything that happens on the agent's deals —
 * viewings and every step of the afwikkeling (bedenktijd, conditions, bankgarantie/waarborgsom,
 * notary, commission invoice, inspection, transfer). Pure: no database, no clock.
 */
import type { MilestoneType, MilestoneStatus } from "@/types/database";

export type AgendaKind = "bezichtiging" | "afwikkeling" | "transport";
export type AgendaState = "open" | "te_laat" | "klaar";

export interface AgendaItem {
  id: string;
  dealId: string;
  address: string;
  kind: AgendaKind;
  label: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local time HH:MM for viewings, null for all-day deadlines. */
  time: string | null;
  state: AgendaState;
  /** Deal tab that shows this item. */
  section: "bezichtigingen" | "voorwaarden" | "overdracht" | "overzicht";
  note: string | null;
}

export interface AgendaDeal { id: string; address: string | null; title: string | null; city: string | null; transfer_date: string | null }
export interface AgendaViewing { id: string; deal_id: string; scheduled_at: string; status: string | null }
export interface AgendaMilestone { id: string; deal_id: string; type: MilestoneType; label: string | null; due_date: string | null; extended_until: string | null; status: MilestoneStatus }

export const MILESTONE_LABEL: Partial<Record<MilestoneType, string>> = {
  koopakte_overhandigd: "Koopakte overhandigd aan koper",
  bedenktijd: "Einde bedenktijd",
  notaris_gekoppeld: "Notaris koppelen",
  voorwaarde_financiering: "Ontbindende voorwaarde financiering",
  voorwaarde_bouwkundige_keuring: "Ontbindende voorwaarde bouwkundige keuring",
  voorwaarde_nhg: "Ontbindende voorwaarde NHG",
  voorwaarde_overig: "Ontbindende voorwaarde",
  bankgarantie: "Bankgarantie bij notaris",
  waarborgsom: "Waarborgsom bij notaris",
  verkocht: "Verkocht (voorwaarden vervallen)",
  courtage_factuur: "Courtagefactuur naar notaris",
  inspectie: "Inspectie voor overdracht",
  transport: "Transport bij notaris",
  na_transport: "Nazorg na transport",
};

const SECTION: Partial<Record<MilestoneType, AgendaItem["section"]>> = {
  voorwaarde_financiering: "voorwaarden", voorwaarde_bouwkundige_keuring: "voorwaarden", voorwaarde_nhg: "voorwaarden",
  voorwaarde_overig: "voorwaarden", bankgarantie: "voorwaarden", waarborgsom: "voorwaarden", bedenktijd: "voorwaarden",
  koopakte_overhandigd: "voorwaarden",
};

const DONE: MilestoneStatus[] = ["vervuld", "nvt", "ingeroepen"];

/** "2026-12-16T15:30:00Z" -> local date and time in the given time zone. */
export function localParts(iso: string, timeZone = "Europe/Amsterdam"): { date: string; time: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

export function buildAgenda(
  input: { deals: AgendaDeal[]; viewings: AgendaViewing[]; milestones: AgendaMilestone[] },
  today: string,
  timeZone = "Europe/Amsterdam",
): AgendaItem[] {
  const address = new Map(input.deals.map((d) => [d.id, d.address ?? d.title ?? "Onbekend adres"]));
  const items: AgendaItem[] = [];

  for (const v of input.viewings) {
    if (!address.has(v.deal_id)) continue;
    const { date, time } = localParts(v.scheduled_at, timeZone);
    const cancelled = v.status === "geannuleerd";
    if (cancelled) continue;
    items.push({
      id: `v-${v.id}`, dealId: v.deal_id, address: address.get(v.deal_id)!, kind: "bezichtiging", label: "Bezichtiging",
      date, time, state: date < today || v.status === "afgerond" ? "klaar" : "open", section: "bezichtigingen", note: null,
    });
  }

  const hasTransport = new Set<string>();
  for (const m of input.milestones) {
    if (!address.has(m.deal_id)) continue;
    const date = m.extended_until ?? m.due_date;
    if (!date) continue;
    if (m.type === "transport") hasTransport.add(m.deal_id);
    const done = DONE.includes(m.status);
    items.push({
      id: `m-${m.id}`, dealId: m.deal_id, address: address.get(m.deal_id)!,
      kind: m.type === "transport" ? "transport" : "afwikkeling",
      label: m.label ?? MILESTONE_LABEL[m.type] ?? m.type,
      date, time: null,
      state: done ? "klaar" : date < today ? "te_laat" : "open",
      section: SECTION[m.type] ?? "overdracht",
      note: m.status === "verlengd" && m.due_date ? `Verlengd, was ${m.due_date}` : null,
    });
  }

  // Deals with a transfer date but no transport milestone yet still show the transfer.
  for (const d of input.deals) {
    if (!d.transfer_date || hasTransport.has(d.id)) continue;
    const date = d.transfer_date.slice(0, 10);
    items.push({
      id: `t-${d.id}`, dealId: d.id, address: address.get(d.id)!, kind: "transport", label: "Transport bij notaris",
      date, time: null, state: date < today ? "klaar" : "open", section: "overdracht", note: null,
    });
  }

  return items.sort((a, b) => (a.date + (a.time ?? "00:00")).localeCompare(b.date + (b.time ?? "00:00")) || a.address.localeCompare(b.address));
}

export type AgendaGroup = "Te laat" | "Vandaag" | "Morgen" | "Deze week" | "Volgende week" | "Later" | "Afgerond";
export const GROUP_ORDER: AgendaGroup[] = ["Te laat", "Vandaag", "Morgen", "Deze week", "Volgende week", "Later", "Afgerond"];

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;

/** Groups by calendar week (Monday start). Done items in the past go to "Afgerond". */
export function groupOf(item: Pick<AgendaItem, "state" | "date">, today: string): AgendaGroup {
  if (item.state === "te_laat") return "Te laat";
  const diff = dayNumber(item.date) - dayNumber(today);
  if (diff < 0) return "Afgerond";
  if (diff === 0) return "Vandaag";
  if (diff === 1) return "Morgen";
  const weekday = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = Monday
  const toSunday = 6 - weekday;
  if (diff <= toSunday) return "Deze week";
  if (diff <= toSunday + 7) return "Volgende week";
  return "Later";
}

/** "do 17 dec" */
export function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")).replace(".", "");
}
