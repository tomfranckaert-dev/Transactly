// Real Dutch address search via PDOK Locatieserver (official BAG data from the Dutch government; free, no API key).
// Docs: https://api.pdok.nl/bzk/locatieserver/search/v3_1/ui/
// Only public address data is used here. Owner names, prices and contact details are never available
// from this source; the agent fills those in.

export const PDOK_BASE = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";

export interface AddressSuggestion {
  id: string;
  label: string;
}

export interface AddressDetails {
  id: string;
  address: string; // "Godsplein 12A"
  postcode: string; // "4561 AB"
  city: string;
  municipality: string | null;
  province: string | null;
  lat: number | null;
  lng: number | null;
  bagObjectId: string | null; // BAG verblijfsobject id, for later enrichment (m², bouwjaar)
}

const ID_PATTERN = /^[a-z]{3}-[0-9a-f]{32}$/i;

export function isValidAddressId(id: string): boolean {
  return ID_PATTERN.test(id);
}

/** Normalise a search query: trim, collapse spaces, max 100 chars. Returns null when too short. */
export function normaliseQuery(q: string | null | undefined): string | null {
  if (!q) return null;
  const clean = q.replace(/\s+/g, " ").trim().slice(0, 100);
  return clean.length >= 2 ? clean : null;
}

export function suggestUrl(q: string, rows = 8): string {
  const params = new URLSearchParams({ q, fq: "type:adres", rows: String(rows) });
  return `${PDOK_BASE}/suggest?${params.toString()}`;
}

export function lookupUrl(id: string): string {
  return `${PDOK_BASE}/lookup?${new URLSearchParams({ id }).toString()}`;
}

/** "4561AB" → "4561 AB"; leaves other formats untouched. */
export function formatPostcode(pc: string | null | undefined): string {
  if (!pc) return "";
  const m = pc.replace(/\s+/g, "").toUpperCase().match(/^(\d{4})([A-Z]{2})$/);
  return m ? `${m[1]} ${m[2]}` : pc.trim();
}

/** "POINT(3.84 51.28)" → { lng: 3.84, lat: 51.28 } */
export function parsePoint(wkt: string | null | undefined): { lat: number; lng: number } | null {
  if (!wkt) return null;
  const m = wkt.match(/POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i);
  if (!m) return null;
  const lng = Number(m[1]);
  const lat = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

type Doc = Record<string, unknown>;

function str(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number") return String(v);
  return null;
}

function docsOf(json: unknown): Doc[] {
  const docs = (json as { response?: { docs?: unknown } })?.response?.docs;
  return Array.isArray(docs) ? (docs.filter((d) => d && typeof d === "object") as Doc[]) : [];
}

export function parseSuggest(json: unknown): AddressSuggestion[] {
  return docsOf(json)
    .filter((d) => (str(d.type) ?? "adres") === "adres")
    .map((d) => ({ id: str(d.id) ?? "", label: str(d.weergavenaam) ?? "" }))
    .filter((s) => s.id && s.label);
}

/** House number part: prefer huis_nlt ("12A-1"), else number + letter + "-" + addition. */
function houseNumber(d: Doc): string {
  const nlt = str(d.huis_nlt);
  if (nlt) return nlt;
  const nr = str(d.huisnummer) ?? "";
  const letter = str(d.huisletter) ?? "";
  const add = str(d.huisnummertoevoeging);
  return `${nr}${letter}${add ? `-${add}` : ""}`;
}

export function parseLookup(json: unknown): AddressDetails | null {
  const d = docsOf(json)[0];
  if (!d) return null;
  const id = str(d.id);
  const street = str(d.straatnaam);
  const city = str(d.woonplaatsnaam);
  if (!id || !street || !city) return null;
  const point = parsePoint(str(d.centroide_ll));
  return {
    id,
    address: `${street} ${houseNumber(d)}`.trim(),
    postcode: formatPostcode(str(d.postcode)),
    city,
    municipality: str(d.gemeentenaam),
    province: str(d.provincienaam),
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
    bagObjectId: str(d.adresseerbaarobject_id),
  };
}
