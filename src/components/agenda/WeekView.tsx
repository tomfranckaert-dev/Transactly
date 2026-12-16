"use client";

import Link from "next/link";
import { useState } from "react";
import { Chip } from "@/components/ui";
import { VIEWING_MINUTES, weekGrid, type DayColumn, type PlanItem } from "@/lib/agenda-plan";
import { addDays } from "@/lib/dates";
import { dayDate } from "@/lib/format";

const DOW = ["ma", "di", "wo", "do", "vr", "za", "zo"];

function ItemLink({ i }: { i: PlanItem }) {
  const late = i.state === "te_laat", done = i.state === "klaar";
  return (
    <Link href={i.href} data-testid="week-item" className={`block rounded-md border border-line bg-surface px-2 py-1.5 hover:border-line-strong ${done ? "opacity-60" : ""}`}>
      <div className="flex items-baseline gap-2">
        {i.time && <span className="num text-[12px] font-medium text-ink">{i.time}{i.endTime ? `-${i.endTime}` : ""}</span>}
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">{i.label}</span>
      </div>
      <div className="truncate text-[11px] text-ink-muted">{i.address}</div>
      <div className="mt-0.5 flex flex-wrap gap-1">
        {late && <Chip kind="risk">Te laat</Chip>}
        {i.warning && <Chip kind="deadline" title={i.warning}>Let op</Chip>}
        {i.kind === "info" && <Chip kind="neutral">Info</Chip>}
      </div>
    </Link>
  );
}

function Day({ col, today, showGaps }: { col: DayColumn; today: string; showGaps: boolean }) {
  // Gaps are shown between consecutive timed items: free time, or "krap" / "overlap" when it does not fit.
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid="week-day" data-date={col.date}>
      <div className={`text-[12px] font-semibold ${col.date === today ? "text-petrol" : "text-ink"}`}>
        {dayDate(col.date)}{col.date === today && <span className="ml-1 font-normal text-ink-muted">vandaag</span>}
      </div>
      {col.allDay.length === 0 && col.timed.length === 0 && <div className="text-[12px] text-ink-muted">Vrij</div>}
      {col.allDay.map((i) => <ItemLink key={i.id} i={i} />)}
      {col.timed.map((i) => {
        const gap = showGaps ? col.gaps[i.id] : undefined;
        return (
          <div key={i.id} className="flex flex-col gap-1.5">
            <ItemLink i={i} />
            {gap && (gap.overlap || gap.tight || gap.minutes >= 30) && (
              <div className={`px-1 text-[11px] ${gap.overlap || gap.tight ? "font-semibold text-risk" : "text-ink-muted"}`} data-testid="gap">
                {gap.overlap ? `Overlap van ${-gap.minutes} min` : gap.tight ? `Krap: ${gap.minutes} min tussen twee adressen` : `Vrij ${gap.from}-${gap.to} (${gap.minutes} min)`}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** B3: week view. Seven columns on desktop; one day per screen on mobile, with day buttons (no swiping). */
export default function WeekView({ items, anchor, today, onShift, showGaps }: { items: PlanItem[]; anchor: string; today: string; onShift: (days: number) => void; showGaps: boolean }) {
  const cols = weekGrid(items, anchor);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = cols.find((c) => c.date === (picked ?? (cols.some((c2) => c2.date === today) ? today : cols[0]!.date))) ?? cols[0]!;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button className="h-8 rounded-md border border-line bg-surface px-3 text-[13px] text-ink hover:border-line-strong" onClick={() => onShift(-7)}>Vorige week</button>
        <span className="num text-[13px] font-medium text-ink">{dayDate(cols[0]!.date)} tot {dayDate(addDays(cols[0]!.date, 6))}</span>
        <button className="h-8 rounded-md border border-line bg-surface px-3 text-[13px] text-ink hover:border-line-strong" onClick={() => onShift(7)}>Volgende week</button>
      </div>
      <div className="hidden grid-cols-7 gap-2 md:grid">{cols.map((c) => <Day key={c.date} col={c} today={today} showGaps={showGaps} />)}</div>
      <div className="md:hidden">
        <div role="tablist" aria-label="Dag van de week" className="mb-3 grid grid-cols-7 gap-1">
          {cols.map((c, n) => {
            const count = c.allDay.length + c.timed.length;
            return (
              <button key={c.date} role="tab" aria-selected={c.date === selected.date} onClick={() => setPicked(c.date)}
                className={`flex flex-col items-center rounded-md border py-1.5 text-[12px] ${c.date === selected.date ? "border-petrol bg-petrol-tint text-petrol" : "border-line bg-surface text-ink"}`}>
                <span>{DOW[n]}</span><span className="num font-semibold">{Number(c.date.slice(8))}</span>
                <span className="text-[10px] text-ink-muted">{count > 0 ? `${count}` : "-"}</span>
              </button>
            );
          })}
        </div>
        <Day col={selected} today={today} showGaps={showGaps} />
      </div>
      <p className="m-0 text-[11px] text-ink-muted">Een bezichtiging telt als {VIEWING_MINUTES} minuten. {showGaps ? "Vrije tijd en krappe overgangen gelden voor de gekozen makelaar." : "Kies een makelaar om de vrije tijd tussen afspraken te zien."}</p>
    </div>
  );
}
