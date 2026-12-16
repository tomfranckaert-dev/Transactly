/**
 * Date helpers for deadlines. All dates are plain "YYYY-MM-DD" strings (no time zones), so a
 * deadline never shifts by a day because of UTC conversion.
 * Working days = Monday to Friday, excluding Dutch public holidays (see isHoliday).
 */

export type ISODate = string;

const DAY_MS = 86_400_000;

export function parseISO(iso: ISODate): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

export function toISO(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

/** Today in the local time zone of the machine (browser or server) as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): ISODate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso: ISODate, n: number): ISODate {
  return toISO(new Date(parseISO(iso).getTime() + n * DAY_MS));
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / DAY_MS);
}

/** Easter Sunday (Meeus/Jones/Butcher algorithm). */
export function easterSunday(year: number): ISODate {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return toISO(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Dutch public holidays that count as non-working days: New Year, Good Friday, Easter Sunday and Monday,
 * King's Day (27 April, or 26 April when the 27th is a Sunday), Ascension, Whit Sunday and Monday,
 * 25 and 26 December. Liberation Day (5 May) is treated as a normal working day, because it is only a
 * day off every five years in most sectors.
 */
export function holidays(year: number): Set<ISODate> {
  const easter = easterSunday(year);
  const kingsDay = new Date(Date.UTC(year, 3, 27));
  return new Set<ISODate>([
    `${year}-01-01`, addDays(easter, -2), easter, addDays(easter, 1),
    kingsDay.getUTCDay() === 0 ? `${year}-04-26` : `${year}-04-27`,
    addDays(easter, 39), addDays(easter, 49), addDays(easter, 50),
    `${year}-12-25`, `${year}-12-26`,
  ]);
}

export function isWorkingDay(iso: ISODate): boolean {
  const dow = parseISO(iso).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !holidays(Number(iso.slice(0, 4))).has(iso);
}

/** The date that is `n` working days after `iso` (n may be 0 or negative). Day 0 is `iso` itself. */
export function addWorkingDays(iso: ISODate, n: number): ISODate {
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  let cur = iso;
  while (left > 0) {
    cur = addDays(cur, step);
    if (isWorkingDay(cur)) left--;
  }
  return cur;
}

/**
 * Working days from `from` (exclusive) to `to` (inclusive). 0 when both are the same day,
 * negative when `to` lies before `from`. A deadline on a weekend counts the working days up to it.
 */
export function workingDaysBetween(from: ISODate, to: ISODate): number {
  if (from === to) return 0;
  const sign = to > from ? 1 : -1;
  const [start, end] = sign === 1 ? [from, to] : [to, from];
  let n = 0;
  for (let cur = addDays(start, 1); cur <= end; cur = addDays(cur, 1)) if (isWorkingDay(cur)) n++;
  return sign * n;
}
