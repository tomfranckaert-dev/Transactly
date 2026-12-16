"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { buildAgenda, groupOf, shortDate, GROUP_ORDER, type AgendaItem, type AgendaGroup } from "@/lib/agenda";
import { todayISO } from "@/lib/dates";
import Breadcrumb from "@/components/Breadcrumb";

type Filter = "alles" | "bezichtigingen" | "afwikkeling";

const KIND: Record<AgendaItem["kind"], { word: string; color: string; bg: string }> = {
  bezichtiging: { word: "Bezichtiging", color: "var(--petrol)", bg: "var(--petrol-tint)" },
  afwikkeling: { word: "Deadline", color: "var(--deadline)", bg: "var(--deadline-tint)" },
  transport: { word: "Transport", color: "var(--done)", bg: "var(--done-tint)" },
};

function Row({ item, sameDay }: { item: AgendaItem; sameDay: boolean }) {
  const k = KIND[item.kind];
  const late = item.state === "te_laat";
  const done = item.state === "klaar";
  return (
    <Link
      href={`/dashboard/${item.dealId}?section=${item.section}`}
      className="flex items-start gap-[14px] bg-surface border border-line rounded-lg py-[12px] px-[14px] no-underline hover:border-line-strong"
      style={{ opacity: done ? 0.6 : 1 }}
    >
      <div className="w-[76px] shrink-0 whitespace-nowrap">
        {!sameDay && <div className="text-[12px] font-semibold" style={{ color: late ? "var(--risk)" : "var(--ink)" }}>{shortDate(item.date)}</div>}
        {item.time
          ? <div className="num text-[12px]" style={{ color: sameDay ? "var(--ink)" : "var(--ink-muted)", fontWeight: sameDay ? 600 : 400 }}>{item.time}</div>
          : <div className="text-[12px] text-ink-muted">hele dag</div>}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-semibold text-ink">{item.label}</div>
        <div className="text-[12px] text-ink-muted truncate">{item.address}{item.note ? ` · ${item.note}` : ""}</div>
      </div>
      <span
        className="text-[11px] font-semibold py-[2px] px-[8px] rounded-[3px] shrink-0 whitespace-nowrap"
        style={late ? { color: "var(--risk)", background: "var(--risk-tint)" } : done ? { color: "var(--done)", background: "var(--done-tint)" } : { color: k.color, background: k.bg }}
      >
        {late ? "Te laat" : done ? "Klaar" : item.note ? "Verlengd" : k.word}
      </span>
    </Link>
  );
}

export default function AgendaPage() {
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("alles");
  const [showDone, setShowDone] = useState(false);
  const [agent, setAgent] = useState<{ id: string; name: string } | null>(null);
  const today = todayISO();

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // ?makelaar=<id> (from Kantoor) narrows the agenda to one makelaar's deals; "geen" = not assigned.
      const makelaar = new URLSearchParams(window.location.search).get("makelaar");
      const { data: all } = await supabase.from("deals").select("*").eq("owner_id", user.id);
      const deals = (all ?? []).filter((d) => !makelaar || (makelaar === "geen" ? !d.agent_id : d.agent_id === makelaar));
      if (makelaar) {
        const { data: member } = makelaar === "geen" ? { data: null } : await supabase.from("team_members").select("id, name").eq("id", makelaar).maybeSingle();
        setAgent({ id: makelaar, name: member?.name ?? "Niet toegewezen" });
      }
      const ids = (deals ?? []).map((d) => d.id);
      const [viewings, milestones] = ids.length === 0 ? [{ data: [] }, { data: [] }] : await Promise.all([
        supabase.from("viewings").select("id, deal_id, scheduled_at, status").in("deal_id", ids),
        supabase.from("milestones").select("id, deal_id, type, label, due_date, extended_until, status").in("deal_id", ids),
      ]);
      setItems(buildAgenda({ deals, viewings: viewings.data ?? [], milestones: milestones.data ?? [] }, todayISO()));
      setLoading(false);
    })();
  }, []);

  const visible = useMemo(() => items.filter((i) =>
    (filter === "alles" || (filter === "bezichtigingen" ? i.kind === "bezichtiging" : i.kind !== "bezichtiging")) &&
    (showDone || groupOf(i, today) !== "Afgerond")), [items, filter, showDone, today]);

  const grouped = useMemo(() => {
    const g = new Map<AgendaGroup, AgendaItem[]>();
    for (const i of visible) { const k = groupOf(i, today); if (!g.has(k)) g.set(k, []); g.get(k)!.push(i); }
    const done = g.get("Afgerond"); if (done) done.reverse(); // most recent first
    return g;
  }, [visible, today]);

  const count = (f: Filter) => items.filter((i) => groupOf(i, today) !== "Afgerond" && (f === "alles" || (f === "bezichtigingen" ? i.kind === "bezichtiging" : i.kind !== "bezichtiging"))).length;
  const late = items.filter((i) => i.state === "te_laat").length;

  if (loading) return <div className="flex-1 flex items-center justify-center bg-surface-sunken"><span className="text-[13px] text-ink-muted">Laden…</span></div>;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="bg-surface border-b border-line py-[12px] px-[16px] md:px-[24px] shrink-0 flex flex-col gap-[10px]">
        {agent && <Breadcrumb items={[{ label: "Kantoor", href: "/dashboard/directeur" }, { label: `Agenda van ${agent.name}` }]} />}
        <div className="flex items-baseline justify-between gap-[12px]">
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Agenda</span>
          <span className="text-[12px] text-ink-muted">{count("alles")} gepland{late > 0 && <span className="text-risk font-semibold"> · {late} te laat</span>}</span>
        </div>
        <div className="flex flex-wrap items-center gap-[6px]">
          {(["alles", "bezichtigingen", "afwikkeling"] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className="py-[5px] px-[12px] rounded-md text-[12px] cursor-pointer whitespace-nowrap border"
              style={filter === f ? { background: "var(--petrol)", color: "var(--on-petrol)", borderColor: "var(--petrol)", fontWeight: 600 } : { background: "var(--surface)", color: "var(--ink-muted)", borderColor: "var(--line)" }}>
              {f === "alles" ? "Alles" : f === "bezichtigingen" ? "Bezichtigingen" : "Afwikkeling"} <span className="num">{count(f)}</span>
            </button>
          ))}
          <label className="md:ml-auto flex items-center gap-[6px] text-[12px] text-ink-muted whitespace-nowrap cursor-pointer">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Afgerond tonen
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[16px] px-[16px] md:py-[20px] md:px-[24px] flex flex-col gap-[20px]">
        {visible.length === 0 ? (
          <div className="bg-surface border border-line rounded-lg py-[48px] px-[24px] text-center">
            <div className="text-[14px] font-semibold text-ink mb-[6px]">Niets gepland</div>
            <div className="text-[13px] text-ink-muted">Bezichtigingen en datums uit de afwikkeling verschijnen hier vanzelf.</div>
          </div>
        ) : GROUP_ORDER.filter((g) => grouped.has(g)).map((g) => (
          <section key={g}>
            <div className="text-[11px] font-bold uppercase tracking-[0.8px] mb-[8px]" style={{ color: g === "Te laat" ? "var(--risk)" : "var(--ink-muted)" }}>
              {g} <span className="num font-normal">· {grouped.get(g)!.length}</span>
            </div>
            <div className="flex flex-col gap-[8px]">
              {grouped.get(g)!.map((i) => <Row key={i.id} item={i} sameDay={g === "Vandaag" || g === "Morgen"} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
