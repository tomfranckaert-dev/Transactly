import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import TodoList from "@/components/TodoList";
import InsightsPanel from "@/components/InsightsPanel";
import { KpiTile } from "@/components/ui";
import { buildDashboard, loadDashboardExtras } from "@/lib/dashboard-data";
import { loadOwnDeals } from "@/lib/deal-query";
import { todayISO } from "@/lib/dates";
import { dayDate, euro, time } from "@/lib/format";
import AfwikkelingWeek, { type BedenktijdQuestion } from "@/components/AfwikkelingWeek";
import { bedenktijdAction, bedenktijdState, weekRows } from "@/lib/afwikkeling";
import { localParts } from "@/lib/agenda";
import type { Milestone } from "@/types/database";

/** Overzicht (L1): what do I need to know today. Every number and row links to its records. */
export default async function OverzichtPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = todayISO();
  const [deals, extras] = await Promise.all([loadOwnDeals(supabase, user.id), loadDashboardExtras(supabase)]);
  const { alerts, insights, metrics } = buildDashboard(deals, extras, today);

  // A5: afwikkeling this week. Tables that are not live yet give empty lists, not an error.
  const [{ data: msData }, { data: evData }, { data: officeRow }] = await Promise.all([
    supabase.from("milestones").select("*"),
    supabase.from("deal_events").select("deal_id, kind, created_at"),
    supabase.from("agents").select("bedenktijd_auto_send").eq("id", user.id).maybeSingle(),
  ]);
  const milestones = ((msData ?? []) as Milestone[]);
  const events = ((evData ?? []) as { deal_id: string; kind: string; created_at: string }[]);
  const timelineDeals = deals.filter((d) => d.koopakte_date).map((d) => ({ id: d.id, address: d.address ?? d.title, stage: d.stage, koopakte_date: d.koopakte_date ?? null, transfer_date: d.transfer_date, notary_name: null, buyer_is_consumer: (d as { buyer_is_consumer?: boolean | null }).buyer_is_consumer }));
  const week = weekRows(timelineDeals, milestones, today);
  const nowLocal = localParts(new Date().toISOString());
  const autoSend = (officeRow as { bedenktijd_auto_send?: boolean } | null)?.bedenktijd_auto_send === true;
  const questions: BedenktijdQuestion[] = timelineDeals.flatMap((d) => {
    const bt = milestones.find((m) => m.deal_id === d.id && m.type === "bedenktijd");
    if (!bt?.due_date || d.stage === "gesloten" || d.buyer_is_consumer === false || bt.status !== "open") return [];
    const state = bedenktijdState(events.filter((e) => e.deal_id === d.id).map((e) => ({ kind: e.kind, at: e.created_at })));
    const action = bedenktijdAction({ end: bt.due_date, localDate: nowLocal.date, localTime: nowLocal.time, state, autoSend });
    return action === "vraag" || state === "gevraagd" ? [{ dealId: d.id, address: d.address ?? "Onbekend adres" }] : [];
  });

  const { data: messages } = await supabase
    .from("messages").select("id, created_at, content, deal_id, contact_id")
    .eq("owner_id", user.id).order("created_at", { ascending: false }).limit(5);
  const dealLabel = new Map(deals.map((d) => [d.id, [d.address ?? d.title, d.city].filter(Boolean).join(", ")]));
  const recent = (messages ?? []) as { id: string; created_at: string; content: string; deal_id: string | null; contact_id: string | null }[];

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4 md:px-6">
        <h1 className="text-[20px] font-semibold text-ink">Overzicht</h1>
        <span className="text-[13px] text-ink-muted">Vandaag, {dayDate(today)}</span>
      </div>

      <div className="flex flex-col gap-4 p-4 md:px-6 md:py-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile label="Actieve deals" value={metrics.activeDeals} comparison="Alles behalve gesloten" source="Deals, fase niet gesloten" href="/dashboard" />
          <KpiTile label="Pipelinewaarde" value={euro(metrics.pipelineValue)} comparison="Koop, overeengekomen of vraagprijs" source="Som van actieve koopdeals" href="/dashboard?soort=koop" />
          <KpiTile label="Verkocht dit kwartaal" value={metrics.soldThisQuarter} comparison="Op datum koopakte" source="Deals met koopakte dit kwartaal" href="/dashboard/statistieken" />
          <KpiTile label="Urgente deadlines" value={metrics.urgentDeadlines} comparison="Binnen 7 dagen of te laat" source="Voorwaarden, bedenktijd, waarborgsom, notaris" href="/dashboard/agenda" tone={metrics.urgentDeadlines > 0 ? "deadline" : "ink"} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]">
          <TodoList alerts={alerts} />
          <InsightsPanel insights={insights} />
        </div>

        <AfwikkelingWeek rows={week} questions={questions} />

        <section aria-labelledby="recent-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
          <h2 id="recent-titel" className="mb-2 text-[14px] font-semibold text-ink">Laatst verstuurde berichten</h2>
          {recent.length === 0 ? (
            <p className="py-3 text-[13px] text-ink-muted">Nog geen berichten.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {recent.map((m) => (
                <li key={m.id} className="border-b border-line last:border-b-0">
                  <Link href={m.deal_id ? `/dashboard/${m.deal_id}?section=whatsapp` : "/dashboard/whatsapp"} className="flex items-start gap-3 py-2.5 hover:bg-surface-sunken -mx-2 px-2 rounded-md">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-ink">{m.content}</div>
                      <div className="text-[12px] text-ink-muted">{(m.deal_id && dealLabel.get(m.deal_id)) || "Zonder dossier"}</div>
                    </div>
                    <span className="num whitespace-nowrap text-[12px] text-ink-muted">{dayDate(m.created_at)} {time(m.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
