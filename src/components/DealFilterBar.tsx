"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { STAGE_LABEL, STAGE_ORDER } from "@/lib/deals";
import { filterLabels, filterQuery, hasFilters, withFilter, type DealFilters, type FilterKey } from "@/lib/filters";
import Breadcrumb, { type Crumb } from "./Breadcrumb";

/** Filters for makelaar, fase, plaats and koop/huur. They live in the URL, so a filtered view can be shared and the back button works. */
export default function DealFilterBar({ base, filters, team, places, root = [{ label: "Overzicht", href: "/dashboard/overzicht" }] }: {
  base: string; filters: DealFilters; team: { id: string; name: string }[]; places: string[]; root?: Crumb[];
}) {
  const router = useRouter();
  const go = (key: FilterKey, value: string) => router.push(`${base}${filterQuery(withFilter(filters, key, value || undefined))}`);
  const names = Object.fromEntries(team.map((t) => [t.id, t.name]));
  const labels = filterLabels(filters, names);
  const page = base === "/dashboard" ? "Pipeline" : base.endsWith("/agenda") ? "Agenda" : "Deals";
  const crumbs: Crumb[] = [...root, { label: page, href: base }, ...(labels.length ? [{ label: labels.map((l) => l.label).join(" · ") }] : [])];
  const select = "h-8 min-w-0 rounded-md border border-line bg-surface px-2 text-[12px] text-ink";
  return (
    <div className="flex flex-col gap-2">
      <Breadcrumb items={crumbs} />
      <div className="flex flex-wrap items-center gap-2">
        {team.length > 0 && (
          <label className="flex items-center gap-1 text-[12px] text-ink-muted">Makelaar
            <select aria-label="Makelaar" className={select} value={filters.makelaar ?? ""} onChange={(e) => go("makelaar", e.target.value)}>
              <option value="">Iedereen</option>
              {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="geen">Niet toegewezen</option>
            </select>
          </label>
        )}
        <label className="flex items-center gap-1 text-[12px] text-ink-muted">Fase
          <select aria-label="Fase" className={select} value={filters.fase ?? ""} onChange={(e) => go("fase", e.target.value)}>
            <option value="">Alle fasen</option>
            {STAGE_ORDER.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-[12px] text-ink-muted">Plaats
          <select aria-label="Plaats" className={select} value={filters.plaats ?? ""} onChange={(e) => go("plaats", e.target.value)}>
            <option value="">Alle plaatsen</option>
            {places.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-[12px] text-ink-muted">Soort
          <select aria-label="Koop of huur" className={select} value={filters.soort ?? ""} onChange={(e) => go("soort", e.target.value)}>
            <option value="">Koop en huur</option>
            <option value="koop">Koop</option>
            <option value="huur">Huur</option>
          </select>
        </label>
        {hasFilters(filters) && <Link href={base} className="text-[12px] font-semibold text-petrol hover:underline">Filters wissen</Link>}
      </div>
    </div>
  );
}
