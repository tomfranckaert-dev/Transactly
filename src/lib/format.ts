/** Formatting rules from the Transactly design system: Dutch, tabular, no surprises. */

const NBSP = " ";

/** € 425.000 (non-breaking space, Dutch thousands separator). Null-ish -> "–". */
export function euro(value: number | null | undefined, opts: { decimals?: number } = {}): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  const d = opts.decimals ?? 0;
  const n = new Intl.NumberFormat("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
  return `€${NBSP}${n}`;
}

/** 24.310 */
export function count(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  return new Intl.NumberFormat("nl-NL").format(value);
}

/** 14,0% (one decimal, Dutch comma). */
export function percent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  return `${value.toFixed(decimals).replace(".", ",")}%`;
}

const WEEKDAYS = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

function toDate(input: string | Date | null | undefined): Date | null {
  if (!input) return null;
  const d = typeof input === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(input) ? `${input}T12:00:00` : input) : input;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** di 15 dec */
export function dayDate(input: string | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return "–";
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** 15 dec (2026 added when not the current year) */
export function shortDate(input: string | Date | null | undefined, now: Date = new Date()): string {
  const d = toDate(input);
  if (!d) return "–";
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** 09:00 */
export function time(input: string | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return "–";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
