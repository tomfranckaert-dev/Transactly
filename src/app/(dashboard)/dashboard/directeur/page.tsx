"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Deal } from "@/types/database";
import { buildDashboard, loadDashboardExtras, type Dashboard } from "@/lib/dashboard-data";
import { todayISO } from "@/lib/dates";
import { courtageOf, dealPrice } from "@/lib/metrics";

const supabase = createClient();

const TEAM = [
  { id: "1", name: "Marco de Boer",  initials: "MB", color: "var(--petrol)" },
  { id: "2", name: "Lisa Vermeer",   initials: "LV", color: "var(--petrol)" },
  { id: "3", name: "Jeroen Smit",    initials: "JS", color: "var(--done)" },
  { id: "4", name: "Sarah Bakker",   initials: "SB", color: "var(--deadline)" },
  { id: "5", name: "Thomas Klein",   initials: "TK", color: "var(--risk)" },
];

const STAGES: { key: string; label: string; color: string }[] = [
  { key: "lead",         label: "Lead",         color: "var(--ink-muted)" },
  { key: "bezichtiging", label: "Bezichtiging", color: "var(--deadline)" },
  { key: "bod",          label: "Bod",          color: "var(--deadline)" },
  { key: "koopakte",     label: "Koopakte",     color: "var(--petrol)" },
  { key: "voorwaarden",  label: "Voorwaarden",  color: "var(--petrol)" },
  { key: "financiering", label: "Financiering", color: "var(--petrol)" },
  { key: "overdracht",   label: "Overdracht",   color: "var(--done)" },
];

interface Viewing {
  id: string;
  deal_id: string;
  scheduled_at: string;
  status: string;
  deals: { address: string | null; city: string | null } | null;
}

const fmt = (n: number) =>
  new Intl.NumberFormat("nl-NL", {
    style: "currency", currency: "EUR", maximumFractionDigits: 0,
  }).format(n);

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });

const card: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: 20,
  marginBottom: 16,
};

const sectionLabel: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: "var(--ink-muted)",
  textTransform: "uppercase",
  letterSpacing: "0.6px",
  marginBottom: 16,
};

const thStyle: React.CSSProperties = {
  padding: "8px 14px",
  textAlign: "left",
  fontSize: 11,
  fontWeight: 600,
  color: "var(--ink-muted)",
  textTransform: "uppercase",
  letterSpacing: "0.4px",
  borderBottom: "1px solid var(--line)",
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "12px 14px",
  fontSize: 13,
  color: "var(--ink)",
  borderBottom: "1px solid var(--line)",
  verticalAlign: "middle",
};

export default function DirecteurPage() {
  const router = useRouter();
  const [allDeals, setAllDeals] = useState<Deal[]>([]);
  const [dash, setDash]        = useState<Dashboard | null>(null);
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [loading, setLoading]  = useState(true);

  useEffect(() => {
    const today    = new Date().toISOString().split("T")[0];
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().split("T")[0];

    Promise.all([
      supabase.from("deals").select("*"),
      supabase
        .from("viewings")
        .select("id, deal_id, scheduled_at, status, deals(address, city)")
        .gte("scheduled_at", today)
        .lt("scheduled_at", tomorrow),
    ]).then(([{ data: d }, { data: v }]) => {
      const all = (d as Deal[]) ?? [];
      setAllDeals(all);
      loadDashboardExtras(supabase).then((extras) => setDash(buildDashboard(all, extras, todayISO())));
      setViewings((v as unknown as Viewing[]) ?? []);
      setLoading(false);
    });
  }, []);

  // Distribute by index % 5
  const deals = allDeals.filter((d) => d.stage !== "gesloten");
  const memberDeals    = TEAM.map((_, i) => deals.filter((_, idx) => idx % 5 === i));
  const memberViewings = TEAM.map((_, i) => viewings.filter((_, idx) => idx % 5 === i));

  // One metrics layer (src/lib/metrics.ts): the same numbers as the Pipeline and Overview pages.
  const totalValue    = dash?.metrics.pipelineValue ?? 0;
  const totalCourtage = dash?.metrics.courtageExpectedThisMonth ?? 0;
  const maxDeals      = Math.max(...memberDeals.map(m => m.length), 1);

  if (loading) return (
    <div className="flex-1 flex items-center justify-center bg-surface-sunken">
      <span className="text-ink-muted text-[14px]">Laden…</span>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      <div className="py-[28px] px-[32px] max-w-[1280px] my-0 mx-auto">

        {/* ── Header ── */}
        <div className="mb-[24px]">
          <h1 className="text-[24px] font-bold text-ink m-0">Kantoor Dashboard </h1>
          <p className="text-[13px] text-ink-muted mt-[4px] mx-0 mb-0">
            Voorbeeldteam (demo: de deals zijn op volgorde over 5 fictieve makelaars verdeeld) · Directeur overzicht
          </p>
        </div>

        {/* ─────────────────────────────────────────────
            SECTION 1 — KPI ROW
        ───────────────────────────────────────────── */}
        <div className="grid grid-cols-[repeat(5,1fr)] gap-[12px] mb-[16px]">
          {[
            { label: "Actieve deals",     value: dash?.metrics.activeDeals ?? deals.length, sub: "open trajecten",       accent: "var(--petrol)", href: "/dashboard" },
            { label: "Pipeline waarde",   value: fmt(totalValue),     sub: "overeengekomen of vraagprijs", accent: "var(--petrol)", href: null },
            { label: "Courtage deze maand", value: fmt(totalCourtage), sub: "1,5% van overeengekomen prijs, overdracht deze maand",      accent: "var(--done)", href: null },
            { label: "Urgente deadlines", value: dash?.metrics.urgentDeadlines ?? 0, sub: "binnen 7 dagen of te laat", accent: (dash?.metrics.urgentDeadlines ?? 0) > 0 ? "var(--risk)" : "var(--ink-muted)", href: "/dashboard" },
            { label: "Gesloten dit jaar", value: dash?.metrics.closedThisYear ?? 0, sub: "op overdrachtsdatum",  accent: "var(--done)", href: null },
          ].map(({ label, value, sub, accent, href }) => (
            <div
              key={label}
              onClick={() => href && router.push(href)}
              className="bg-surface border border-line rounded-lg py-[16px] px-[18px] transition-colors" style={{ cursor: href ? "pointer" : "default" }}
              onMouseEnter={(e) => { if (href) { e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.07)"; e.currentTarget.style.borderColor = "var(--line-strong)"; } }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.borderColor = "var(--line)"; }}
            >
              <div className="text-[22px] font-bold leading-[1]" style={{ color: accent }}>{value}</div>
              <div className="text-[12px] font-semibold text-ink mt-[6px]">{label}</div>
              <div className="text-[11px] text-ink-muted mt-[2px]">{sub}</div>
            </div>
          ))}
        </div>

        {/* ─────────────────────────────────────────────
            SECTION 2 — TEAM PRESTATIES
        ───────────────────────────────────────────── */}
        <div style={card}>
          <div style={sectionLabel}>Team Prestaties</div>
          <table className="w-full [border-collapse:collapse]">
            <thead>
              <tr>
                {["Makelaar", "Deals", "Pipeline waarde", "Courtage", "Prestatie"].map(h => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TEAM.map((member, i) => {
                const md    = memberDeals[i];
                const val   = md.reduce((s, d) => s + dealPrice(d), 0);
                const cour  = md.reduce((s, d) => s + courtageOf(d), 0);
                const pct   = Math.round((md.length / maxDeals) * 100);
                return (
                  <tr
                    key={member.id}
                    onClick={() => router.push(`/dashboard/directeur/makelaar/${member.id}`)}
                    className="cursor-pointer"
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--surface-sunken)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <td style={tdStyle}>
                      <div className="flex items-center gap-[10px]">
                        <div className="w-[30px] h-[30px] rounded-full text-on-petrol flex items-center justify-center text-[11px] font-bold shrink-0" style={{ background: member.color }}>
                          {member.initials}
                        </div>
                        <span className="font-semibold text-ink">{member.name}</span>
                      </div>
                    </td>
                    <td className="font-bold text-ink" style={{ ...tdStyle }}>{md.length}</td>
                    <td style={tdStyle}>{fmt(val)}</td>
                    <td className="text-done font-semibold" style={{ ...tdStyle }}>{fmt(cour)}</td>
                    <td className="min-w-[130px]" style={{ ...tdStyle }}>
                      <div className="flex items-center gap-[8px]">
                        <div className="flex-1 bg-surface-sunken rounded-sm h-[6px]">
                          <div className="rounded-sm h-[6px]" style={{ width: `${pct}%`, background: member.color }} />
                        </div>
                        <span className="text-[11px] text-ink-muted min-w-[30px]">{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-surface-sunken">
                <td className="font-bold text-ink border-t-2 border-line" style={{ ...tdStyle }}>Totaal</td>
                <td className="font-bold text-ink border-t-2 border-line" style={{ ...tdStyle }}>{deals.length}</td>
                <td className="font-bold text-ink border-t-2 border-line" style={{ ...tdStyle }}>{fmt(totalValue)}</td>
                <td className="font-bold text-done border-t-2 border-line" style={{ ...tdStyle }}>{fmt(totalCourtage)}</td>
                <td className="border-t-2 border-line" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* ─────────────────────────────────────────────
            SECTION 3 — TEAM AGENDA VANDAAG
        ───────────────────────────────────────────── */}
        <div style={card}>
          <div className="flex items-center justify-between mb-[16px]">
            <div style={sectionLabel}>Team Agenda Vandaag</div>
            <span className="text-[12px] text-ink-muted">
              {new Date().toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}
            </span>
          </div>

          <div className="grid grid-cols-[repeat(5,1fr)] gap-[10px] mb-[14px]">
            {TEAM.map((member, i) => {
              const mv = memberViewings[i];
              return (
                <div key={member.id} className="border border-line rounded-lg overflow-hidden">
                  {/* Column header */}
                  <div className="py-[10px] px-[12px] bg-surface-sunken border-b border-line flex items-center gap-[8px]">
                    <div className="w-[26px] h-[26px] rounded-full text-on-petrol flex items-center justify-center text-[10px] font-bold shrink-0" style={{ background: member.color }}>
                      {member.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold text-ink whitespace-nowrap overflow-hidden text-ellipsis">
                        {member.name.split(" ")[0]}
                      </div>
                      <div className="text-[10px] text-ink-muted">{mv.length} afspraken</div>
                    </div>
                  </div>

                  {/* Cards */}
                  <div className="p-[8px] flex flex-col gap-[6px] min-h-[80px]">
                    {mv.length === 0 ? (
                      <div className="flex items-center justify-center h-[64px] text-ink-muted text-[11px]">
                        Geen afspraken
                      </div>
                    ) : mv.map(v => {
                      const addr = v.deals
                        ? [v.deals.address, v.deals.city].filter(Boolean).join(", ")
                        : "Onbekend adres";
                      return (
                        <Link key={v.id} href={`/dashboard/${v.deal_id}?section=bezichtigingen`} className="block bg-surface-sunken border border-line rounded-lg py-[8px] px-[10px] no-underline hover:border-line-strong">
                          <div className="num text-[12px] font-bold text-ink">{fmtTime(v.scheduled_at)}</div>
                          <div className="text-[11px] text-ink mt-[2px] leading-[1.4]">{addr}</div>
                          <span className="inline-block mt-[4px] text-[10px] font-semibold rounded-sm py-[1px] px-[6px]" style={{ background: "var(--petrol-tint)", color: member.color }}>
                            Bezichtiging
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="text-[12px] text-ink-muted pt-[12px] border-t border-line">
            <strong className="text-ink">{viewings.length}</strong> bezichtigingen vandaag ·{" "}
            <strong className="text-ink">{memberViewings.filter(mv => mv.length > 0).length}</strong> makelaars actief
          </div>
        </div>

        {/* ─────────────────────────────────────────────
            SECTION 4 — PIPELINE DISTRIBUTIE
        ───────────────────────────────────────────── */}
        <div style={card}>
          <div style={sectionLabel}>Pipeline Distributie</div>
          <div className="flex flex-col gap-[10px]">
            {STAGES.map(({ key, label, color }) => {
              const totalDeals = deals.length || 1;
              const count = deals.filter(d => d.stage === key).length;
              const pct   = Math.round((count / totalDeals) * 100);
              return (
                <div key={key} className="flex items-center gap-[12px]">
                  <div className="w-[96px] text-[12px] text-ink-muted font-medium shrink-0">{label}</div>
                  <div className="flex-1 bg-surface-sunken rounded-md h-[10px] overflow-hidden">
                    <div className="rounded-md h-[10px]" style={{ width: `${pct}%`, background: color }} />
                  </div>
                  <div className="flex items-center gap-[6px] shrink-0">
                    <span className="text-[12px] font-bold text-ink">{count}</span>
                    <span className="text-[11px] text-ink-muted">deals · {pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
