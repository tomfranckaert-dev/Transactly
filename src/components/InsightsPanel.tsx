"use client";

import { useState } from "react";
import Link from "next/link";
import { groupInsights, type Insight } from "@/lib/insights";

/** Inzichten (L2): fixed rules, each with links to the records it is based on. */
export default function InsightsPanel({ insights, limit = 3 }: { insights: Insight[]; limit?: number }) {
  const groups = groupInsights(insights);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <section aria-labelledby="inzichten-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="inzichten-titel" className="text-[14px] font-semibold text-ink">Inzichten</h2>
        <span className="text-[12px] text-ink-muted">Vaste regels, geen voorspelling</span>
      </div>
      {groups.length === 0 ? (
        <p className="py-3 text-[13px] text-ink-muted">Niets bijzonders: geen van de regels slaat aan.</p>
      ) : groups.map((g) => (
        <div key={g.rule} className="border-b border-line py-3 last:border-b-0">
          <h3 className="m-0 mb-1 text-[12px] font-semibold text-ink-muted">{g.title} ({g.items.length})</h3>
          <ul className="m-0 list-none p-0">
            {(open[g.rule] ? g.items : g.items.slice(0, limit)).map((i) => (
              <li key={i.id} className="py-1">
                <Link href={`/dashboard/${i.dealId}`} className="text-[13px] font-medium text-ink hover:underline">{i.dealLabel}</Link>
                <p className="m-0 text-[12px] text-ink">{i.text}</p>
                <p className="m-0 text-[12px] text-ink-muted">
                  Bron:{" "}
                  {i.evidence.map((e, k) => (
                    <span key={e.href}>{k > 0 && " · "}<Link href={e.href} className="text-petrol hover:underline">{e.label}</Link></span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
          {g.items.length > limit && (
            <button onClick={() => setOpen((o) => ({ ...o, [g.rule]: !o[g.rule] }))} className="mt-1 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-semibold text-petrol">
              {open[g.rule] ? "Minder tonen" : `Alles tonen (${g.items.length - limit} meer)`}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
