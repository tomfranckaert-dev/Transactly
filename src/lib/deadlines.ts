/**
 * Deadline guard: collects every date that can hurt a deal when it is missed and says how close it is.
 * Pure functions (no database, no clock): the caller passes `today`, so everything is unit-testable.
 */
import type { Condition, ConditionType, Deal } from "@/types/database";
import { bedenktijd } from "./bedenktijd";
import { addWorkingDays, daysBetween, workingDaysBetween, type ISODate } from "./dates";

export type DeadlineKind = "voorwaarde" | "bedenktijd" | "waarborgsom" | "notaris" | "overdracht";
/** Reminder level: due in 5, 2 or 1 working days, already late, or still far away. */
export type ReminderLevel = "overdue" | "1d" | "2d" | "5d" | "later";

/** Assumption: the deposit or bank guarantee is due 10 working days after signing, unless the deal has its own date. */
export const WAARBORGSOM_DEFAULT_WORKING_DAYS = 10;
/** Reminder thresholds in working days. */
export const REMINDER_DAYS = [5, 2, 1] as const;
/** "Urgent" on the dashboards: due within this many calendar days (or already late). */
export const URGENT_CALENDAR_DAYS = 7;

export const CONDITION_LABEL: Record<ConditionType, string> = {
  financiering: "Voorbehoud financiering",
  bouwkundige_keuring: "Voorbehoud bouwkundige keuring",
  nhg: "Voorbehoud NHG",
  overig: "Overige voorwaarde",
};

export const DEFAULT_CONDITIONS: { type: ConditionType; defaultWorkingDays: number }[] = [
  { type: "financiering", defaultWorkingDays: 15 },
  { type: "bouwkundige_keuring", defaultWorkingDays: 10 },
  { type: "nhg", defaultWorkingDays: 15 },
];

export interface DeadlineItem {
  id: string;
  dealId: string;
  kind: DeadlineKind;
  label: string;
  date: ISODate;
  /** True when the date is derived by a default rule instead of being entered. */
  derived: boolean;
  workingDaysLeft: number;
  calendarDaysLeft: number;
  level: ReminderLevel;
  conditionId?: string;
}

/** The date a condition really runs to: an extension replaces the original deadline when it is later. */
export function effectiveDeadline(c: Pick<Condition, "deadline" | "extended_until">): ISODate | null {
  if (c.extended_until && (!c.deadline || c.extended_until > c.deadline)) return c.extended_until;
  return c.deadline;
}

/** A condition that is still open but past its (extended) deadline is shown as "verlopen". */
export function conditionStatusNow(c: Pick<Condition, "status" | "deadline" | "extended_until">, today: ISODate): Condition["status"] {
  if (c.status !== "open") return c.status;
  const d = effectiveDeadline(c);
  return d && d < today ? "verlopen" : "open";
}

export function conditionLabel(c: Pick<Condition, "type" | "label" | "note">): string {
  if (c.type === "overig") return c.note || c.label || CONDITION_LABEL.overig;
  return CONDITION_LABEL[c.type] ?? c.label ?? CONDITION_LABEL.overig;
}

export function reminderLevel(workingDaysLeft: number): ReminderLevel {
  if (workingDaysLeft < 0) return "overdue";
  if (workingDaysLeft <= 1) return "1d";
  if (workingDaysLeft <= 2) return "2d";
  if (workingDaysLeft <= 5) return "5d";
  return "later";
}

/**
 * Last day of the statutory bedenktijd (art. 7:2 BW + Algemene termijnenwet), see bedenktijd.ts.
 * The koopakte date stands in for the day the signed deed was handed to the buyer.
 */
export const bedenktijdEnds = (koopakteDate: ISODate): ISODate => bedenktijd(koopakteDate).end;

export function waarborgsomDue(deal: Pick<Deal, "koopakte_date" | "waarborgsom_deadline">): { date: ISODate; derived: boolean } | null {
  if (deal.waarborgsom_deadline) return { date: deal.waarborgsom_deadline, derived: false };
  if (deal.koopakte_date) return { date: addWorkingDays(deal.koopakte_date, WAARBORGSOM_DEFAULT_WORKING_DAYS), derived: true };
  return null;
}

function make(base: Omit<DeadlineItem, "workingDaysLeft" | "calendarDaysLeft" | "level">, today: ISODate): DeadlineItem {
  const workingDaysLeft = workingDaysBetween(today, base.date);
  return { ...base, workingDaysLeft, calendarDaysLeft: daysBetween(today, base.date), level: reminderLevel(workingDaysLeft) };
}

/** Default conditions created when a deal moves to Koopakte (editable afterwards). Deadlines count from the signing date. */
export function defaultConditionsFor(koopakteDate: ISODate): { type: ConditionType; deadline: ISODate }[] {
  return DEFAULT_CONDITIONS.map((c) => ({ type: c.type, deadline: addWorkingDays(koopakteDate, c.defaultWorkingDays) }));
}

/** Every open deadline of one deal. Closed deals have none. */
export function deadlineItemsForDeal(
  deal: Pick<Deal, "id" | "stage" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date" | "transfer_date">,
  conditions: Condition[],
  today: ISODate,
): DeadlineItem[] {
  if (deal.stage === "gesloten") return [];
  const items: DeadlineItem[] = [];

  for (const c of conditions) {
    if (c.deal_id !== deal.id || c.status !== "open") continue; // vervuld / ingeroepen / verlopen need no reminder
    const date = effectiveDeadline(c);
    if (!date) continue;
    items.push(make({ id: `cond-${c.id}`, dealId: deal.id, kind: "voorwaarde", label: conditionLabel(c), date, derived: false, conditionId: c.id }, today));
  }

  if (deal.koopakte_date) {
    const end = bedenktijdEnds(deal.koopakte_date);
    if (end >= today) items.push(make({ id: `bed-${deal.id}`, dealId: deal.id, kind: "bedenktijd", label: "Einde bedenktijd", date: end, derived: true }, today));
  }

  const due = waarborgsomDue(deal);
  if (due && !deal.waarborgsom_received) {
    items.push(make({ id: `waar-${deal.id}`, dealId: deal.id, kind: "waarborgsom", label: "Waarborgsom / bankgarantie", date: due.date, derived: due.derived }, today));
  }

  if (deal.notary_date && deal.notary_date >= today) {
    items.push(make({ id: `not-${deal.id}`, dealId: deal.id, kind: "notaris", label: "Afspraak notaris", date: deal.notary_date, derived: false }, today));
  }

  if (deal.transfer_date) {
    items.push(make({ id: `ovd-${deal.id}`, dealId: deal.id, kind: "overdracht", label: "Overdracht (sleuteloverdracht)", date: deal.transfer_date, derived: false }, today));
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}

export function deadlineItems(
  deals: Pick<Deal, "id" | "stage" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date" | "transfer_date">[],
  conditions: Condition[],
  today: ISODate,
): DeadlineItem[] {
  return deals.flatMap((d) => deadlineItemsForDeal(d, conditions, today)).sort((a, b) => a.date.localeCompare(b.date));
}

/** Due within a week (calendar days) or already late. */
export const isUrgent = (i: DeadlineItem): boolean => i.calendarDaysLeft <= URGENT_CALENDAR_DAYS;

/** Items that should trigger a reminder today: exactly on one of the 5 / 2 / 1 working-day marks, or late. Used by the daily digest. */
export function digestReminders(items: DeadlineItem[]): DeadlineItem[] {
  return items.filter((i) => i.workingDaysLeft < 0 || (REMINDER_DAYS as readonly number[]).includes(i.workingDaysLeft) || i.workingDaysLeft === 0);
}
