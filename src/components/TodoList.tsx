"use client";

import { useState } from "react";
import Link from "next/link";
import { splitTodo, TODO_LIMIT, type Alert } from "@/lib/alerts";
import { href as alertHref } from "@/lib/alert-links";
import { Chip, type ChipKind } from "@/components/ui";

const CHIP: Record<Alert["kind"], { kind: ChipKind; label: string }> = {
  deadline: { kind: "risk", label: "Deadline" },
  bod: { kind: "deadline", label: "Bod" },
  missing: { kind: "deadline", label: "Ontbreekt" },
  wwft: { kind: "risk", label: "Wwft" },
  feedback: { kind: "info", label: "Feedback" },
  afspraak: { kind: "info", label: "Afspraak" },
  verkoper: { kind: "info", label: "Verkoper" },
  idle: { kind: "neutral", label: "Volgende stap" },
};

function Row({ alert }: { alert: Alert }) {
  const chip = CHIP[alert.kind];
  return (
    <li data-testid="todo-row" className="border-b border-line last:border-b-0">
      <Link href={alertHref(alert)} className="flex flex-col gap-1 py-3 md:flex-row md:items-center md:gap-3 hover:bg-surface-sunken -mx-2 px-2 rounded-md">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip kind={chip.kind}>{chip.label}</Chip>
            <span className="text-[13px] font-semibold text-ink">{alert.title}</span>
          </div>
          <div className="mt-0.5 text-[12px] text-ink">{alert.dealLabel}</div>
          <div className="text-[12px] text-ink-muted">{alert.subtitle}</div>
        </div>
        <span className="whitespace-nowrap text-[12px] font-semibold text-petrol">{alert.cta} →</span>
      </Link>
    </li>
  );
}

/** "Vandaag doen": the five most important actions (one per deal); the rest sits behind "Alles tonen". */
export default function TodoList({ alerts }: { alerts: Alert[] }) {
  const [showAll, setShowAll] = useState(false);
  const { top, rest } = splitTodo(alerts, TODO_LIMIT);
  const shown = showAll ? alerts : top;
  return (
    <section id="vandaag-doen" aria-labelledby="vandaag-doen-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="vandaag-doen-titel" className="text-[14px] font-semibold text-ink">Vandaag doen</h2>
        {alerts.length > 0 && <span className="text-[12px] text-ink-muted">{alerts.length} deal{alerts.length === 1 ? "" : "s"} · één actie per deal</span>}
      </div>
      {alerts.length === 0 ? (
        <p className="py-3 text-[13px] text-ink-muted">Geen deadlines of acties die vandaag aandacht vragen.</p>
      ) : (
        <ul className="m-0 list-none p-0">{shown.map((a) => <Row key={a.dealId} alert={a} />)}</ul>
      )}
      {rest.length > 0 && (
        <button onClick={() => setShowAll((s) => !s)} className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-semibold text-petrol">
          {showAll ? "Minder tonen" : `Alles tonen (${rest.length} meer)`}
        </button>
      )}
    </section>
  );
}
