import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Breadcrumb from "@/components/Breadcrumb";
import { Chip } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { localParts } from "@/lib/agenda";
import { BID_STATUS_LABEL, type BidRow } from "@/lib/bids";
import { buildWeeklyReport, type ReportFunda, type ReportViewing } from "@/lib/weekly-report";
import { dayDate, euro } from "@/lib/format";
import PrintButton from "./PrintButton";

const PRINT_CSS = `@media print { aside, nav[aria-label="Snelmenu"], .no-print { display: none !important; } .weekrapport { overflow: visible !important; background: white !important; } html, body, body > div, body > div > div { height: auto !important; overflow: visible !important; padding: 0 !important; } section { break-inside: avoid; } }`;

/** Seller report per property (L4). Printable: the app chrome is hidden in print. Every figure comes from weekly-report.ts. */
export default async function WeekrapportPage({ params }: { params: { dealId: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: deal } = await supabase.from("deals").select("*").eq("id", params.dealId).eq("owner_id", user.id).maybeSingle();
  if (!deal) notFound();

  const rows = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => { const { data, error } = await q; return error ? [] : ((data ?? []) as T[]); };
  const [vw, bids, funda, seller] = await Promise.all([
    rows<{ scheduled_at: string; feedback: string | null; rating: number | null; status: string }>(supabase.from("viewings").select("scheduled_at, feedback, rating, status").eq("deal_id", params.dealId)),
    rows<BidRow>(supabase.from("bids").select("*").eq("deal_id", params.dealId)),
    rows<ReportFunda>(supabase.from("funda_stats").select("export_date, shown, viewed, saved").eq("deal_id", params.dealId).order("export_date")),
    deal.seller_id ? rows<{ id: string; name: string }>(supabase.from("contacts").select("id, name").eq("id", deal.seller_id)) : Promise.resolve([]),
  ]);

  const today = todayISO();
  const viewings: ReportViewing[] = vw.map((v) => ({ date: localParts(v.scheduled_at).date, status: v.status, feedback: v.feedback, rating: v.rating }));
  // No live date column yet: the first Funda export day is the day it went online, else the intake date.
  const liveDate = funda[0]?.export_date ?? String(deal.created_at).slice(0, 10);
  const r = buildWeeklyReport({ today, askingPrice: deal.asking_price ?? null, liveDate, viewings, bids, funda });
  const name = deal.address ?? deal.title ?? "Woning";
  const maxViewings = Math.max(1, ...r.weeks.map((w) => w.viewings));
  const sellerName = seller[0]?.name;

  return (
    <div className="weekrapport flex-1 overflow-y-auto bg-surface-sunken">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <div className="mx-auto flex max-w-[860px] flex-col gap-4 p-4 md:px-6 md:py-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <Breadcrumb items={[{ label: "Pipeline", href: "/dashboard" }, { label: name, href: `/dashboard/${params.dealId}` }, { label: "Weekrapport" }]} />
          <PrintButton />
        </div>

        <header>
          <h1 className="m-0 text-[22px] font-semibold text-ink">Weekrapport {name}{deal.city ? `, ${deal.city}` : ""}</h1>
          <p className="m-0 mt-1 text-[13px] text-ink-muted">
            {dayDate(today)}
            {sellerName && <> · voor <Link href={`/dashboard/relaties?q=${encodeURIComponent(sellerName)}`} className="text-petrol hover:underline">{sellerName}</Link></>}
            {deal.asking_price ? <> · vraagprijs <span className="num">{euro(deal.asking_price)}</span></> : null}
            {r.daysLive != null && <> · <span className="num">{r.daysLive}</span> dagen online</>}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Bezichtigingen" value={String(r.pastViewings)} href={`/dashboard/${params.dealId}?section=bezichtigingen`} />
          <Stat label="Gemiddelde score" value={r.avgRating != null ? `${String(r.avgRating).replace(".", ",")} / 5` : "Nog geen"} href={`/dashboard/${params.dealId}?section=bezichtigingen`} />
          <Stat label="Biedingen" value={String(r.bids.count)} href={`/dashboard/${params.dealId}?section=biedingen`} />
          <Stat label="Hoogste bod" value={r.bids.highest != null ? euro(r.bids.highest) : "Nog geen"} href={`/dashboard/${params.dealId}?section=biedingen`} />
        </div>

        <Section title="Advies">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {r.advice.map((a) => <li key={a.key} className="text-[13px] leading-[1.55] text-ink">{a.text}</li>)}
          </ul>
        </Section>

        <Section title="Bezichtigingen per week">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-ink-muted">
                <th className="py-1.5 font-medium">Week van</th><th className="py-1.5 font-medium">Bezichtigingen</th><th className="py-1.5 text-right font-medium">Score</th><th className="hidden py-1.5 text-right font-medium md:table-cell">Funda bekeken</th>
              </tr>
            </thead>
            <tbody>
              {r.weeks.map((w) => (
                <tr key={w.start} className="border-t border-line">
                  <td className="whitespace-nowrap py-2 pr-3 text-ink">{dayDate(w.start)}</td>
                  <td className="w-full py-2 pr-3">
                    <span className="flex items-center gap-2">
                      <span className="h-[8px] rounded-sm bg-petrol" style={{ width: `${(w.viewings / maxViewings) * 70}%`, minWidth: w.viewings ? 3 : 0 }} />
                      <span className="num text-ink">{w.viewings}</span>
                    </span>
                  </td>
                  <td className="num py-2 text-right text-ink">{w.avgRating != null ? String(w.avgRating).replace(".", ",") : "–"}</td>
                  <td className="num hidden py-2 text-right text-ink-muted md:table-cell">{w.viewed.toLocaleString("nl-NL")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Section title="Wat bezoekers goed vinden">
            <ThemeList items={r.plus} empty="Nog geen pluspunten genoemd." />
          </Section>
          <Section title="Wat bezoekers minder vinden">
            <ThemeList items={r.min} empty="Nog geen minpunten genoemd." />
          </Section>
        </div>
        <p className="m-0 text-[12px] text-ink-muted">Uit {r.withFeedback} van {r.pastViewings} bezichtigingen met feedback.</p>

        <Section title="Van Funda tot bod">
          <ol className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-5">
            {[["Getoond in zoekresultaten", r.funnel.shown], ["Woning bekeken", r.funnel.viewed], ["Bewaard", r.funnel.saved], ["Bezichtigd", r.funnel.viewings], ["Bod uitgebracht", r.funnel.bids]].map(([label, n], i, all) => (
              <li key={label as string} className="rounded-md border border-line px-3 py-2">
                <div className="num text-[16px] font-semibold text-ink">{(n as number).toLocaleString("nl-NL")}</div>
                <div className="text-[12px] text-ink-muted">{label}</div>
                {i > 0 && (all[i - 1]![1] as number) > 0 && <div className="num text-[11px] text-ink-muted">{(((n as number) / (all[i - 1]![1] as number)) * 100).toFixed(1).replace(".", ",")}% van vorige</div>}
              </li>
            ))}
          </ol>
          {funda.length === 0 && <p className="m-0 mt-2 text-[12px] text-ink-muted">Nog geen Funda-cijfers ingelezen.</p>}
        </Section>

        <Section title="Biedingen">
          {r.bids.sorted.length === 0 ? <p className="m-0 text-[13px] text-ink-muted">Nog geen biedingen.</p> : (
            <ul className="m-0 list-none p-0">
              {r.bids.sorted.map((b) => (
                <li key={b.id} className="flex items-center gap-3 border-b border-line py-2 last:border-b-0">
                  <span className="num w-[100px] text-[13px] font-semibold text-ink">{euro(b.amount)}</span>
                  <span className="text-[12px] text-ink-muted">{dayDate(localParts(b.created_at).date)}</span>
                  <span className="ml-auto"><Chip kind={b.status === "geaccepteerd" ? "done" : b.status === "uitgebracht" ? "deadline" : "neutral"}>{BID_STATUS_LABEL[b.status]}</Chip></span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <p className="m-0 text-[11px] text-ink-muted">Samengesteld uit bezichtigingen, feedback, biedingen en Funda-cijfers tot en met {dayDate(today)}. Het advies volgt vaste regels; er is geen AI gebruikt.</p>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
      <h2 className="m-0 mb-3 text-[14px] font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <Link href={href} className="rounded-lg border border-line bg-surface px-4 py-3 hover:border-line-strong">
      <div className="num text-[18px] font-semibold text-ink">{value}</div>
      <div className="text-[12px] text-ink-muted">{label}</div>
    </Link>
  );
}

function ThemeList({ items, empty }: { items: { theme: string; count: number }[]; empty: string }) {
  if (items.length === 0) return <p className="m-0 text-[13px] text-ink-muted">{empty}</p>;
  return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((t) => (
        <li key={t.theme} className="flex items-baseline justify-between gap-2 text-[13px]">
          <span className="text-ink">{t.theme}</span>
          <span className="num text-ink-muted">{t.count}×</span>
        </li>
      ))}
    </ol>
  );
}
