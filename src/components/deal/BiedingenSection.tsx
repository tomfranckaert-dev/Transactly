"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Chip, type ChipKind } from "@/components/ui";
import { BID_STATUS_LABEL, summarizeBids, type BidRow } from "@/lib/bids";
import { localParts } from "@/lib/agenda";
import { dayDate, euro, time } from "@/lib/format";
import type { BidStatus } from "@/types/database";

const KIND: Record<BidStatus, ChipKind> = { uitgebracht: "deadline", tegenbod: "info", afgewezen: "neutral", geaccepteerd: "done", ingetrokken: "neutral" };

/** Bid log of one deal (read only). Every bidder links to their contact. */
export default function BiedingenSection({ dealId, askingPrice }: { dealId: string; askingPrice: number | null }) {
  const [bids, setBids] = useState<BidRow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.from("bids").select("*").eq("deal_id", dealId);
      const rows = (data ?? []) as BidRow[];
      setBids(rows);
      const ids = Array.from(new Set(rows.map((b) => b.bidder_contact_id).filter((x): x is string => !!x)));
      if (ids.length) {
        const { data: c } = await supabase.from("contacts").select("id, name").in("id", ids);
        setNames(Object.fromEntries((c ?? []).map((x: { id: string; name: string }) => [x.id, x.name])));
      }
    })();
  }, [dealId]);

  if (!bids) return <div className="p-6 text-[13px] text-ink-muted">Laden…</div>;
  const s = summarizeBids(bids, askingPrice);

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Biedingen" value={String(s.count)} />
        <Stat label="Open" value={String(s.open)} />
        <Stat label="Hoogste bod" value={s.highest != null ? euro(s.highest) : "Nog geen"} />
        <Stat label="Ten opzichte van vraagprijs" value={s.gapToAsking != null ? `${s.gapToAsking >= 0 ? "+" : "−"}${Math.abs(s.gapToAsking * 100).toFixed(1).replace(".", ",")}%` : "Onbekend"} />
      </div>
      <section className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
        <h2 className="mb-2 text-[14px] font-semibold text-ink">Biedlogboek</h2>
        {s.sorted.length === 0 ? (
          <p className="py-3 text-[13px] text-ink-muted">Nog geen biedingen op deze woning.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {s.sorted.map((b) => {
              const at = localParts(b.created_at);
              const who = b.bidder_contact_id ? names[b.bidder_contact_id] ?? "Bieder" : "Onbekende bieder";
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                  <span className="num w-[96px] text-[14px] font-semibold text-ink">{euro(b.amount)}</span>
                  {b.bidder_contact_id ? <Link href={`/dashboard/relaties?q=${encodeURIComponent(who)}`} className="text-[13px] text-petrol hover:underline">{who}</Link> : <span className="text-[13px] text-ink-muted">{who}</span>}
                  <span className="text-[12px] text-ink-muted">{dayDate(at.date)}, {time(b.created_at)}</span>
                  {b.counter_amount != null && <span className="num text-[12px] text-ink-muted">tegenbod {euro(b.counter_amount)}</span>}
                  <span className="ml-auto"><Chip kind={KIND[b.status]}>{BID_STATUS_LABEL[b.status]}</Chip></span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="num text-[18px] font-semibold text-ink">{value}</div>
      <div className="text-[12px] text-ink-muted">{label}</div>
    </div>
  );
}
