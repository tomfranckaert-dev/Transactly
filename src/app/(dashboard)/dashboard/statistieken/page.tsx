"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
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
    <div className="bg-surface border border-line rounded-lg py-[16px] px-[18px]">
      <div className="text-[12px] text-ink-muted mb-[6px]">{label}</div>
      <div className="text-[22px] font-semibold text-ink [font-variant-numeric:tabular-nums] mb-[4px]">{value}</div>
      <div className="text-[12px] text-ink-muted">{sub}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[13px] font-semibold text-ink mt-0 mx-0 mb-[10px]">{title}</h2>
      <div className="grid grid-cols-[repeat(auto-fit,_minmax(180px,_1fr))] gap-[12px]">{children}</div>
    </section>
  );
}

function Shell({ sub, children }: { sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="h-[56px] bg-surface flex items-center py-0 px-[24px] shrink-0">
        <span className="text-[20px] font-semibold text-ink">Inzichten</span>
        {sub && <span className="text-[13px] text-ink-muted ml-[12px]">{sub}</span>}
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
    <div className="flex-1 flex items-center justify-center bg-surface-sunken p-[24px] text-center">{children}</div>
  );

  if (state === "loading") return <Shell>{centered(<span className="text-[13px] text-ink-muted">Laden…</span>)}</Shell>;
  if (state === "error") return <Shell>{centered(<span className="text-[13px] text-risk">De cijfers konden niet worden geladen. Probeer het later opnieuw.</span>)}</Shell>;
  if (deals.length === 0 || !dash) {
    return (
      <Shell>
        {centered(
          <div>
            <div className="text-[16px] font-semibold text-ink mb-[6px]">Nog geen deals</div>
            <div className="text-[13px] text-ink-muted mb-[16px]">Maak je eerste deal aan om statistieken te zien.</div>
            <button onClick={() => router.push("/dashboard/new-deal")} className="bg-ink text-on-petrol border-0 rounded-md py-[9px] px-[16px] text-[13px] font-medium cursor-pointer">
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
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px] flex flex-col gap-[20px]">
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

        <section className="bg-surface border border-line rounded-lg py-[18px] px-[20px]">
          <h2 className="text-[13px] font-semibold text-ink mt-0 mx-0 mb-[14px]">Deals per fase</h2>
          <div className="flex flex-col gap-[8px]">
            {stageCounts.map((s) => (
              <Link key={s.id} href={`/dashboard?fase=${s.id}`} className="-mx-2 flex items-center gap-[12px] rounded-md px-2 py-[3px] hover:bg-surface-sunken">
                <span className="text-[12px] text-ink-muted w-[96px] shrink-0">{s.label}</span>
                <div className="flex-1 bg-surface-sunken rounded-sm h-[16px] overflow-hidden">
                  <div className="h-full bg-petrol" style={{ width: `${(s.count / maxCount) * 100}%`, minWidth: s.count > 0 ? 3 : 0 }} />
                </div>
                <span className="text-[12px] font-semibold text-ink w-[28px] text-right [font-variant-numeric:tabular-nums]">{s.count}</span>
              </Link>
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
