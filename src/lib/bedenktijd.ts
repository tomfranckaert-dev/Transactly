// Statutory cooling-off period (bedenktijd) for a consumer buying a home — art. 7:2 BW,
// extended by the Algemene termijnenwet (Atw).
//
// Rules implemented (sources: art. 7:2 BW; Atw art. 1–3; NVM "Berekening bedenktijd", Rijksoverheid):
// - Starts at 00:00 on the day AFTER the signed purchase agreement (or a copy) was handed to the buyer.
// - Lasts 3 calendar days and ends at 23:59 on the last day; the time of hand-over does not matter.
// - Atw art. 1: a term ending on a Saturday, Sunday or recognised public holiday runs on to the next day that is none of these.
// - Atw art. 2: a term of at least 3 days is extended so that it contains at least 2 days that are not
//   a Saturday, Sunday or recognised public holiday.
// - Parties may agree a LONGER period, never a shorter one (extraDays >= 0).
// - Applies only to a buyer who is a natural person not acting in a profession or business.
// This is a calculation aid, not legal advice: the agent stays responsible for the dates in the contract.

export type IsoDate = string; // "YYYY-MM-DD"

const pad = (n: number) => String(n).padStart(2, "0");
export const toIso = (d: Date): IsoDate => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromIso = (s: IsoDate): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Invalid date: ${s}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday (Gregorian, anonymous algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Recognised public holidays under the Atw (art. 3) for one year. */
export function atwHolidays(year: number): Map<IsoDate, string> {
  const easter = easterSunday(year);
  const kingsDay = new Date(Date.UTC(year, 3, 27));
  if (kingsDay.getUTCDay() === 0) kingsDay.setUTCDate(26); // on a Sunday, King's Day moves to the Saturday before
  const list: [Date, string][] = [
    [new Date(Date.UTC(year, 0, 1)), "Nieuwjaarsdag"],
    [addDays(easter, -2), "Goede Vrijdag"],
    [easter, "Eerste paasdag"],
    [addDays(easter, 1), "Tweede paasdag"],
    [kingsDay, "Koningsdag"],
    [new Date(Date.UTC(year, 4, 5)), "Bevrijdingsdag"],
    [addDays(easter, 39), "Hemelvaartsdag"],
    [addDays(easter, 49), "Eerste pinksterdag"],
    [addDays(easter, 50), "Tweede pinksterdag"],
    [new Date(Date.UTC(year, 11, 25)), "Eerste kerstdag"],
    [new Date(Date.UTC(year, 11, 26)), "Tweede kerstdag"],
  ];
  return new Map(list.map(([d, name]) => [toIso(d), name]));
}

const holidayCache = new Map<number, Map<IsoDate, string>>();
function holidayName(d: Date): string | null {
  const y = d.getUTCFullYear();
  if (!holidayCache.has(y)) holidayCache.set(y, atwHolidays(y));
  return holidayCache.get(y)!.get(toIso(d)) ?? null;
}
/** Saturday, Sunday or Atw holiday. */
export function isNonWorkingDay(d: Date): boolean {
  const wd = d.getUTCDay();
  return wd === 0 || wd === 6 || holidayName(d) !== null;
}

export interface BedenktijdResult {
  start: IsoDate;          // first day (00:00)
  end: IsoDate;            // last day (until 23:59)
  calendarDays: number;
  extendedBy: string[];    // reasons for extension, in plain Dutch
}

/**
 * @param handedOver date the signed agreement (or a copy) was handed to the buyer
 * @param agreedDays agreed length; the law allows 3 or more, never fewer
 */
export function bedenktijd(handedOver: IsoDate, agreedDays = 3): BedenktijdResult {
  if (!Number.isInteger(agreedDays) || agreedDays < 3) {
    throw new Error("De bedenktijd is minimaal 3 dagen (art. 7:2 BW); korter mag niet.");
  }
  const start = addDays(fromIso(handedOver), 1);
  let end = addDays(start, agreedDays - 1);
  const reasons: string[] = [];

  // Atw art. 1: do not end on a Saturday, Sunday or holiday.
  while (isNonWorkingDay(end)) {
    reasons.push(`${toIso(end)} is ${holidayName(end) ?? (end.getUTCDay() === 0 ? "een zondag" : "een zaterdag")}`);
    end = addDays(end, 1);
  }
  // Atw art. 2: at least 2 working days inside the term.
  const workingDays = () => {
    let n = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) if (!isNonWorkingDay(d)) n++;
    return n;
  };
  while (workingDays() < 2) {
    end = addDays(end, 1);
    while (isNonWorkingDay(end)) end = addDays(end, 1);
    reasons.push("minimaal 2 werkdagen nodig (Algemene termijnenwet)");
  }
  return {
    start: toIso(start),
    end: toIso(end),
    calendarDays: Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1,
    extendedBy: reasons,
  };
}

/** Moment to send the "bedenktijd verstreken" message: the next working day after the end, at a fixed time. */
export function messageDay(end: IsoDate): IsoDate {
  let d = addDays(fromIso(end), 1);
  while (isNonWorkingDay(d)) d = addDays(d, 1);
  return toIso(d);
}
