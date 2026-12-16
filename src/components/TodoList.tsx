"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { splitTodo, TODO_LIMIT, type Alert } from "@/lib/alerts";
import { href as alertHref } from "@/lib/alert-links";

const COLOR: Record<Alert["kind"], string> = { deadline: "var(--risk)", missing: "var(--deadline)", idle: "var(--petrol)" };
const TINT: Record<Alert["kind"], string> = { deadline: "var(--risk-tint)", missing: "var(--deadline-tint)", idle: "var(--petrol-tint)" };
const LABEL: Record<Alert["kind"], string> = { deadline: "Deadline", missing: "Ontbreekt", idle: "Stil" };

function Row({ alert }: { alert: Alert }) {
  const router = useRouter();
  const color = COLOR[alert.kind];
  return (
    <div
      role="link" tabIndex={0} data-testid="todo-row"
      onClick={() => router.push(alertHref(alert))}
      onKeyDown={(e) => { if (e.key === "Enter") router.push(alertHref(alert)); }}
      className="flex flex-col md:flex-row md:items-center gap-[8px] md:gap-[12px] py-[12px] px-[16px] bg-surface border border-line rounded-lg mb-[8px] cursor-pointer hover:bg-surface-sunken"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-[8px]">
          <span className="text-[11px] font-semibold py-[1px] px-[6px] rounded-[3px]" style={{ color, background: TINT[alert.kind] }}>{LABEL[alert.kind]}</span>
          <span className="text-[13px] font-semibold text-ink truncate">{alert.title}</span>
        </div>
        <div className="text-[12px] text-ink-muted mt-[2px]">{alert.dealLabel}</div>
        <div className="text-[12px] text-ink-muted">{alert.subtitle}</div>
      </div>
      <div className="text-[12px] font-semibold text-petrol whitespace-nowrap">{alert.cta} →</div>
    </div>
  );
}

/** "Vandaag doen": the five most important alerts (one per deal); the rest sits behind "Alles tonen". */
export default function TodoList({ alerts }: { alerts: Alert[] }) {
  const [showAll, setShowAll] = useState(false);
  const { top, rest } = splitTodo(alerts, TODO_LIMIT);
  const shown = showAll ? alerts : top;
  return (
    <div id="vandaag-doen" className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[16px]">
      <div className="flex justify-between items-baseline mb-[12px]">
        <div className="text-[10px] font-bold tracking-[0.15em]" style={{ color: alerts.length > 0 ? "var(--risk)" : "var(--done)" }}>
          {alerts.length > 0 ? "VANDAAG DOEN" : "VANDAAG DOEN: ALLES OP SCHEMA"}
        </div>
        {alerts.length > 0 && <div className="text-[11px] text-ink-muted">{alerts.length} deal{alerts.length === 1 ? "" : "s"} met een actie · één actie per deal</div>}
      </div>
      {alerts.length === 0 ? (
        <div className="bg-done-tint border border-line rounded-lg py-[14px] px-[20px] text-[13px] text-done">Geen deadlines of acties die vandaag aandacht vragen.</div>
      ) : shown.map((a) => <Row key={a.dealId} alert={a} />)}
      {rest.length > 0 && (
        <button onClick={() => setShowAll((s) => !s)} className="bg-transparent border-0 text-petrol text-[12px] font-semibold cursor-pointer p-0">
          {showAll ? "Minder tonen" : `Alles tonen (${rest.length} meer)`}
        </button>
      )}
    </div>
  );
}
