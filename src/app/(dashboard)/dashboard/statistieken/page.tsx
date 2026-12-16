"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { DealStage } from "@/types/database";
import { loadOwnDeals, type DashboardDeal } from "@/lib/deal-query";
import { buildDashboard, loadDashboardExtras, type Dashboard } from "@/lib/dashboard-data";
import { todayISO } from "@/lib/dates";

const INZICHTEN_TABS = [
  { id: "statistieken", label: "Statistieken", href: "/dashboard/statistieken" },
  { id: "wwft",         label: "Wwft Overzicht", href: "/dashboard/wwft" },
  { id: "marktkaart",   label: "Marktkaart",    href: "/dashboard/marktkaart" },
];

function InzichtenTabs() {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <div style={{ display: "flex", borderBottom: "1px solid #e8ecf0", background: "#fff", padding: "0 24px", flexShrink: 0 }}>
      {INZICHTEN_TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(tab.href + "/");
        return (
          <button
            key={tab.id}
            onClick={() => router.push(tab.href)}
            style={{
              fontSize: 13,
              fontWeight: active ? 600 : 400,
              color: active ? "#0284c7" : "#64748b",
              padding: "10px 16px",
              border: "none",
              borderBottom: `2px solid ${active ? "#0284c7" : "transparent"}`,
              background: "transparent",
              cursor: "pointer",
              transition: "all 0.15s",
              marginBottom: -1,
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

const STAGES: { id: DealStage; label: string }[] = [
  { id: "lead",         label: "Lead" },
  { id: "bezichtiging", label: "Bezichtiging" },
  { id: "bod",          label: "Bod" },
  { id: "koopakte",     label: "Koopakte" },
  { id: "voorwaarden",  label: "Voorwaarden" },
  { id: "financiering", label: "Financiering" },
  { id: "overdracht",   label: "Overdracht" },
  { id: "gesloten",     label: "Gesloten" },
];

const euro = (v: number) => "€ " + Math.round(v).toLocaleString("nl-NL");

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, padding: "16px 18px" }}>
      <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, color: "#0f172a", fontVariantNumeric: "tabular-nums", marginBottom: 4 }}>{value}</div>
      <div style={{ fontSize: 12, color: "#94a3b8" }}>{sub}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 style={{ fontSize: 13, fontWeight: 600, color: "#334155", margin: "0 0 10px" }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>{children}</div>
    </section>
  );
}

function Shell({ sub, children }: { sub?: string; children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ height: 56, background: "#fff", display: "flex", alignItems: "center", padding: "0 24px", flexShrink: 0 }}>
        <span style={{ fontSize: 20, fontWeight: 600, color: "#0f172a" }}>Inzichten</span>
        {sub && <span style={{ fontSize: 13, color: "#94a3b8", marginLeft: 12 }}>{sub}</span>}
      </div>
      <InzichtenTabs />
      {children}
    </div>
  );
}

export default function StatistiekenPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<DashboardDeal[]>([]);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [activity, setActivity] = useState({ messages: 0, viewings: 0, calls: 0 });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      try {
        const [list, extras] = await Promise.all([loadOwnDeals(supabase, user.id), loadDashboardExtras(supabase)]);
        setDeals(list);
        setDash(buildDashboard(list, extras, todayISO()));
        const ids = list.map((d) => d.id);
        if (ids.length > 0) {
          const count = (table: string) => supabase.from(table).select("id", { count: "exact", head: true }).in("deal_id", ids).then((r) => r.count ?? 0);
          const [messages, viewings, calls] = await Promise.all([count("messages"), count("viewings"), count("calls")]);
          setActivity({ messages, viewings, calls });
        }
        setState("ready");
      } catch {
        setState("error");
      }
    }
    load();
  }, [router]);

  const centered = (children: React.ReactNode) => (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc", padding: 24, textAlign: "center" }}>{children}</div>
  );

  if (state === "loading") return <Shell>{centered(<span style={{ fontSize: 13, color: "#94a3b8" }}>Laden…</span>)}</Shell>;
  if (state === "error") return <Shell>{centered(<span style={{ fontSize: 13, color: "#b91c1c" }}>De cijfers konden niet worden geladen. Probeer het later opnieuw.</span>)}</Shell>;
  if (deals.length === 0 || !dash) {
    return (
      <Shell>
        {centered(
          <div>
            <div style={{ fontSize: 16, fontWeight: 600, color: "#0f172a", marginBottom: 6 }}>Nog geen deals</div>
            <div style={{ fontSize: 13, color: "#64748b", marginBottom: 16 }}>Maak je eerste deal aan om statistieken te zien.</div>
            <button onClick={() => router.push("/dashboard/new-deal")} style={{ background: "#0f172a", color: "#fff", border: "none", borderRadius: 6, padding: "9px 16px", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
              Eerste deal aanmaken
            </button>
          </div>
        )}
      </Shell>
    );
  }

  const m = dash.metrics;
  const stageCounts = STAGES.map((s) => ({ ...s, count: deals.filter((d) => d.stage === s.id).length }));
  const maxCount = Math.max(...stageCounts.map((s) => s.count), 1);

  return (
    <Shell sub={`${deals.length} deals totaal`}>
      <div style={{ flex: 1, overflowY: "auto", background: "#f8fafc", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
        <Section title="Verkoop">
          <KpiCard label="Actieve deals" value={String(m.activeDeals)} sub="Alles behalve gesloten" />
          <KpiCard label="Verkocht dit kwartaal" value={String(m.soldThisQuarter)} sub="Op datum koopakte" />
          <KpiCard label="Gem. dagen tot verkoop" value={m.avgDaysToSale == null ? "—" : `${m.avgDaysToSale} dagen`} sub="Intake tot koopakte, laatste 12 maanden" />
          <KpiCard label="Nieuw deze maand" value={String(m.newThisMonth)} sub="Op datum intake" />
        </Section>

        <Section title="Financieel">
          <KpiCard label="Pipelinewaarde" value={euro(m.pipelineValue)} sub="Overeengekomen of vraagprijs" />
          <KpiCard label="Courtage verwacht deze maand" value={euro(m.courtageExpectedThisMonth)} sub={`${m.dealsTransferringThisMonth} ${m.dealsTransferringThisMonth === 1 ? "overdracht" : "overdrachten"}, excl. btw`} />
          <KpiCard label="Courtage dit jaar" value={euro(m.courtageThisYear)} sub={`${m.closedThisYear} gesloten deals, excl. btw`} />
          <KpiCard label="Urgente deadlines" value={String(m.urgentDeadlines)} sub="Binnen 7 dagen of te laat" />
        </Section>

        <section style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, padding: "18px 20px" }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, color: "#334155", margin: "0 0 14px" }}>Deals per fase</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {stageCounts.map((s) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 12, color: "#64748b", width: 96, flexShrink: 0 }}>{s.label}</span>
                <div style={{ flex: 1, background: "#f1f5f9", borderRadius: 3, height: 16, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(s.count / maxCount) * 100}%`, background: "#334155", minWidth: s.count > 0 ? 3 : 0 }} />
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#0f172a", width: 28, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{s.count}</span>
              </div>
            ))}
          </div>
        </section>

        <Section title="Activiteit">
          <KpiCard label="Berichten" value={String(activity.messages)} sub="Totaal gelogd" />
          <KpiCard label="Bezichtigingen" value={String(activity.viewings)} sub="Totaal gelogd" />
          <KpiCard label="Gesprekken" value={String(activity.calls)} sub="Totaal gelogd" />
        </Section>
      </div>
    </Shell>
  );
}
