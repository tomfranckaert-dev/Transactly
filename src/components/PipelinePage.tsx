"use client";

import { useState, useEffect, useRef } from "react";
import { localParts } from "@/lib/agenda";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Condition, DealWithContacts, DealStage } from "@/types/database";
import TodoList from "@/components/TodoList";
import { buildDashboard, type DashboardExtras } from "@/lib/dashboard-data";
import { filterQuery, withFilter, type DealFilters } from "@/lib/filters";
import { dayDate } from "@/lib/format";
import DealFilterBar from "@/components/DealFilterBar";
import { todayISO } from "@/lib/dates";
import { courtageOf } from "@/lib/metrics";
import { href as alertHref } from "@/lib/alert-links";

const STAGES: { id: DealStage; label: string; short: string; bg: string; text: string; dot: string }[] = [
  { id: "lead",         label: "Lead",         short: "Lead",  bg: "var(--surface-sunken)", text: "var(--ink-muted)", dot: "var(--ink-muted)" },
  { id: "bezichtiging", label: "Bezichtiging", short: "Bezic", bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)" },
  { id: "bod",          label: "Bod",           short: "Bod",   bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)" },
  { id: "koopakte",     label: "Koopakte",      short: "Koop",  bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)" },
  { id: "voorwaarden",  label: "Voorwaarden",   short: "Vw",    bg: "var(--risk-tint)", text: "var(--risk)", dot: "var(--risk)" },
  { id: "financiering", label: "Financiering",  short: "Fin",   bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)" },
  { id: "overdracht",   label: "Overdracht",    short: "Over",  bg: "var(--done-tint)", text: "var(--done)", dot: "var(--done)" },
  { id: "gesloten",     label: "Gesloten",      short: "Ges",   bg: "var(--surface-sunken)", text: "var(--ink)", dot: "var(--ink-muted)" },
];

function stageMeta(id: DealStage) {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

function stageIndex(id: DealStage) {
  return STAGES.findIndex((s) => s.id === id);
}

function formatEuro(v: number) {
  return "€ " + v.toLocaleString("nl-NL");
}

function daysSince(d: string) {
  return Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
}

function daysUntil(d: string) {
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
}

/** Greeting by Amsterdam time, so the server render and the browser agree (no hydration mismatch). */
function getGreeting() {
  const hour = Number(localParts(new Date().toISOString()).time.slice(0, 2));
  if (hour >= 7 && hour < 12) return "Goedemorgen";
  if (hour >= 12 && hour <= 17) return "Goedemiddag";
  if (hour >= 18 && hour <= 23) return "Goedenavond";
  return "Goedenacht";
}

function StageBadge({ stage }: { stage: DealStage }) {
  const m = stageMeta(stage);
  return (
    <span className="inline-flex items-center gap-[5px] py-[3px] px-[8px] rounded-lg text-[11px] font-semibold" style={{ background: m.bg, color: m.text }}>
      <span className="w-[5px] h-[5px] rounded-full shrink-0" style={{ background: m.dot }} />
      {m.label}
    </span>
  );
}

function DealCard({ deal, onClick }: { deal: DealWithContacts; onClick: () => void }) {
  const days = daysSince(deal.created_at);
  const progress = ((stageIndex(deal.stage as DealStage) + 1) / STAGES.length) * 100;
  const [hovered, setHovered] = useState(false);

  // Urgent: voorwaarden expiring ≤7d, stage stuck >21d, or no activity >10d
  const voorwaardenExpiring =
    deal.stage === "voorwaarden" && deal.transfer_date != null && daysUntil(deal.transfer_date) <= 7;
  const stageStuck = days > 21;
  const noActivity = days > 10 && deal.stage !== "gesloten";
  const showUrgentDot = voorwaardenExpiring || stageStuck || noActivity;

  // Price: prefer agreed, fall back to asking, then value
  const price = deal.agreed_price ?? deal.asking_price ?? deal.value ?? null;
  const isAgreed = deal.agreed_price != null;

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="bg-surface rounded-lg py-[14px] px-[16px] cursor-pointer mb-[8px] transition-colors" style={{ border: `1px solid ${hovered ? "var(--line-strong)" : "var(--line)"}`, opacity: deal.stage === "gesloten" ? 0.6 : 1 }}
    >
      {/* Row 1: address + price */}
      <div className="flex items-start justify-between mb-[6px]">
        <div className="flex items-center gap-[7px] min-w-0 flex-1">
          {showUrgentDot && (
            <span className="w-[8px] h-[8px] rounded-full bg-risk shrink-0" />
          )}
          <span className="text-[14px] font-semibold text-ink tracking-[-0.3px] whitespace-nowrap overflow-hidden text-ellipsis">
            {deal.address ?? deal.title}
          </span>
        </div>
        {price != null && (
          <div className="shrink-0 ml-[12px] text-right">
            <div className="text-[14px] font-semibold text-ink tracking-[-0.3px] whitespace-nowrap">
              {formatEuro(price)}
            </div>
            {!isAgreed && (
              <div className="text-[10px] text-ink-muted">Vraagprijs</div>
            )}
          </div>
        )}
      </div>

      {/* Row 2: buyer + seller */}
      <div className="mb-[5px]">
        <div className="text-[13px] text-ink-muted">{deal.buyer?.name ?? deal.contact_name ?? "—"}</div>
        {deal.seller?.name && (
          <div className="text-[11px] text-ink-muted">Verkoper: {deal.seller.name}</div>
        )}
      </div>

      {/* Row 3: property type + surface */}
      {(deal.property_type || deal.surface) && (
        <div className="text-[11px] text-ink-muted mb-[8px]">
          {deal.property_type ?? ""}
          {deal.surface ? ` · ${deal.surface}m²` : ""}
        </div>
      )}

      {/* Row 4: stage badge + transfer date + days */}
      <div className="flex items-center justify-between mb-[8px] flex-wrap gap-[4px]">
        <div className="flex items-center gap-[8px] flex-wrap">
          <StageBadge stage={deal.stage as DealStage} />
          {deal.transfer_date && (
            <span className="text-[11px] font-medium" style={{ color: daysUntil(deal.transfer_date) <= 14 ? "var(--risk)" : "var(--ink-muted)" }}>
              Overdracht: {new Date(deal.transfer_date).toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
            </span>
          )}
        </div>
        <span className="text-[11px] text-ink-muted">{days}d</span>
      </div>

      {/* Row 5: progress bar */}
      <div className="h-[3px] bg-surface-sunken rounded-sm">
        <div className="h-full rounded-sm transition-colors" style={{ width: `${progress}%`, background: showUrgentDot ? "var(--risk)" : "var(--petrol)" }} />
      </div>
    </div>
  );
}


interface TodayViewing { id: string; scheduled_at: string; status: string; deal_id: string; deals?: { address?: string | null } | null }

interface Props {
  deals: DealWithContacts[];
  conditions?: Condition[];
  lastActivity?: Record<string, string>;
  /** Full dashboard context; when given, "Vandaag doen" matches the Overzicht exactly. */
  extras?: DashboardExtras;
  /** URL filters (L3). `deals` is already filtered on everything except the stage. */
  filters?: DealFilters;
  team?: { id: string; name: string }[];
  places?: string[];
}

export default function PipelinePage({ deals, conditions = [], lastActivity = {}, extras, filters = {}, team = [], places = [] }: Props) {
  const router = useRouter();
  const alertsRef = useRef<HTMLDivElement>(null);
  const activeFilter: DealStage | "alle" = filters.fase ?? "alle";
  const setActiveFilter = (id: DealStage | "alle") => router.push(`/dashboard${filterQuery(withFilter(filters, "fase", id === "alle" ? undefined : id))}`);
  const [search, setSearch] = useState("");
  const [bellOpen, setBellOpen] = useState(false);
  const [read, setRead] = useState(false);
  const [agentName, setAgentName] = useState("Makelaar");
  const [today, setToday] = useState("");
  const [viewings, setViewings] = useState<TodayViewing[]>([]);
  useEffect(() => {
    setToday(`Vandaag, ${dayDate(new Date())}`);
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase.from("agents").select("name").eq("id", user.id).single().then(({ data: agent }) => {
        setAgentName(agent?.name || user?.email?.split("@")[0] || "Makelaar");
      });
    });
    const todayStr = new Date().toISOString().split("T")[0];
    const tomorrowStr = new Date(Date.now() + 86400000).toISOString().split("T")[0];
    supabase
      .from("viewings")
      .select("*, deals(*)")
      .gte("scheduled_at", todayStr)
      .lt("scheduled_at", tomorrowStr)
      .order("scheduled_at", { ascending: true })
      .then(({ data }) => setViewings(data ?? []));
  }, []);



  const mockSearchers = [
    { name: "Ahmed Al-Hassan", budget: 500000, type: "appartement", city: "Amsterdam" },
    { name: "Familie Bakker",  budget: 750000, type: "eengezinswoning", city: "Amsterdam" },
    { name: "Ingrid de Wit",   budget: 400000, type: "appartement", city: "Amsterdam" },
  ];

  const matches = mockSearchers.flatMap((searcher) =>
    deals
      .filter((d) =>
        d.stage?.toLowerCase() !== "gesloten" &&
        (d.agreed_price || 0) <= searcher.budget &&
        d.property_type?.toLowerCase() === searcher.type &&
        d.city?.toLowerCase() === searcher.city.toLowerCase()
      )
      .map((deal) => ({ searcher, deal }))
  );

  const { alerts, metrics } = buildDashboard(deals, extras ?? { conditions, lastActivity }, todayISO());
  const hasAlerts = alerts.length > 0 && !read;

  const filtered = deals.filter((deal) => {
    const stageMatch = activeFilter === "alle" || deal.stage === activeFilter;
    if (!stageMatch) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      deal.address?.toLowerCase().includes(q) ||
      deal.city?.toLowerCase().includes(q) ||
      deal.buyer?.name?.toLowerCase().includes(q) ||
      deal.stage?.toLowerCase().includes(q)
    );
  });
  const greeting = getGreeting();

  return (
    <div className="flex-1 flex flex-col overflow-hidden">

      {/* Page header — fixed */}
      <div className="bg-surface border-b border-line py-[16px] px-[16px] md:px-[24px] shrink-0">
        <div className="flex flex-wrap justify-between items-start gap-[12px] mb-[16px] md:mb-[20px]">
          <div className="min-w-0">
            <div className="text-[20px] md:text-[24px] font-bold text-ink tracking-[-0.5px]">
              {greeting}, {agentName}
            </div>
            <div className="text-[13px] text-ink-muted mt-[4px]">
              {today}
            </div>
          </div>
          <div className="flex items-center gap-[8px] w-full md:w-auto">
            <div className="flex-1 md:flex-none bg-surface-sunken border border-line rounded-lg py-[6px] px-[12px] flex items-center gap-[6px]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              <input
                placeholder="Zoek op adres of plaats"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="border-0 bg-transparent text-[13px] text-ink outline-none w-full md:w-[140px] min-w-0"
              />
            </div>
            {/* Bell */}
            <div className="relative">
              <button
                onClick={() => setBellOpen((o) => !o)}
                className="relative bg-transparent border-0 cursor-pointer p-[6px] flex items-center text-ink-muted"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {hasAlerts && (
                  <span className="absolute top-[4px] right-[4px] w-[8px] h-[8px] rounded-full bg-risk border-2 border-line" />
                )}
              </button>
              {bellOpen && (
                <>
                  <div className="fixed inset-0 z-[49]" onClick={() => setBellOpen(false)} />
                  <div className="absolute right-0 top-[calc(100%_+_8px)] w-[min(320px,calc(100vw_-_32px))] bg-surface border border-line rounded-lg z-[50] overflow-hidden">
                    <div className="flex items-center justify-between py-[12px] px-[16px] border-b border-line">
                      <span className="text-[13px] font-semibold text-ink">Meldingen</span>
                      {alerts.length > 0 && (
                        <button
                          onClick={() => { setRead(true); setBellOpen(false); }}
                          className="text-[11px] text-petrol bg-transparent border-0 cursor-pointer p-0"
                        >
                          Alles als gelezen markeren
                        </button>
                      )}
                    </div>
                    {alerts.length === 0 ? (
                      <div className="py-[32px] px-[16px] text-center text-[13px] text-ink-muted">
                        Geen nieuwe meldingen
                      </div>
                    ) : (
                      <div className="max-h-[340px] overflow-y-auto">
                        {alerts.slice(0, 5).map((alert) => (
                          <div
                            key={alert.dealId}
                            onClick={() => { router.push(alertHref(alert)); setBellOpen(false); }}
                            className="flex items-start gap-[10px] py-[12px] px-[16px] border-b border-line cursor-pointer"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="text-[13px] font-medium text-ink mb-[2px]">{alert.title}</div>
                              <div className="text-[11px] text-ink-muted whitespace-nowrap overflow-hidden text-ellipsis">{alert.dealLabel}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
            <Link href="/dashboard/new-deal" style={{ background: "var(--petrol)", color: "var(--on-petrol)", borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: "600", textDecoration: "none", whiteSpace: "nowrap" }}>
              + Nieuwe deal
            </Link>
          </div>
        </div>
        <DealFilterBar base="/dashboard" filters={filters} team={team} places={places} />
      </div>

      {/* Stats row — fixed below topbar */}
      <div className="bg-surface border-b border-line grid grid-cols-2 md:grid-cols-4 shrink-0">
        {[
          {
            label: "Actieve deals",     value: metrics.activeDeals,     sub: "In behandeling",
            onClick: () => router.push("/dashboard"),
          },
          {
            label: "Pipeline waarde",   value: formatEuro(metrics.pipelineValue), sub: "Koop, overeengekomen of vraagprijs",
            onClick: (() => router.push(`/dashboard${filterQuery(withFilter(filters, "soort", "koop"))}`)) as (() => void) | null,
          },
          {
            label: "Gesloten",          value: metrics.closedThisYear,  sub: "Dit jaar (op overdrachtsdatum)",
            onClick: () => router.push("/dashboard/statistieken"),
          },
          {
            label: "Urgente deadlines", value: metrics.urgentDeadlines, sub: "Binnen 7 dagen of te laat",
            onClick: () => alertsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
          },
        ].map((s, i) => (
          <div
            key={s.label}
            onClick={s.onClick ?? undefined}
            className={`min-w-0 py-[12px] px-[16px] md:py-[16px] md:px-[24px] transition-colors border-line ${i % 2 === 0 ? "border-r" : "md:border-r"} ${i < 2 ? "border-b md:border-b-0" : ""} ${i === 3 ? "md:border-r-0" : ""}`} style={{ cursor: s.onClick ? "pointer" : "default" }}
          >
            <div className="text-[11px] font-medium text-ink-muted uppercase tracking-[0.5px] mb-[4px]">{s.label}</div>
            <div className="num text-[18px] md:text-[20px] font-bold text-ink tracking-[-0.5px] mb-[2px] truncate">{s.value}</div>
            <div className="text-[11px] text-ink-muted">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Scrollable content — everything below topbar + stats row */}
      <div className="flex-1 overflow-y-auto min-h-0">

        {/* Vandaag doen: one alert per deal, max 5, same list as the Overview page */}
        <div ref={alertsRef} className="bg-surface-sunken py-0 px-[24px]">
          <TodoList alerts={alerts} />
        </div>

        {/* Agenda vandaag */}
        <div className="bg-surface-sunken py-0 px-[24px]">
          <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[16px]">
            <div className="flex justify-between items-center mb-[12px]">
              <div className="text-[10px] font-semibold text-ink-muted tracking-[0.15em]">
                AGENDA VANDAAG
              </div>
              <div className="text-[11px] text-ink-muted">
                {new Date().toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" })}
              </div>
            </div>
            {viewings.length > 0 ? (
              viewings.map((v, i) => (
                <Link key={v.id} href={`/dashboard/${v.deal_id}?section=bezichtigingen`} className="flex items-center gap-[12px] py-[8px] px-0 no-underline hover:bg-surface-sunken" style={{ borderBottom: i < viewings.length - 1 ? "1px solid var(--line)" : "none" }}>
                  <div className="text-[13px] font-bold text-ink w-[44px] shrink-0">
                    {new Date(v.scheduled_at).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}
                  </div>
                  <div className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: v.status === "bevestigd" ? "var(--done)" : "var(--deadline)" }} />
                  <div className="flex-1">
                    <div className="text-[13px] text-ink">{v.deals?.address || "Onbekend adres"}</div>
                    <div className="text-[11px] text-ink-muted">{v.status}</div>
                  </div>
                  <span className="text-[11px] text-petrol">Openen →</span>
                </Link>
              ))
            ) : (
              <div className="text-[13px] text-ink-muted text-center py-[12px] px-0">
                Geen afspraken vandaag               </div>
            )}
          </div>
        </div>

        {/* Financieel overzicht */}
        {(() => {
          const overdrachtDeals = deals.filter((d) => d.stage?.toLowerCase() === "overdracht");
          const overdrachtCourtage = overdrachtDeals.reduce((sum, d) => sum + courtageOf(d), 0);
          return (
            <div className="bg-surface-sunken py-0 px-[24px]">
              <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[16px]">
                <div className="text-[10px] font-semibold text-ink-muted tracking-[0.15em] mb-[14px]">
                  FINANCIEEL OVERZICHT
                </div>
                <div className="grid grid-cols-[repeat(3,1fr)] gap-[10px] mb-[16px]">
                  {[
                    { label: "OVERDRACHTEN", value: overdrachtDeals.length.toString(), sub: "€ " + overdrachtCourtage.toLocaleString("nl-NL", { maximumFractionDigits: 0 }) + " verwacht", bg: "var(--done-tint)", border: "var(--line)", color: "var(--done)" },
                    { label: "OPENSTAANDE FACTUREN", value: "—", sub: "Demo-koppeling (WeFact): niet verbonden", bg: "var(--deadline-tint)", border: "var(--deadline)", color: "var(--deadline)" },
                    { label: "COURTAGE VERWACHT DEZE MAAND", value: "€ " + metrics.courtageExpectedThisMonth.toLocaleString("nl-NL", { maximumFractionDigits: 0 }), sub: metrics.dealsTransferringThisMonth + " overdracht(en) deze maand · 1,5% van de overeengekomen prijs", bg: "var(--petrol-tint)", border: "var(--line)", color: "var(--petrol)" },
                  ].map((card, i) => (
                    <div key={i} className="rounded-lg p-[14px]" style={{ background: card.bg, border: `1px solid ${card.border}` }}>
                      <div className="text-[9px] font-semibold tracking-[0.08em] mb-[6px] uppercase" style={{ color: card.color }}>{card.label}</div>
                      <div className="text-[22px] font-bold mb-[2px]" style={{ color: card.color }}>{card.value}</div>
                      <div className="text-[11px] text-ink-muted">{card.sub}</div>
                    </div>
                  ))}
                </div>
                {overdrachtDeals.length > 0 && (
                  <div>
                    <div className="text-[10px] text-ink-muted tracking-[0.1em] mb-[8px] uppercase">
                      AANKOMENDE OVERDRACHTEN
                    </div>
                    {overdrachtDeals.map((d, i) => {
                      const days = d.transfer_date ? Math.ceil((new Date(d.transfer_date).getTime() - Date.now()) / 86400000) : null;
                      const courtage = courtageOf(d);
                      return (
                        <div key={d.id} onClick={() => router.push(`/dashboard/${d.id}`)} className="flex justify-between py-[8px] px-[6px] text-[12px] items-center cursor-pointer rounded-md transition-colors" style={{ borderBottom: i < overdrachtDeals.length - 1 ? "1px solid var(--line)" : "none" }} onMouseEnter={(e) => { e.currentTarget.style.background = "var(--done-tint)"; }} onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                          <div>
                            <span className="text-ink font-medium">{d.address}</span>
                            {d.transfer_date && (
                              <span className="text-ink-muted ml-[8px]">
                                {new Date(d.transfer_date).toLocaleDateString("nl-NL")}
                              </span>
                            )}
                          </div>
                          <div className="flex gap-[12px] items-center">
                            <span className="text-done font-semibold">{"€ " + courtage.toLocaleString("nl-NL", { maximumFractionDigits: 0 })}</span>
                            {days !== null && (
                              <span className="text-[11px] font-semibold" style={{ color: days <= 7 ? "var(--risk)" : days <= 14 ? "var(--deadline)" : "var(--ink-muted)" }}>
                                over {days}d
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Filter pills — sticky within scroll container */}
        <div className="sticky top-0 z-[10] py-[12px] px-[16px] bg-surface border-b border-line flex gap-[6px] overflow-x-auto">
          {[{ id: "alle", label: "Alle", count: deals.length }, ...STAGES.map((s) => ({ id: s.id, label: s.label, count: deals.filter((d) => d.stage === s.id).length }))].map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                onClick={() => setActiveFilter(f.id as DealStage | "alle")}
                className="inline-flex items-center gap-[5px] py-[5px] px-[10px] rounded-lg text-[12px] cursor-pointer whitespace-nowrap transition-colors" style={{ fontWeight: active ? "600" : "400", color: active ? "var(--petrol)" : "var(--ink-muted)", background: active ? "var(--petrol-tint)" : "var(--surface-sunken)", border: active ? "1px solid var(--petrol)" : "1px solid var(--line)" }}
              >
                {f.label}
                <span className="text-[11px]" style={{ color: active ? "var(--petrol)" : "var(--ink-muted)" }}>{f.count}</span>
              </button>
            );
          })}
        </div>

        {/* Deal list */}
        <div className="py-[12px] px-[16px]">
          {filtered.length === 0 ? (
            <div className="text-center py-[60px] px-[24px]">
              {search ? (
                <>
                  <p className="text-[14px] text-ink-muted mb-[16px]">
                    Geen deals gevonden voor &lsquo;{search}&rsquo;
                  </p>
                  <button
                    onClick={() => setSearch("")}
                    className="bg-surface-sunken border border-line text-ink-muted rounded-lg py-[8px] px-[14px] text-[13px] font-semibold cursor-pointer"
                  >
                    Zoekopdracht wissen
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[14px] text-ink-muted mb-[16px]">Nog geen deals — maak je eerste deal aan</p>
                  <Link href="/dashboard/new-deal" style={{ background: "var(--petrol)", color: "var(--on-petrol)", borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>
                    + Nieuwe deal aanmaken
                  </Link>
                </>
              )}
            </div>
          ) : (
            filtered.map((deal) => (
              <DealCard
                key={deal.id}
                deal={deal}
                onClick={() => router.push(`/dashboard/${deal.id}`)}
              />
            ))
          )}

          {/* Match alerts */}
          <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[16px] mt-[16px]">
            <div className="flex justify-between items-center mb-[14px]">
              <div className="text-[10px] font-semibold text-ink-muted tracking-[0.15em]">MATCH ALERTS <span className="text-[#a78bfa] tracking-0 normal-case ml-[6px]">demo-koppeling: voorbeeldzoekers, geen echte data</span></div>
              <div className="text-[11px] bg-petrol-tint text-petrol border border-line rounded-lg py-[2px] px-[10px]">
                {matches.length} matches
              </div>
            </div>
            {matches.length > 0 ? (
              <div className="flex flex-col gap-[8px]">
                {matches.map((m, i) => (
                  <div key={i} className="bg-petrol-tint border border-line rounded-lg py-[12px] px-[14px] flex justify-between items-center gap-[12px]">
                    <div>
                      <div className="text-[13px] font-semibold text-ink mb-[2px]">{m.searcher.name}</div>
                      <div className="text-[11px] text-ink-muted">{"zoekt " + m.searcher.type + " tot € " + m.searcher.budget.toLocaleString("nl-NL")}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[12px] font-semibold text-petrol mb-[6px]">{m.deal.address}</div>
                      <button
                        onClick={() => {
                          const msg = encodeURIComponent(
                            `Goedemorgen ${m.searcher.name.split(" ")[0]}! \n\nIk heb een woning die perfect bij jou past:\n\n${m.deal.address}${m.deal.city ? `, ${m.deal.city}` : ""}\n${m.deal.agreed_price ? "€ " + m.deal.agreed_price.toLocaleString("nl-NL") : "Prijs op aanvraag"}\n${m.deal.property_type ?? ""}\n\nHeb je interesse in een bezichtiging?`
                          );
                          window.open(`https://wa.me/?text=${msg}`, "_blank");
                        }}
                        className="text-[11px] font-semibold text-petrol bg-surface border border-line rounded-md py-[4px] px-[10px] cursor-pointer"
                      >
                        WhatsApp sturen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[13px] text-ink-muted text-center py-[16px] px-0">
                Geen matches op dit moment
              </div>
            )}
            <div className="text-[10px] text-ink-muted italic mt-[12px]">
              Zoekopdrachten worden gesynchroniseerd via Realworks koppeling
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
