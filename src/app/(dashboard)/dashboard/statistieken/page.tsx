"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { DealStage } from "@/types/database";

const INZICHTEN_TABS = [
  { id: "statistieken", label: "Statistieken", href: "/dashboard/statistieken" },
  { id: "wwft",         label: "Wwft Overzicht", href: "/dashboard/wwft" },
  { id: "marktkaart",   label: "Marktkaart",    href: "/dashboard/marktkaart" },
];

function InzichtenTabs() {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <div className="flex border-b border-line bg-surface py-0 px-[24px] shrink-0">
      {INZICHTEN_TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(tab.href + "/");
        return (
          <button
            key={tab.id}
            onClick={() => router.push(tab.href)}
            className="text-[13px] py-[10px] px-[16px] border-0 bg-transparent cursor-pointer transition-colors mb-[-1px]" style={{ fontWeight: active ? 600 : 400, color: active ? "var(--petrol)" : "var(--ink-muted)", borderBottom: `2px solid ${active ? "var(--petrol)" : "transparent"}` }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

const STAGES: { id: DealStage; label: string; color: string }[] = [
  { id: "lead",         label: "Lead",         color: "var(--ink-muted)" },
  { id: "bezichtiging", label: "Bezichtiging", color: "var(--deadline)" },
  { id: "bod",          label: "Bod",          color: "var(--petrol)" },
  { id: "koopakte",     label: "Koopakte",     color: "var(--petrol)" },
  { id: "voorwaarden",  label: "Voorwaarden",  color: "var(--risk)" },
  { id: "financiering", label: "Financiering", color: "var(--deadline)" },
  { id: "overdracht",   label: "Overdracht",   color: "var(--done)" },
  { id: "gesloten",     label: "Gesloten",     color: "var(--petrol)" },
];

const COURTAGE = 0.015;

interface Deal {
  id: string;
  address: string | null;
  title: string | null;
  stage: string;
  agreed_price: number | null;
  created_at: string;
  updated_at: string | null;
}

function fmt(v: number) {
  return "€ " + Math.round(v).toLocaleString("nl-NL");
}

function KpiCard({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="bg-surface border border-line rounded-lg py-[18px] px-[20px]">
      <div className="text-[10px] font-semibold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">
        {label}
      </div>
      <div className="text-[22px] font-bold tracking-[-0.5px] mb-[4px]" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] text-ink-muted">{sub}</div>
    </div>
  );
}

export default function StatistiekenPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [messages, setMessages] = useState<{ id: string }[]>([]);
  const [viewings, setViewings] = useState<{ id: string }[]>([]);
  const [calls, setCalls] = useState<{ id: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const { data: dealsData } = await supabase
        .from("deals")
        .select("id, address, title, stage, agreed_price, created_at, updated_at")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false });

      const dealList = (dealsData ?? []) as Deal[];
      setDeals(dealList);

      const dealIds = dealList.map((d) => d.id);

      if (dealIds.length > 0) {
        const [{ data: msgs }, { data: views }, { data: callsData }] = await Promise.all([
          supabase.from("messages").select("id, created_at").in("deal_id", dealIds),
          supabase.from("viewings").select("id, created_at").in("deal_id", dealIds),
          supabase.from("calls").select("id, created_at").in("deal_id", dealIds),
        ]);
        setMessages(msgs ?? []);
        setViewings(views ?? []);
        setCalls(callsData ?? []);
      }

      setLoading(false);
    }
    load();
  }, []);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const closed = deals.filter((d) => d.stage?.toLowerCase() === "gesloten");
  const active = deals.filter((d) => d.stage?.toLowerCase() !== "gesloten");

  const closedThisMonth = closed.filter((d) => new Date(d.created_at) >= startOfMonth);
  const createdThisMonth = deals.filter((d) => new Date(d.created_at) >= startOfMonth);

  const conversionRate =
    createdThisMonth.length > 0
      ? Math.round((closedThisMonth.length / createdThisMonth.length) * 100)
      : 0;

  const avgDays =
    active.length > 0
      ? Math.round(
          active.reduce(
            (s, d) => s + Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000),
            0
          ) / active.length
        )
      : 0;

  const totalCourtage = closed.reduce((s, d) => s + (d.agreed_price ?? 0) * COURTAGE, 0);
  const avgCourtage = closed.length > 0 ? totalCourtage / closed.length : 0;
  const highestDeal = closed.length > 0
    ? closed.reduce((max, d) => ((d.agreed_price ?? 0) > (max.agreed_price ?? 0) ? d : max), closed[0])
    : null;
  const pipelineCourtage = active.reduce((s, d) => s + (d.agreed_price ?? 0) * COURTAGE, 0);
  const stuckDeals = active.filter(
    (d) => Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000) > 21
  );

  const stageCounts = STAGES.map((s) => {
    const stageDeals = deals.filter((d) => d.stage?.toLowerCase() === s.id);
    const avgInStage =
      stageDeals.length > 0
        ? Math.round(
            stageDeals.reduce(
              (sum, d) => sum + Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000),
              0
            ) / stageDeals.length
          )
        : 0;
    return { ...s, count: stageDeals.length, avgDays: avgInStage };
  });
  const maxCount = Math.max(...stageCounts.map((s) => s.count), 1);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-[56px] bg-surface flex items-center py-0 px-[24px] shrink-0">
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Inzichten</span>
        </div>
        <InzichtenTabs />
        <div className="flex-1 flex items-center justify-center bg-surface-sunken">
          <span className="text-[13px] text-ink-muted">Laden…</span>
        </div>
      </div>
    );
  }

  if (deals.length === 0) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-[56px] bg-surface flex items-center py-0 px-[24px] shrink-0">
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Inzichten</span>
        </div>
        <InzichtenTabs />
        <div className="flex-1 flex items-center justify-center bg-surface-sunken">
          <div className="text-center">
            <div className="text-[40px] mb-[12px]"></div>
            <div className="text-[16px] font-bold text-ink mb-[6px]">Nog geen deals</div>
            <div className="text-[13px] text-ink-muted mb-[20px]">Maak je eerste deal aan om statistieken te zien</div>
            <button
              onClick={() => router.push("/dashboard/new-deal")}
              className="bg-petrol text-on-petrol border-0 rounded-lg py-[10px] px-[20px] text-[13px] font-semibold cursor-pointer"
            >
              + Eerste deal aanmaken
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b-0 flex items-center justify-between py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Inzichten</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">{deals.length} deals totaal</span>
        </div>
      </div>
      <InzichtenTabs />

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px] flex flex-col gap-[16px]">

        {/* Blok 1 — Productiviteit */}
        <div>
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">
            Productiviteit
          </div>
          <div className="grid grid-cols-[repeat(4,_1fr)] gap-[12px]">
            <KpiCard label="Deals aangemaakt" value={createdThisMonth.length.toString()} sub="deze maand" color="var(--petrol)" />
            <KpiCard label="Deals gesloten"   value={closedThisMonth.length.toString()} sub="deze maand"  color="var(--done)" />
            <KpiCard label="Conversieratio"   value={`${conversionRate}%`} sub="aangemaakt → gesloten" color="var(--petrol)" />
            <KpiCard label="Gem. doorlooptijd" value={avgDays > 0 ? `${avgDays} dagen` : "—"} sub="actieve deals" color="var(--deadline)" />
          </div>
        </div>

        {/* Blok 2 — Financieel */}
        <div>
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">
            Financieel
          </div>
          <div className="grid grid-cols-[repeat(4,_1fr)] gap-[12px]">
            <KpiCard label="Courtage dit jaar"      value={totalCourtage > 0 ? fmt(totalCourtage) : "—"} sub="excl. BTW" color="var(--done)" />
            <KpiCard label="Gem. courtage per deal" value={avgCourtage > 0 ? fmt(avgCourtage) : "—"}     sub={`${closed.length} gesloten deals`} color="var(--petrol)" />
            <KpiCard
              label="Hoogste deal"
              value={highestDeal?.agreed_price ? fmt(highestDeal.agreed_price) : "—"}
              sub={highestDeal?.address ?? highestDeal?.title ?? ""}
              color="var(--petrol)"
            />
            <KpiCard label="Pipeline verwacht" value={pipelineCourtage > 0 ? fmt(pipelineCourtage) : "—"} sub={`${active.length} actieve deals`} color="var(--deadline)" />
          </div>
        </div>

        {/* Blok 3 — Pipeline gezondheid */}
        <div className="bg-surface border border-line rounded-lg py-[20px] px-[24px]">
          <div className="flex justify-between items-center mb-[16px]">
            <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">
              Pipeline gezondheid
            </div>
            {stuckDeals.length > 0 && (
              <span className="text-[11px] font-bold bg-risk-tint text-risk rounded-lg py-[3px] px-[10px]">
                {stuckDeals.length} deal{stuckDeals.length === 1 ? "" : "s"} vastgelopen
              </span>
            )}
          </div>

          {/* Stage bars */}
          <div className="flex flex-col gap-[10px]" style={{ marginBottom: stuckDeals.length > 0 ? 16 : 0 }}>
            {stageCounts.map((s) => (
              <div key={s.id} className="flex items-center gap-[12px]">
                <span className="text-[12px] text-ink-muted w-[100px] shrink-0">{s.label}</span>
                <div className="flex-1 bg-surface-sunken rounded-sm h-[20px] overflow-hidden">
                  <div className="h-full rounded-sm transition-colors" style={{ width: `${(s.count / maxCount) * 100}%`, background: s.color, minWidth: s.count > 0 ? 4 : 0 }} />
                </div>
                <span className="text-[12px] font-semibold text-ink w-[24px] text-right shrink-0">
                  {s.count}
                </span>
                <span className="text-[10px] text-ink-muted w-[72px] shrink-0">
                  {s.count > 0 ? `gem. ${s.avgDays}d` : ""}
                </span>
              </div>
            ))}
          </div>

          {/* Stuck deals banner */}
          {stuckDeals.length > 0 && (
            <div className="bg-deadline-tint border border-line rounded-lg py-[12px] px-[16px]">
              <div className="text-[12px] font-semibold text-deadline mb-[10px]">
                {stuckDeals.length} deal{stuckDeals.length === 1 ? "" : "s"} {stuckDeals.length === 1 ? "staat" : "staan"} langer dan 21 dagen in dezelfde fase
              </div>
              <div className="flex flex-col gap-[6px]">
                {stuckDeals.map((d) => {
                  const days = Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000);
                  return (
                    <div
                      key={d.id}
                      onClick={() => router.push(`/dashboard/${d.id}`)}
                      className="flex items-center justify-between py-[8px] px-[12px] bg-surface border border-line rounded-lg cursor-pointer"
                    >
                      <span className="text-[13px] font-medium text-ink">
                        {d.address ?? d.title ?? "Onbekend adres"}
                      </span>
                      <div className="flex items-center gap-[8px]">
                        <span className="text-[11px] text-ink-muted">{d.stage}</span>
                        <span className="text-[11px] font-bold text-deadline">{days} dagen</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Blok 4 — Activiteit */}
        <div>
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">
            Activiteit
          </div>
          <div className="grid grid-cols-[repeat(4,_1fr)] gap-[12px]">
            <KpiCard label="WhatsApp berichten" value={(messages.length).toString()} sub="totaal verstuurd" color="var(--done)" />
            <KpiCard label="Bezichtigingen"     value={(viewings.length).toString()} sub="gelogd"           color="var(--petrol)" />
            <KpiCard label="Gesprekken"         value={(calls.length).toString()}    sub="gelogd"           color="var(--petrol)" />
            <KpiCard label="Actieve deals"      value={active.length.toString()}     sub="in pipeline"      color="var(--deadline)" />
          </div>
        </div>

      </div>
    </div>
  );
}
