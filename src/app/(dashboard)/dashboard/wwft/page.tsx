import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Chip, KpiTile } from "@/components/ui";
import { loadOwnDeals } from "@/lib/deal-query";
import { STAGE_LABEL, STAGE_ORDER } from "@/lib/deals";
import { dealParties, dealStep, PARTY_LABEL, ROLE_LABEL, STEP_CHIP, STEP_LABEL, WWFT_STEPS, type PartyStatus, type WwftRecord } from "@/lib/wwft";
import { todayISO } from "@/lib/dates";
import { dayDate } from "@/lib/format";

const GATED = new Set(["koopakte", "voorwaarden", "financiering", "overdracht"]);

/** Wwft list (W1): one row per deal, one status per party, from the same module as the dossier. */
export default async function WwftPage({ searchParams }: { searchParams: { toon?: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = todayISO();
  const show = searchParams.toon === "compleet" ? "compleet" : searchParams.toon === "alles" ? "alles" : "open";
  const deals = (await loadOwnDeals(supabase, user.id)).filter((d) => d.transaction_type !== "huur" && d.stage !== "lead" && d.stage !== "gesloten");
  const [{ data: records }, { data: contacts }] = await Promise.all([
    supabase.from("wwft_entries").select("*").in("deal_id", deals.map((d) => d.id)),
    supabase.from("contacts").select("id, name").eq("owner_id", user.id),
  ]);
  const name = new Map(((contacts ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));

  const rows = deals.map((d) => {
    const parties = dealParties(d, (records ?? []) as WwftRecord[]);
    return { deal: d, parties, step: dealStep(parties), gated: GATED.has(d.stage) };
  }).sort((a, b) =>
    Number(b.gated && b.step !== "compleet") - Number(a.gated && a.step !== "compleet")
    || WWFT_STEPS.indexOf(a.step) - WWFT_STEPS.indexOf(b.step)
    || STAGE_ORDER.indexOf(b.deal.stage) - STAGE_ORDER.indexOf(a.deal.stage));

  const open = rows.filter((r) => r.step !== "compleet");
  const urgent = open.filter((r) => r.gated);
  const visible = show === "compleet" ? rows.filter((r) => r.step === "compleet") : show === "alles" ? rows : open;

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4 md:px-6">
        <h1 className="text-[20px] font-semibold text-ink">Wwft</h1>
        <span className="text-[13px] text-ink-muted">Vandaag, {dayDate(today)}</span>
      </div>

      <div className="flex flex-col gap-4 p-4 md:px-6 md:py-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <KpiTile label="Dossiers" value={rows.length} comparison="Koopdeals vanaf bezichtiging" source="Opdrachtgever en wederpartij" href="/dashboard/wwft?toon=alles" />
          <KpiTile label="Nog open" value={open.length} comparison="Minstens één partij niet compleet" source="Statusladder per partij" href="/dashboard/wwft" tone={open.length > 0 ? "deadline" : "ink"} />
          <KpiTile label="Open na koopakte" value={urgent.length} comparison="Koopakte of later, Wwft niet compleet" source="Doorgezet met reden in logboek" href="/dashboard/wwft" tone={urgent.length > 0 ? "risk" : "ink"} />
        </div>

        <nav aria-label="Weergave" className="flex flex-wrap gap-2">
          {([["open", `Nog open (${open.length})`], ["compleet", `Compleet (${rows.length - open.length})`], ["alles", `Alles (${rows.length})`]] as const).map(([k, label]) => (
            <Link key={k} href={k === "open" ? "/dashboard/wwft" : `/dashboard/wwft?toon=${k}`} aria-current={show === k ? "page" : undefined}
              className={`rounded-md border px-3 py-1.5 text-[12px] ${show === k ? "border-petrol bg-petrol font-semibold text-on-petrol" : "border-line bg-surface text-ink-muted hover:border-line-strong"}`}>{label}</Link>
          ))}
        </nav>

        <section className="rounded-lg border border-line bg-surface">
          {visible.length === 0 ? (
            <p className="m-0 px-4 py-8 text-center text-[13px] text-ink-muted">{show === "open" ? "Alle dossiers zijn compleet." : "Geen dossiers."}</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {visible.map(({ deal, parties, step, gated }) => (
                <li key={deal.id} className="border-b border-line last:border-b-0">
                  <div className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-4 md:px-5">
                    <div className="min-w-0 md:w-[260px] md:shrink-0">
                      <Link href={`/dashboard/${deal.id}?section=wwft`} className="block truncate text-[14px] font-semibold text-ink hover:text-petrol">{deal.address ?? deal.title}{deal.city ? `, ${deal.city}` : ""}</Link>
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                        <Link href={`/dashboard?fase=${deal.stage}`} className="hover:text-petrol">{STAGE_LABEL[deal.stage]}</Link>
                        {gated && step !== "compleet" && <Chip kind="risk">Open na koopakte</Chip>}
                      </div>
                    </div>
                    <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                      {parties.map((p) => <PartyCell key={p.party} p={p} dealId={deal.id} name={p.contactId ? name.get(p.contactId) ?? null : null} />)}
                    </div>
                    <div className="md:w-[130px] md:text-right"><Chip kind={STEP_CHIP[step]}>{STEP_LABEL[step]}</Chip></div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <p className="m-0 text-[12px] text-ink-muted">De status per partij volgt uit de vastgelegde stappen in het dossier. De laagste status van de twee partijen geldt voor de deal.</p>
      </div>
    </div>
  );
}

function PartyCell({ p, dealId, name }: { p: PartyStatus; dealId: string; name: string | null }) {
  return (
    <Link href={`/dashboard/${dealId}?section=wwft`} className="flex min-w-0 flex-col gap-1 rounded-md border border-line px-3 py-2 hover:border-line-strong">
      <span className="text-[12px] text-ink-muted">{PARTY_LABEL[p.party]} · {ROLE_LABEL[p.role].toLowerCase()}</span>
      <span className="truncate text-[13px] text-ink">{name ?? "Nog niet gekoppeld"}</span>
      <span className="flex flex-wrap items-center gap-2">
        <Chip kind={STEP_CHIP[p.step]}>{STEP_LABEL[p.step]}</Chip>
        {p.step !== "compleet" && p.contactId && <span className="truncate text-[11px] text-ink-muted">nog {p.missing.length} {p.missing.length === 1 ? "stap" : "stappen"}</span>}
      </span>
    </Link>
  );
}
