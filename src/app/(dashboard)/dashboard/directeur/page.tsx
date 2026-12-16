import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { KpiTile } from "@/components/ui";
import Breadcrumb from "@/components/Breadcrumb";
import { buildDashboard, loadDashboardExtras } from "@/lib/dashboard-data";
import { loadOwnDeals } from "@/lib/deal-query";
import { loadTeam } from "@/lib/team";
import { agentRows } from "@/lib/team-stats";
import { STAGE_LABEL, STAGE_ORDER } from "@/lib/deals";
import { todayISO } from "@/lib/dates";
import { localParts } from "@/lib/agenda";
import { dayDate, euro } from "@/lib/format";

/** Kantoor (L3): every number splits per makelaar and per fase, and every row opens the deals behind it. */
export default async function KantoorPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = todayISO();
  const [deals, extras, team] = await Promise.all([loadOwnDeals(supabase, user.id), loadDashboardExtras(supabase), loadTeam(supabase)]);
  const { metrics } = buildDashboard(deals, extras, today);
  const todayViewings = (extras.viewings ?? []).filter((v) => localParts(v.scheduled_at).date === today);
  const rows = agentRows(deals, team, todayViewings, today);
  const active = deals.filter((d) => d.stage !== "gesloten");
  const maxStage = Math.max(1, ...STAGE_ORDER.map((s) => active.filter((d) => d.stage === s).length));

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4 md:px-6">
        <h1 className="text-[20px] font-semibold text-ink">Kantoor</h1>
        <span className="text-[13px] text-ink-muted">Vandaag, {dayDate(today)}</span>
      </div>

      <div className="flex flex-col gap-4 p-4 md:px-6 md:py-5">
        <Breadcrumb items={[{ label: "Overzicht", href: "/dashboard/overzicht" }, { label: "Kantoor" }]} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile label="Actieve deals" value={metrics.activeDeals} comparison="Alles behalve gesloten" source="Deals, fase niet gesloten" href="/dashboard" />
          <KpiTile label="Pipelinewaarde" value={euro(metrics.pipelineValue)} comparison="Koop, overeengekomen of vraagprijs" source="Som van actieve koopdeals" href="/dashboard?soort=koop" />
          <KpiTile label="Courtage deze maand" value={euro(metrics.courtageExpectedThisMonth)} comparison="1,5% bij overdracht deze maand" source="Overeengekomen prijs maal 1,5%" href="/dashboard?fase=overdracht" />
          <KpiTile label="Urgente deadlines" value={metrics.urgentDeadlines} comparison="Binnen 7 dagen of te laat" source="Voorwaarden, bedenktijd, waarborgsom, notaris" href="/dashboard/agenda" tone={metrics.urgentDeadlines > 0 ? "deadline" : "ink"} />
        </div>

        <section aria-labelledby="team-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
          <h2 id="team-titel" className="mb-1 text-[14px] font-semibold text-ink">Per makelaar</h2>
          {team.length === 0 && <p className="mb-2 text-[12px] text-ink-muted">Nog geen team vastgelegd: alle deals staan onder Niet toegewezen.</p>}
          <ul className="m-0 list-none p-0">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                <Link href={`/dashboard?makelaar=${r.id}`} className="min-w-[160px] flex-1 text-[13px] font-semibold text-ink hover:text-petrol">{r.name}</Link>
                <Link href={`/dashboard?makelaar=${r.id}`} className="num text-[13px] text-ink hover:text-petrol">{r.active} actief</Link>
                <span className="num w-[110px] text-right text-[13px] text-ink">{euro(r.pipelineValue)}</span>
                <span className="num hidden w-[90px] text-right text-[12px] text-ink-muted md:inline">{r.soldThisQuarter} verkocht</span>
                <Link href={`/dashboard/agenda?makelaar=${r.id}`} className="text-[12px] text-petrol hover:underline">
                  Agenda{r.viewingsToday > 0 ? ` · ${r.viewingsToday} vandaag` : ""}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="fase-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
          <h2 id="fase-titel" className="mb-3 text-[14px] font-semibold text-ink">Actieve deals per fase</h2>
          <div className="flex flex-col gap-1">
            {STAGE_ORDER.filter((s) => s !== "gesloten").map((s) => {
              const n = active.filter((d) => d.stage === s).length;
              return (
                <Link key={s} href={`/dashboard?fase=${s}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-sunken">
                  <span className="w-[96px] shrink-0 text-[12px] text-ink-muted">{STAGE_LABEL[s]}</span>
                  <span className="h-[8px] flex-1 rounded-sm bg-surface-sunken">
                    <span className="block h-[8px] rounded-sm bg-petrol" style={{ width: `${(n / maxStage) * 100}%` }} />
                  </span>
                  <span className="num w-[28px] text-right text-[12px] font-semibold text-ink">{n}</span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
