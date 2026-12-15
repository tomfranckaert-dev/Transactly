import type { DealStage } from "@/types/database";
import type { ChipKind } from "@/components/ui/Chip";
import type { StampLabel } from "@/components/ui/Stamp";
import { dayDate } from "@/lib/format";

export const STAGE_ORDER: DealStage[] = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

export const STAGE_LABEL: Record<DealStage, string> = {
  lead: "Lead",
  bezichtiging: "Bezichtiging",
  bod: "Bod",
  koopakte: "Koopakte",
  voorwaarden: "Voorwaarden",
  financiering: "Financiering",
  overdracht: "Overdracht",
  gesloten: "Gesloten",
};

export type DealStatus = { kind: "stamp"; label: StampLabel } | { kind: ChipKind; label: string };

/**
 * Stamps only for completed legal milestones. Once the deal is past the koopakte it is
 * sold under conditions; a closed deal has been transferred. Everything else is a flat chip.
 */
export function dealStatus(stage: DealStage): DealStatus {
  switch (stage) {
    case "voorwaarden":
    case "financiering":
    case "overdracht":
      return { kind: "stamp", label: "Verkocht o.v." };
    case "gesloten":
      return { kind: "stamp", label: "Overgedragen" };
    case "lead":
      return { kind: "neutral", label: "Lead" };
    default:
      return { kind: "info", label: STAGE_LABEL[stage] ?? stage };
  }
}

/** Working days (Mon–Fri) from `from` to `to`; negative when `to` is in the past. */
export function workingDaysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  const sign = b >= a ? 1 : -1;
  let n = 0;
  const cur = new Date(a);
  while (sign > 0 ? cur < b : cur > b) {
    cur.setDate(cur.getDate() + sign);
    const day = cur.getDay();
    if (day !== 0 && day !== 6) n += sign;
  }
  return n;
}

export type NextStep = { label: string; kind?: ChipKind; urgency: number };

/**
 * The single most urgent open item for a deal. urgency: lower = more urgent
 * (0 overdue, 1 within 3 working days, 2 dated later, 3 undated).
 */
export function nextStep(deal: { stage: DealStage; transfer_date: string | null }, now: Date = new Date()): NextStep {
  if (deal.stage === "gesloten") return { label: "Afgerond", kind: "done", urgency: 9 };
  if (deal.transfer_date && ["koopakte", "voorwaarden", "financiering", "overdracht"].includes(deal.stage)) {
    const d = new Date(`${deal.transfer_date.slice(0, 10)}T12:00:00`);
    const wd = workingDaysBetween(now, d);
    if (wd < 0) return { label: `Transport ${Math.abs(wd)} ${Math.abs(wd) === 1 ? "werkdag" : "werkdagen"} te laat`, kind: "risk", urgency: 0 };
    if (wd <= 3) return { label: `Transport ${dayDate(d)}`, kind: "deadline", urgency: 1 };
    return { label: `Transport ${dayDate(d)}`, urgency: 2 };
  }
  const text: Record<DealStage, string> = {
    lead: "Plan bezichtiging",
    bezichtiging: "Vraag feedback op",
    bod: "Reageer op bod",
    koopakte: "Laat koopakte tekenen",
    voorwaarden: "Bewaak voorwaarden",
    financiering: "Wacht op financiering",
    overdracht: "Plan transport",
    gesloten: "Afgerond",
  };
  return { label: text[deal.stage] ?? "Bekijk deal", urgency: 3 };
}
