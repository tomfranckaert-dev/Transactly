"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { DealStage } from "@/types/database";

const STAGES: { id: DealStage; label: string; color: string }[] = [
  { id: "lead",         label: "Lead",         color: "var(--ink-muted)" },
  { id: "bezichtiging", label: "Bezichtiging", color: "var(--deadline)" },
  { id: "bod",          label: "Bod",           color: "var(--petrol)" },
  { id: "koopakte",     label: "Koopakte",      color: "var(--petrol)" },
  { id: "voorwaarden",  label: "Voorwaarden",   color: "var(--risk)" },
  { id: "financiering", label: "Financiering",  color: "var(--deadline)" },
  { id: "overdracht",   label: "Overdracht",    color: "var(--done)" },
  { id: "gesloten",     label: "Gesloten",      color: "var(--petrol)" },
];

type Period = "maand" | "kwartaal" | "jaar";

interface Deal {
  id: string;
  address: string | null;
  title: string | null;
  stage: string;
  agreed_price: number | null;
  asking_price: number | null;
  value: number | null;
  created_at: string;
  updated_at: string | null;
  contacts: { name: string | null } | null;
}

function periodStart(p: Period): Date {
  const now = new Date();
  if (p === "maand")    return new Date(now.getFullYear(), now.getMonth(), 1);
  if (p === "kwartaal") return new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  return new Date(now.getFullYear(), 0, 1);
}

function formatEuro(v: number) {
  return "€ " + Math.round(v).toLocaleString("nl-NL");
}

function formatDate(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

export default function StatsPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>("jaar");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      const { data } = await supabase
        .from("deals")
        .select("id, address, title, stage, agreed_price, asking_price, value, created_at, updated_at, contacts!deals_buyer_id_fkey(name)")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false });
      setDeals((data ?? []) as unknown as Deal[]);
      setLoading(false);
    }
    load();
  }, []);

  const start = periodStart(period);
  const inPeriod = (d: Deal) => new Date(d.created_at) >= start;

  const periodDeals = deals.filter(inPeriod);

  // KPIs use period-filtered deals
  const closedInPeriod = periodDeals.filter((d) => d.stage === "gesloten");
  const closedPrices = closedInPeriod.map((d) => d.agreed_price ?? d.value ?? 0).filter((v) => v > 0);
  const totalRevenue = closedPrices.reduce((s, v) => s + v, 0);
  const avgPrice = closedPrices.length ? totalRevenue / closedPrices.length : 0;
  const activeDeals = deals.filter((d) => d.stage !== "gesloten");
  const avgDays = activeDeals.length
    ? activeDeals.reduce((s, d) => s + Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000), 0) / activeDeals.length
    : 0;

  // Bar chart uses ALL deals
  const stageCounts = STAGES.map((s) => ({
    ...s,
    count: deals.filter((d) => d.stage === s.id).length,
  }));
  const maxCount = Math.max(...stageCounts.map((s) => s.count), 1);

  // Closed deals table uses ALL closed deals
  const allClosed = deals.filter((d) => d.stage === "gesloten");

  const KPIS = [
    { label: "Deals gesloten",    value: closedInPeriod.length.toString(),                  sub: "In geselecteerde periode", accent: "var(--petrol)" },
    { label: "Totale omzet",      value: totalRevenue > 0 ? formatEuro(totalRevenue) : "—", sub: "Som gesloten deals",       accent: "var(--done)" },
    { label: "Gem. verkoopprijs", value: avgPrice > 0 ? formatEuro(avgPrice) : "—",         sub: "Gemiddelde koopsom",       accent: "var(--petrol)" },
    { label: "Gem. doorlooptijd", value: avgDays > 0 ? `${Math.round(avgDays)} dagen` : "—", sub: "Actieve deals",           accent: "var(--deadline)" },
  ];

  const PERIODS: { id: Period; label: string }[] = [
    { id: "maand",    label: "Deze maand" },
    { id: "kwartaal", label: "Dit kwartaal" },
    { id: "jaar",     label: "Dit jaar" },
  ];

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Laden…</span>
      </div>
    );
  }

  if (deals.length === 0) {
    return (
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
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center justify-between py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Statistieken</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">{deals.length} deals totaal</span>
        </div>
        <div className="flex gap-[6px]">
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className="py-[6px] px-[14px] rounded-lg text-[12px] cursor-pointer transition-colors" style={{ fontWeight: active ? "600" : "400", background: active ? "var(--petrol)" : "var(--surface)", color: active ? "var(--on-petrol)" : "var(--ink-muted)", border: active ? "1px solid var(--petrol)" : "1px solid var(--line)" }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px] flex flex-col gap-[16px]">

        {/* KPI row */}
        <div className="grid grid-cols-[repeat(4,_1fr)] gap-[12px]">
          {KPIS.map((k) => (
            <div key={k.label} className="bg-surface border border-line rounded-lg py-[18px] px-[20px]">
              <div className="text-[10px] font-semibold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">{k.label}</div>
              <div className="text-[22px] font-bold tracking-[-0.5px] mb-[4px]" style={{ color: k.accent }}>{k.value}</div>
              <div className="text-[11px] text-ink-muted">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Bar chart — ALL deals */}
        <div className="bg-surface border border-line rounded-lg py-[20px] px-[24px]">
          <div className="flex justify-between items-center mb-[16px]">
            <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">
              Deals per fase
            </div>
            <div className="text-[11px] text-ink-muted">{deals.length} totaal</div>
          </div>
          <div className="flex flex-col gap-[10px]">
            {stageCounts.map((s) => (
              <div key={s.id} className="flex items-center gap-[12px]">
                <span className="text-[12px] text-ink-muted w-[100px] shrink-0">{s.label}</span>
                <div className="flex-1 bg-surface-sunken rounded-sm h-[20px] overflow-hidden">
                  <div className="h-full rounded-sm transition-colors" style={{ width: `${(s.count / maxCount) * 100}%`, background: s.color, minWidth: s.count > 0 ? "4px" : "0" }} />
                </div>
                <span className="text-[12px] font-semibold text-ink w-[24px] text-right shrink-0">{s.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Closed deals table — ALL closed */}
        <div className="bg-surface border border-line rounded-lg overflow-hidden">
          <div className="py-[16px] px-[20px] border-b border-line flex justify-between items-center">
            <span className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">
              Gesloten deals
            </span>
            <span className="text-[11px] text-ink-muted">{allClosed.length} totaal</span>
          </div>
          {allClosed.length === 0 ? (
            <div className="py-[48px] px-[24px] text-center text-[13px] text-ink-muted">
              Nog geen gesloten deals
            </div>
          ) : (
            <table className="w-full [border-collapse:collapse]">
              <thead>
                <tr className="bg-surface-sunken">
                  {["Adres", "Koper", "Koopsom", "Aangemaakt"].map((col) => (
                    <th key={col} className="py-[10px] px-[16px] text-[10px] font-semibold text-ink-muted uppercase tracking-[0.5px] text-left border-b border-line">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allClosed.map((d, i) => (
                  <tr
                    key={d.id}
                    onClick={() => router.push(`/dashboard/${d.id}`)}
                    className="cursor-pointer" style={{ borderBottom: i < allClosed.length - 1 ? "1px solid var(--line)" : "none" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--surface-sunken)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <td className="py-[12px] px-[16px] text-[13px] font-medium text-ink">
                      {d.address ?? d.title ?? "—"}
                    </td>
                    <td className="py-[12px] px-[16px] text-[13px] text-ink-muted">
                      {d.contacts?.name ?? "—"}
                    </td>
                    <td className="py-[12px] px-[16px] text-[13px] font-semibold text-done">
                      {d.agreed_price ? formatEuro(d.agreed_price) : d.value ? formatEuro(d.value) : "—"}
                    </td>
                    <td className="py-[12px] px-[16px] text-[13px] text-ink-muted">
                      {formatDate(d.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

      </div>
    </div>
  );
}
