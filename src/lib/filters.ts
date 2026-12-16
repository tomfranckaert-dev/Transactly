/**
 * Deal filters stored in the URL (L3): ?makelaar=<team member id>&fase=<stage>&plaats=<city>&soort=koop|huur.
 * One parser and one serializer, so every drill-down link and the filter bar speak the same language.
 */
import type { DealStage } from "@/types/database";
import { STAGE_LABEL, STAGE_ORDER } from "./deals";

export interface DealFilters { makelaar?: string; fase?: DealStage; plaats?: string; soort?: "koop" | "huur" }
export const FILTER_KEYS = ["makelaar", "fase", "plaats", "soort"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const get = (p: Params, k: string): string | undefined => {
  const v = p instanceof URLSearchParams ? p.get(k) ?? undefined : p[k];
  const one = Array.isArray(v) ? v[0] : v;
  return one?.trim() || undefined;
};

/** Unknown values are dropped, so a hand-edited URL can never filter on nonsense. */
export function parseFilters(p: Params): DealFilters {
  const f: DealFilters = {};
  const makelaar = get(p, "makelaar"); if (makelaar) f.makelaar = makelaar;
  const fase = get(p, "fase"); if (fase && (STAGE_ORDER as string[]).includes(fase)) f.fase = fase as DealStage;
  const plaats = get(p, "plaats"); if (plaats) f.plaats = plaats;
  const soort = get(p, "soort"); if (soort === "koop" || soort === "huur") f.soort = soort;
  return f;
}

/** "?fase=bod&plaats=Havenstad" in a fixed key order; "" without filters. */
export function filterQuery(f: DealFilters): string {
  const q = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k]) q.set(k, f[k]!);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const withFilter = (f: DealFilters, key: FilterKey, value: string | undefined): DealFilters => {
  const next = { ...f } as Record<FilterKey, string | undefined>;
  if (value) next[key] = value; else delete next[key];
  return parseFilters(next);
};

export const hasFilters = (f: DealFilters) => FILTER_KEYS.some((k) => !!f[k]);

type FilterDeal = { stage: DealStage; city: string | null; transaction_type?: string | null; agent_id?: string | null };

export function applyFilters<T extends FilterDeal>(deals: T[], f: DealFilters): T[] {
  return deals.filter((d) =>
    (!f.makelaar || (f.makelaar === "geen" ? !d.agent_id : d.agent_id === f.makelaar)) &&
    (!f.fase || d.stage === f.fase) &&
    (!f.plaats || (d.city ?? "").toLowerCase() === f.plaats.toLowerCase()) &&
    (!f.soort || (d.transaction_type ?? "koop") === f.soort));
}

/** Human labels for the active filters, in URL order: used by the breadcrumb and the filter chips. */
export function filterLabels(f: DealFilters, agentName: Record<string, string> = {}): { key: FilterKey; label: string }[] {
  const out: { key: FilterKey; label: string }[] = [];
  if (f.makelaar) out.push({ key: "makelaar", label: `Makelaar: ${f.makelaar === "geen" ? "niet toegewezen" : agentName[f.makelaar] ?? "onbekend"}` });
  if (f.fase) out.push({ key: "fase", label: `Fase: ${STAGE_LABEL[f.fase]}` });
  if (f.plaats) out.push({ key: "plaats", label: `Plaats: ${f.plaats}` });
  if (f.soort) out.push({ key: "soort", label: f.soort === "koop" ? "Koop" : "Huur" });
  return out;
}
