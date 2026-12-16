/**
 * B7: read-only iCal feed. Only what an agent needs to see in Outlook or Google Agenda: what, where (the address of
 * the property) and when. No names, e-mail addresses, phone numbers or notes. Pure: no database, no clock.
 */
import { addDays, type ISODate } from "./dates";
import { localToUtc, type PlanItem } from "./agenda-plan";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (d: ISODate) => d.replace(/-/g, "");

/** Lines are folded at 75 octets as RFC 5545 asks (continuation lines start with one space). */
export function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let n = 75;
    while (Buffer.byteLength(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n)); rest = " " + rest.slice(n);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function toIcs(items: PlanItem[], nowIso: string, name = "Transactly agenda"): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Transactly//Agenda//NL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(name)}`];
  for (const i of items) {
    if (i.state === "klaar") continue;
    lines.push("BEGIN:VEVENT", `UID:${i.id}@transactly`, `DTSTAMP:${stamp(nowIso)}`);
    if (i.time) {
      lines.push(`DTSTART:${stamp(localToUtc(i.date, i.time))}`, `DTEND:${stamp(localToUtc(i.date, i.endTime ?? i.time))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(i.date)}`, `DTEND;VALUE=DATE:${dateOnly(addDays(i.date, 1))}`);
    }
    lines.push(`SUMMARY:${esc(i.label)}`);
    // The address of the property only; an item without a deal (a callback, a lead) carries no location.
    if (i.dealId) lines.push(`LOCATION:${esc(i.location ?? i.address)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
