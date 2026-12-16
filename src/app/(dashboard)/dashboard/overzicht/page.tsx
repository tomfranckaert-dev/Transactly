import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Deal } from "@/types/database";
import TodoList from "@/components/TodoList";
import { buildDashboard, loadDashboardExtras } from "@/lib/dashboard-data";
import { todayISO } from "@/lib/dates";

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
  const extras = await loadDashboardExtras(supabase);
  const { alerts, metrics } = buildDashboard(allDeals, extras, todayISO());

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

      <div className="py-[16px] px-[16px] md:py-[20px] md:px-[24px] flex flex-col gap-[16px]">

        {/* KPI row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-[12px]">
          {[
            { label: "Actieve deals",     value: metrics.activeDeals,     sub: "In behandeling", href: "/dashboard" },
            { label: "Pipeline waarde",   value: formatEuro(metrics.pipelineValue), sub: "Overeengekomen of vraagprijs, excl. gesloten", href: "/dashboard" },
            { label: "Gesloten dit jaar", value: metrics.closedThisYear,  sub: "Dit jaar (op overdrachtsdatum)", href: "/dashboard/statistieken" },
            { label: "Gem. dagen tot verkoop", value: metrics.avgDaysToSale == null ? "—" : `${metrics.avgDaysToSale} dagen`, sub: "Intake tot koopakte, laatste 12 maanden", href: "/dashboard/statistieken" },
          ].map((kpi) => (
            <Link key={kpi.label} href={kpi.href} className="block py-[16px] px-[18px] no-underline hover:border-line-strong" style={{ ...card }}>
              <div className="text-[10px] font-semibold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">{kpi.label}</div>
              <div className="text-[22px] font-bold text-ink tracking-[-0.5px] mb-[2px]">{kpi.value}</div>
              <div className="text-[11px] text-ink-muted">{kpi.sub}</div>
            </Link>
          ))}
        </div>

        {/* Two-column row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">

          {/* Vandaag doen: the same list as on the Pipeline page */}
          <TodoList alerts={alerts} />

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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[12px]">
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
