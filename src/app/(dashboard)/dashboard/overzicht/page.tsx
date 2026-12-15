import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Deal, DealStage } from "@/types/database";

const STAGE_BADGE: Record<DealStage, { bg: string; text: string; dot: string; label: string }> = {
  lead:         { bg: "var(--surface-sunken)", text: "var(--ink-muted)", dot: "var(--ink-muted)",  label: "Lead" },
  bezichtiging: { bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)",  label: "Bezichtiging" },
  bod:          { bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)",  label: "Bod" },
  koopakte:     { bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)",  label: "Koopakte" },
  voorwaarden:  { bg: "var(--risk-tint)", text: "var(--risk)", dot: "var(--risk)",  label: "Voorwaarden" },
  financiering: { bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)",  label: "Financiering" },
  overdracht:   { bg: "var(--done-tint)", text: "var(--done)", dot: "var(--done)",  label: "Overdracht" },
  gesloten:     { bg: "var(--surface-sunken)", text: "var(--ink)", dot: "var(--ink-muted)",  label: "Gesloten" },
};

function formatEuro(v: number) {
  return "€ " + v.toLocaleString("nl-NL");
}

function todayNL() {
  return new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

function timeAgo(d: string) {
  const diff = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (diff < 60) return `${diff}m geleden`;
  if (diff < 1440) return `${Math.floor(diff / 60)}u geleden`;
  return `${Math.floor(diff / 1440)}d geleden`;
}

function StagePill({ stage }: { stage: DealStage }) {
  const b = STAGE_BADGE[stage] ?? STAGE_BADGE.lead;
  return (
    <span className="inline-flex items-center gap-[4px] py-[2px] px-[8px] rounded-lg text-[11px] font-semibold" style={{ background: b.bg, color: b.text }}>
      <span className="w-[5px] h-[5px] rounded-full" style={{ background: b.dot }} />
      {b.label}
    </span>
  );
}

export default async function OverzichtPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // --- Fetch all deals ---
  const { data: deals = [] } = await supabase
    .from("deals")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  const allDeals = (deals ?? []) as Deal[];
  const now = Date.now();
  const startOfYear = new Date(new Date().getFullYear(), 0, 1).toISOString();
  const startOfToday = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

  // --- KPIs ---
  const active = allDeals.filter((d) => d.stage !== "gesloten");
  const pipelineValue = active.reduce((s, d) => s + (d.agreed_price ?? d.value ?? 0), 0);
  const closedThisYear = allDeals.filter((d) => d.stage === "gesloten" && d.created_at >= startOfYear).length;
  const avgDays = active.length
    ? Math.round(active.reduce((s, d) => s + (now - new Date(d.created_at).getTime()) / 86400000, 0) / active.length)
    : 0;

  // --- Deals needing attention today ---
  const attention = allDeals.filter((d) => {
    if (d.stage === "gesloten") return false;
    // voorwaarden deadline within 7 days
    if (d.stage === "voorwaarden" && d.transfer_date) {
      const daysLeft = Math.floor((new Date(d.transfer_date).getTime() - now) / 86400000);
      if (daysLeft >= 0 && daysLeft <= 7) return true;
    }
    // created today
    if (d.created_at >= startOfToday) return true;
    return false;
  }).slice(0, 5);

  // --- Recent messages ---
  const { data: messages = [] } = await supabase
    .from("messages")
    .select("id, created_at, content, deal_id")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(5);

  // Build deal address lookup
  const dealMap = new Map(allDeals.map((d) => [d.id, d.address ?? d.title ?? "Deal"]));

  const recentActivity = ((messages ?? []) as { id: string; created_at: string; content: string; deal_id: string }[]).map((m) => ({
    id: m.id,
    icon: "",
    description: m.content.slice(0, 60) + (m.content.length > 60 ? "…" : ""),
    dealName: dealMap.get(m.deal_id) ?? "—",
    dealId: m.deal_id,
    time: timeAgo(m.created_at),
  }));

  const card: React.CSSProperties = {
    background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "12px",
  };

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      {/* Header */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center justify-between py-0 px-[24px] shrink-0">
        <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Overzicht</span>
        <span className="text-[13px] text-ink-muted capitalize">{todayNL()}</span>
      </div>

      <div className="py-[20px] px-[24px] flex flex-col gap-[16px]">

        {/* KPI row */}
        <div className="grid grid-cols-[repeat(4,_1fr)] gap-[12px]">
          {[
            { label: "Actieve deals",     value: active.length,           sub: "In behandeling" },
            { label: "Pipeline waarde",   value: formatEuro(pipelineValue), sub: "Excl. gesloten" },
            { label: "Gesloten dit jaar", value: closedThisYear,          sub: "Afgerond" },
            { label: "Gem. looptijd",     value: `${avgDays} dagen`,      sub: "Actieve deals" },
          ].map((kpi) => (
            <div key={kpi.label} className="py-[16px] px-[18px]" style={{ ...card }}>
              <div className="text-[10px] font-semibold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">{kpi.label}</div>
              <div className="text-[22px] font-bold text-ink tracking-[-0.5px] mb-[2px]">{kpi.value}</div>
              <div className="text-[11px] text-ink-muted">{kpi.sub}</div>
            </div>
          ))}
        </div>

        {/* Two-column row */}
        <div className="grid grid-cols-[1fr_1fr] gap-[16px]">

          {/* Mijn deals vandaag */}
          <div style={card}>
            <div className="py-[14px] px-[18px] border-b border-line">
              <span className="text-[13px] font-semibold text-ink">Mijn deals vandaag</span>
              <span className="text-[11px] text-ink-muted ml-[8px]">vereisen aandacht</span>
            </div>
            {attention.length === 0 ? (
              <div className="py-[32px] px-[18px] text-center text-[13px] text-ink-muted">
                Geen urgente deals vandaag
              </div>
            ) : (
              <div>
                {attention.map((deal, i) => (
                  <div key={deal.id} className="flex items-center justify-between py-[12px] px-[18px]" style={{ borderBottom: i < attention.length - 1 ? "1px solid var(--line)" : "none" }}>
                    <div className="min-w-0 mr-[12px]">
                      <div className="text-[13px] font-medium text-ink whitespace-nowrap overflow-hidden text-ellipsis">
                        {deal.address ?? deal.title}
                      </div>
                      <div className="mt-[4px]">
                        <StagePill stage={deal.stage as DealStage} />
                      </div>
                    </div>
                    <Link href={`/dashboard/${deal.id}`} style={{ fontSize: "12px", color: "var(--petrol)", fontWeight: "600", textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0 }}>
                      Bekijk deal →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recente activiteit */}
          <div style={card}>
            <div className="py-[14px] px-[18px] border-b border-line">
              <span className="text-[13px] font-semibold text-ink">Recente activiteit</span>
            </div>
            {recentActivity.length === 0 ? (
              <div className="py-[32px] px-[18px] text-center text-[13px] text-ink-muted">
                Nog geen activiteit
              </div>
            ) : (
              <div>
                {recentActivity.map((item, i) => (
                  <div key={item.id} className="flex items-start gap-[10px] py-[12px] px-[18px]" style={{ borderBottom: i < recentActivity.length - 1 ? "1px solid var(--line)" : "none" }}>
                    <span className="text-[16px] shrink-0 mt-[1px]">{item.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] text-ink whitespace-nowrap overflow-hidden text-ellipsis">{item.description}</div>
                      <div className="text-[11px] text-ink-muted mt-[2px]">{item.dealName}</div>
                    </div>
                    <span className="text-[10px] text-ink-muted whitespace-nowrap shrink-0">{item.time}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Snelle acties */}
        <div className="grid grid-cols-[repeat(3,_1fr)] gap-[12px]">
          {[
            { label: "Nieuwe deal", href: "/dashboard/new-deal", icon: "", color: "var(--petrol)", bg: "var(--petrol-tint)", border: "var(--petrol-tint)" },
            { label: "Document genereren", href: "/dashboard", icon: "", color: "var(--petrol)", bg: "var(--petrol-tint)", border: "var(--petrol-tint)" },
            { label: "WhatsApp opstellen", href: "/dashboard", icon: "", color: "var(--done)", bg: "var(--done-tint)", border: "var(--done-tint)" },
          ].map((a) => (
            <Link key={a.label} href={a.href} style={{
              display: "flex", alignItems: "center", gap: "10px",
              padding: "14px 18px", borderRadius: "12px",
              background: a.bg, border: `1px solid ${a.border}`,
              color: a.color, fontSize: "13px", fontWeight: "600",
              textDecoration: "none",
            }}>
              <span className="text-[18px]">{a.icon}</span>
              {a.label}
            </Link>
          ))}
        </div>

      </div>
    </div>
  );
}
