/**
 * Reads viewing feedback (agent shorthand) into themes with a plus or a minus. Rule based: a list of
 * Dutch phrases per theme, no AI. Used by the price insight (L2) and the seller report (L4).
 */

export type Sign = "plus" | "min";
export interface Theme { theme: string; sign: Sign }

/** First matching rule per theme wins, so the more specific (negative) phrases come first. */
const RULES: { theme: string; sign: Sign; re: RegExp }[] = [
  { theme: "Prijs", sign: "min", re: /te duur|vraagprijs[^.]*(hoog|past niet)|niet voor deze prijs|prijs[^.]*te hoog|onder de vraagprijs|prijs[^.]*hoge kant/i },
  { theme: "Prijs", sign: "plus", re: /scherp geprijsd|goede prijs|prijs[^.]*(redelijk|goed)/i },
  { theme: "Lichtinval", sign: "min", re: /weinig licht|donker/i },
  { theme: "Lichtinval", sign: "plus", re: /licht/i },
  { theme: "Tuin en buitenruimte", sign: "min", re: /geen buitenruimte|geen tuin|kleine tuin/i },
  { theme: "Tuin en buitenruimte", sign: "plus", re: /tuin|balkon|dakterras/i },
  { theme: "Keuken", sign: "min", re: /keuken[^.]*(vervang|klein|verouderd|staat)|staat van de keuken/i },
  { theme: "Keuken", sign: "plus", re: /nieuwe keuken|mooie keuken/i },
  { theme: "Ligging", sign: "min", re: /doorgaande weg|ligging[^.]*twijfel|twijfelt over de ligging/i },
  { theme: "Ligging", sign: "plus", re: /ligging is ideaal|mooie ligging|fijne buurt/i },
  { theme: "Parkeren", sign: "min", re: /parkeer|parkeren/i },
  { theme: "Onderhoud", sign: "min", re: /te veel werk|achterstallig/i },
  { theme: "Onderhoud", sign: "plus", re: /staat van onderhoud prima|goed onderhouden/i },
  { theme: "Ruimte en indeling", sign: "min", re: /te klein|aan de kleine kant|bergruimte/i },
  { theme: "Ruimte en indeling", sign: "plus", re: /\bruime?\b|indeling past/i },
  { theme: "Servicekosten", sign: "min", re: /servicekosten[^.]*hoog/i },
];

/** Themes named in one feedback text, at most one sign per theme. */
export function themesOf(feedback: string | null | undefined): Theme[] {
  if (!feedback) return [];
  const out: Theme[] = [];
  for (const r of RULES) {
    if (out.some((t) => t.theme === r.theme)) continue;
    if (r.re.test(feedback)) out.push({ theme: r.theme, sign: r.sign });
  }
  return out;
}

export const namesPriceAsMinus = (feedback: string | null | undefined): boolean =>
  themesOf(feedback).some((t) => t.theme === "Prijs" && t.sign === "min");

export interface ThemeCount { theme: string; count: number }

/** Top `n` plus and minus themes across many feedback texts (count = number of viewings naming it). */
export function topThemes(feedbacks: (string | null | undefined)[], n = 3): { plus: ThemeCount[]; min: ThemeCount[] } {
  const tally = { plus: new Map<string, number>(), min: new Map<string, number>() };
  for (const f of feedbacks) for (const t of themesOf(f)) tally[t.sign].set(t.theme, (tally[t.sign].get(t.theme) ?? 0) + 1);
  const top = (m: Map<string, number>) => Array.from(m, ([theme, count]) => ({ theme, count }))
    .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme)).slice(0, n);
  return { plus: top(tally.plus), min: top(tally.min) };
}
