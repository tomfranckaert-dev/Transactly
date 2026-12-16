"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { splitTodo, TODO_LIMIT, type Alert } from "@/lib/alerts";
import { href as alertHref } from "@/lib/alert-links";

const COLOR: Record<Alert["kind"], string> = { deadline: "#ef4444", missing: "#f97316", idle: "#0284c7" };
const ICON: Record<Alert["kind"], string> = { deadline: "⏰", missing: "📅", idle: "💤" };

function Row({ alert }: { alert: Alert }) {
  const router = useRouter();
  const color = COLOR[alert.kind];
  return (
    <div
      role="link" tabIndex={0} data-testid="todo-row"
      onClick={() => router.push(alertHref(alert))}
      onKeyDown={(e) => { if (e.key === "Enter") router.push(alertHref(alert)); }}
      style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderLeft: `4px solid ${color}`, background: "#fff", border: "1px solid #e8ecf0", borderLeftWidth: 4, borderLeftColor: color, borderRadius: 10, marginBottom: 8, cursor: "pointer" }}
    >
      <span style={{ fontSize: 18, flexShrink: 0 }}>{ICON[alert.kind]}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>{alert.title}</div>
        <div style={{ fontSize: 11, color: "#64748b" }}>{alert.dealLabel}</div>
        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{alert.subtitle}</div>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color, background: `${color}18`, border: `1px solid ${color}30`, padding: "4px 10px", borderRadius: 6, whiteSpace: "nowrap" }}>{alert.cta} →</div>
    </div>
  );
}

/** "Vandaag doen": the five most important alerts (one per deal); the rest sits behind "Alles tonen". */
export default function TodoList({ alerts }: { alerts: Alert[] }) {
  const [showAll, setShowAll] = useState(false);
  const { top, rest } = splitTodo(alerts, TODO_LIMIT);
  const shown = showAll ? alerts : top;
  return (
    <div id="vandaag-doen" style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: 12, padding: "16px 20px", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.15em", color: alerts.length > 0 ? "#ef4444" : "#16a34a" }}>
          {alerts.length > 0 ? "VANDAAG DOEN" : "VANDAAG DOEN: ALLES OP SCHEMA"}
        </div>
        {alerts.length > 0 && <div style={{ fontSize: 11, color: "#94a3b8" }}>{alerts.length} deal{alerts.length === 1 ? "" : "s"} met een actie · één actie per deal</div>}
      </div>
      {alerts.length === 0 ? (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "14px 20px", fontSize: 13, color: "#16a34a" }}>Geen deadlines of acties die vandaag aandacht vragen.</div>
      ) : shown.map((a) => <Row key={a.dealId} alert={a} />)}
      {rest.length > 0 && (
        <button onClick={() => setShowAll((s) => !s)} style={{ background: "none", border: "none", color: "#0284c7", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}>
          {showAll ? "Minder tonen" : `Alles tonen (${rest.length} meer)`}
        </button>
      )}
    </div>
  );
}
