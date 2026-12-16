"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { GROUP_ORDER, groupOf, shortDate, type AgendaGroup } from "@/lib/agenda";
import { PHASES, PHASE_LABEL, filterPlan, phaseCounts, type Phase, type PlanItem } from "@/lib/agenda-plan";
import { loadPlanData, planOf, type PlanData } from "@/lib/agenda-store";
import { addDays, todayISO } from "@/lib/dates";
import Breadcrumb from "@/components/Breadcrumb";
import { Button, Chip } from "@/components/ui";
import type { ChipKind } from "@/components/ui";
import WeekView from "@/components/agenda/WeekView";
import IcalLink from "@/components/agenda/IcalLink";
import NewAppointment, { type DealOption } from "@/components/agenda/NewAppointment";

const sel = "h-8 rounded-md border border-line bg-surface px-2 text-[12px] text-ink";

function Row({ item, sameDay }: { item: PlanItem; sameDay: boolean }) {
  const late = item.state === "te_laat", done = item.state === "klaar";
  const chip: { kind: ChipKind; label: string } = late ? { kind: "risk", label: "Te laat" } : done ? { kind: "done", label: "Klaar" } : item.kind === "info" ? { kind: "neutral", label: "Info" } : { kind: "info", label: PHASE_LABEL[item.phase] };
  return (
    <Link href={item.href} data-testid="agenda-row" data-phase={item.phase}
      className={`flex items-start gap-3.5 rounded-lg border border-line bg-surface px-3.5 py-3 no-underline hover:border-line-strong ${done ? "opacity-60" : ""}`}>
      <div className="w-[76px] shrink-0 whitespace-nowrap">
        {!sameDay && <div className={`text-[12px] font-semibold ${late ? "text-risk" : "text-ink"}`}>{shortDate(item.date)}</div>}
        {item.time ? <div className={`num text-[12px] ${sameDay ? "font-semibold text-ink" : "text-ink-muted"}`}>{item.time}{item.endTime ? `-${item.endTime}` : ""}</div> : <div className="text-[12px] text-ink-muted">hele dag</div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-ink">{item.label}</div>
        <div className="truncate text-[12px] text-ink-muted">{item.address}{item.note ? ` · ${item.note}` : ""}</div>
        {item.warning && <div className="mt-0.5 text-[12px] font-medium text-deadline">{item.warning}</div>}
      </div>
      <Chip kind={chip.kind}>{chip.label}</Chip>
    </Link>
  );
}

export default function AgendaPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PlanData | null>(null);
  const [view, setView] = useState<"lijst" | "week">("lijst");
  const [phase, setPhase] = useState<Phase | "">("");
  const [agentId, setAgentId] = useState("");
  const [dealId, setDealId] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [anchor, setAnchor] = useState(todayISO());
  const [creating, setCreating] = useState(false);
  const [agentName, setAgentName] = useState<string | null>(null);
  const today = todayISO();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // ?makelaar=<id> (from Kantoor) narrows the agenda to one makelaar; "geen" = not assigned.
    const qs = new URLSearchParams(window.location.search);
    const makelaar = qs.get("makelaar");
    if (makelaar) setAgentId(makelaar);
    if (qs.get("fase") && (PHASES as readonly string[]).includes(qs.get("fase")!)) setPhase(qs.get("fase") as Phase);
    const loaded = await loadPlanData(supabase, user.id);
    if (makelaar && makelaar !== "geen") setAgentName(loaded.agents.find((t) => t.id === makelaar)?.name ?? null); else if (makelaar) setAgentName("Niet toegewezen");
    setData(loaded);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const plan = useMemo(() => (data ? planOf(data, today) : ([] as PlanItem[])), [data, today]);
  const visible = useMemo(() => filterPlan(plan, { phase: phase || null, agentId: agentId || null, dealId: dealId || null }).filter((i) => showDone || groupOf(i, today) !== "Afgerond"), [plan, phase, agentId, dealId, showDone, today]);
  const counts = useMemo(() => phaseCounts(filterPlan(plan, { agentId: agentId || null, dealId: dealId || null })), [plan, agentId, dealId]);
  const grouped = useMemo(() => {
    const g = new Map<AgendaGroup, PlanItem[]>();
    for (const i of visible) { const k = groupOf(i, today); if (!g.has(k)) g.set(k, []); g.get(k)!.push(i); }
    const done = g.get("Afgerond"); if (done) done.reverse();
    return g;
  }, [visible, today]);
  const late = visible.filter((i) => i.state === "te_laat").length;

  if (loading || !data) return <div className="flex flex-1 items-center justify-center bg-surface-sunken"><span className="text-[13px] text-ink-muted">Laden...</span></div>;
  const dealOptions: DealOption[] = data.deals.map((d) => ({ id: d.id, label: [d.address ?? d.title, d.city].filter(Boolean).join(", "), agent_id: d.agent_id ?? null }));

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-line bg-surface px-4 py-3 md:px-6">
        {agentName && <Breadcrumb items={[{ label: "Kantoor", href: "/dashboard/directeur" }, { label: `Agenda van ${agentName}` }]} />}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <span className="text-[20px] font-bold tracking-[-0.5px] text-ink">Agenda</span>
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-ink-muted">{visible.filter((i) => i.state !== "klaar").length} gepland{late > 0 && <span className="font-semibold text-risk"> · {late} te laat</span>}</span>
            <Button size="sm" variant="primary" onClick={() => setCreating(true)}>Nieuwe afspraak</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Fase">
          <button aria-pressed={phase === ""} onClick={() => setPhase("")} className={`rounded-md border px-3 py-1 text-[12px] ${phase === "" ? "border-petrol bg-petrol text-on-petrol font-semibold" : "border-line bg-surface text-ink-muted"}`}>Alles</button>
          {PHASES.map((p) => (
            <button key={p} aria-pressed={phase === p} onClick={() => setPhase(p)} className={`whitespace-nowrap rounded-md border px-3 py-1 text-[12px] ${phase === p ? "border-petrol bg-petrol text-on-petrol font-semibold" : "border-line bg-surface text-ink-muted"}`}>
              {PHASE_LABEL[p]} <span className="num">{counts[p]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Weergave" className="flex overflow-hidden rounded-md border border-line">
            {(["lijst", "week"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`px-3 py-1 text-[12px] ${view === v ? "bg-petrol-tint font-semibold text-petrol" : "bg-surface text-ink-muted"}`}>{v === "lijst" ? "Lijst" : "Week"}</button>)}
          </div>
          <select aria-label="Makelaar" className={sel} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">Alle makelaars</option>{data.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="geen">Niet toegewezen</option>
          </select>
          <select aria-label="Dossier" className={`${sel} max-w-[220px]`} value={dealId} onChange={(e) => setDealId(e.target.value)}>
            <option value="">Alle dossiers</option>{dealOptions.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
          {view === "lijst" && <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-muted md:ml-auto"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Afgerond tonen</label>}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto bg-surface-sunken px-4 py-4 md:px-6 md:py-5">
        {view === "week" ? (
          <WeekView items={visible.filter((i) => i.state !== "klaar" || i.date >= addDays(anchor, -7))} anchor={anchor} today={today} onShift={(n) => setAnchor((a) => addDays(a, n))} showGaps={!!agentId && agentId !== "geen"} />
        ) : visible.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface px-6 py-12 text-center">
            <div className="mb-1.5 text-[14px] font-semibold text-ink">Niets gepland</div>
            <div className="text-[13px] text-ink-muted">Bezichtigingen, afspraken en alle datums rond een dossier verschijnen hier vanzelf.</div>
          </div>
        ) : GROUP_ORDER.filter((g) => grouped.has(g)).map((g) => (
          <section key={g}>
            <div className={`mb-2 text-[11px] font-bold uppercase tracking-[0.8px] ${g === "Te laat" ? "text-risk" : "text-ink-muted"}`}>{g} <span className="num font-normal">· {grouped.get(g)!.length}</span></div>
            <div className="flex flex-col gap-2">{grouped.get(g)!.map((i) => <Row key={i.id} item={i} sameDay={g === "Vandaag" || g === "Morgen"} />)}</div>
          </section>
        ))}
      </div>
      <div className="shrink-0 border-t border-line bg-surface px-4 py-2 md:px-6"><IcalLink /></div>
      {creating && <NewAppointment deals={dealOptions} contacts={data.contacts} agents={data.agents} items={plan} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void load(); }} />}
    </div>
  );
}
