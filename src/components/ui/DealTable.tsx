"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { DealStatus, NextStep } from "@/lib/deals";
import { cx, euro, shortDate } from "@/lib/format";
import { Chip } from "./Chip";
import { StatusMark } from "./StatusMark";

export type DealRow = {
  id: string;
  address: string;
  city?: string | null;
  status: DealStatus;
  next: NextStep;
  price: number | null;
  transferDate: string | null;
  href: string;
};

type Key = "address" | "status" | "next" | "price" | "transfer";

const COLS: { key: Key; label: string; align: "left" | "right" }[] = [
  { key: "address", label: "Adres", align: "left" },
  { key: "status", label: "Status", align: "left" },
  { key: "next", label: "Volgende stap", align: "left" },
  { key: "price", label: "Prijs", align: "right" },
  { key: "transfer", label: "Transport", align: "right" },
];

export function sortDealRows(rows: DealRow[], key: Key, dir: 1 | -1): DealRow[] {
  const val = (r: DealRow): string | number => {
    switch (key) {
      case "address": return r.address.toLowerCase();
      case "status": return r.status.label;
      case "next": return r.next.urgency;
      case "price": return r.price ?? -1;
      case "transfer": return r.transferDate ?? "9999";
    }
  };
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const c = x < y ? -1 : x > y ? 1 : 0;
    return c !== 0 ? c * dir : a.address.localeCompare(b.address);
  });
}

function NextCell({ next }: { next: NextStep }) {
  return next.kind ? <Chip kind={next.kind}>{next.label}</Chip> : <span className="text-ink-muted">{next.label}</span>;
}

/**
 * Deals as a dense table: 40px rows, sunken header, line rules, address as petrol link,
 * the whole row opens the deal. Below 768px it becomes stacked rows.
 */
export function DealTable({ rows, empty = "Geen deals.", caption }: { rows: DealRow[]; empty?: string; caption?: string }) {
  const router = useRouter();
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "next", dir: 1 });
  const sorted = useMemo(() => sortDealRows(rows, sort.key, sort.dir), [rows, sort]);

  if (rows.length === 0) {
    return <div className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-[13px] text-ink-muted">{empty}</div>;
  }

  return (
    <div className="rounded-lg border border-line bg-surface">
      {/* Desktop table */}
      <table className="hidden w-full border-collapse text-[13px] md:table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="bg-surface-sunken text-xs font-medium leading-4 text-ink-muted">
            {COLS.map((c) => (
              <th key={c.key} scope="col" className={cx("px-3 py-2 font-medium first:rounded-tl-lg last:rounded-tr-lg", c.align === "right" ? "text-right" : "text-left")}>
                <button
                  type="button"
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? ((s.dir * -1) as 1 | -1) : 1 }))}
                  className={cx("inline-flex items-center gap-1 hover:text-ink", c.align === "right" && "flex-row-reverse")}
                >
                  {c.label}
                  {sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} aria-label="oplopend" /> : <ArrowDown size={12} aria-label="aflopend" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id} onClick={() => router.push(r.href)} className="h-10 cursor-pointer border-t border-line hover:bg-surface-sunken">
              <td className="px-3">
                <Link href={r.href} onClick={(e) => e.stopPropagation()} className="font-medium text-petrol hover:underline">
                  {r.address}
                </Link>
                {r.city && <span className="ml-1.5 text-ink-muted">{r.city}</span>}
              </td>
              <td className="px-3"><StatusMark status={r.status} /></td>
              <td className="px-3"><NextCell next={r.next} /></td>
              <td className="num px-3 text-right">{euro(r.price)}</td>
              <td className={cx("num px-3 text-right", !r.transferDate && "text-ink-muted")}>{r.transferDate ? shortDate(r.transferDate) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile: stacked rows (address + status + next step) */}
      <ul className="divide-y divide-line md:hidden">
        {sorted.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="flex min-h-[44px] flex-col gap-1.5 px-3 py-3">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium text-petrol">{r.address}</span>
                <span className="num shrink-0 text-[13px] text-ink">{euro(r.price)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-[13px]">
                <StatusMark status={r.status} />
                <NextCell next={r.next} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
