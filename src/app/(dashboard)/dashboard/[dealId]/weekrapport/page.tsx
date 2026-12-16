import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/dates";
import { buildWeeklyReport, type ReportViewing } from "@/lib/weekly-report";
import PrintButton from "./PrintButton";

/** Printable weekly report for the seller: viewings of the last 7 days, feedback and an advice line. */
export default async function WeekrapportPage({ params }: { params: { dealId: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: deal } = await supabase
    .from("deals")
    .select("id, address, title, city, created_at, asking_price, seller:contacts!deals_seller_id_fkey(name)")
    .eq("id", params.dealId)
    .eq("owner_id", user.id)
    .single();
  if (!deal) notFound();

  const [{ data: bz }, { data: vw }] = await Promise.all([
    supabase.from("bezichtigingen").select("date, feedback, rating").eq("deal_id", params.dealId),
    supabase.from("viewings").select("scheduled_at, feedback, rating, status").eq("deal_id", params.dealId),
  ]);
  const viewings: ReportViewing[] = [
    ...((bz ?? []) as { date: string; feedback: string | null; rating: number | null }[]).map((v) => ({ date: v.date, feedback: v.feedback, rating: v.rating })),
    ...((vw ?? []) as { scheduled_at: string; feedback: string | null; rating: number | null; status: string }[]).filter((v) => v.status === "afgerond").map((v) => ({ date: v.scheduled_at.slice(0, 10), feedback: v.feedback, rating: v.rating })),
  ];
  const today = todayISO();
  const daysOnMarket = Math.max(0, Math.round((Date.now() - new Date((deal as { created_at: string }).created_at).getTime()) / 86_400_000));
  const r = buildWeeklyReport(viewings, today, daysOnMarket);
  const d = deal as unknown as { address: string | null; title: string | null; city: string | null; asking_price: number | null; seller: { name: string } | null };
  const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long" });

  return (
    <main className="max-w-[720px] my-0 mx-auto p-[32px] text-ink bg-surface min-h-[100vh]">
      <style>{`@media print { .no-print, aside { display: none !important; } main { padding: 0 !important; } }`}</style>
      <div className="no-print flex justify-end mb-[16px]" ><PrintButton /></div>
      <h1 className="text-[24px] mt-0 mx-0 mb-[4px]">Weekrapport</h1>
      <p className="text-ink-muted mt-0 mx-0 mb-[24px]">{d.address ?? d.title}{d.city ? `, ${d.city}` : ""} · {fmt(r.periodStart)} t/m {fmt(r.periodEnd)}{d.seller ? ` · voor ${d.seller.name}` : ""}</p>
      <div className="grid grid-cols-[repeat(3,_1fr)] gap-[12px] mb-[24px]">
        {[["Bezichtigingen", String(r.viewings)], ["Gemiddelde beoordeling", r.averageRating != null ? `${r.averageRating} / 5` : "n.v.t."], ["Dagen op de markt", String(daysOnMarket)]].map(([k, v]) => (
          <div key={k} className="border border-line rounded-lg p-[14px]"><div className="text-[11px] text-ink-muted uppercase">{k}</div><div className="text-[22px] font-bold">{v}</div></div>
        ))}
      </div>
      <h2 className="text-[15px]">Reacties van bezoekers</h2>
      {r.feedback.length === 0 ? <p className="text-ink-muted">Nog geen reacties deze week.</p> : <ul>{r.feedback.map((f, i) => <li key={i} className="mb-[6px]">{f}</li>)}</ul>}
      <h2 className="text-[15px] mt-[24px]">Advies</h2>
      <p className="leading-[1.6]">{r.advice}</p>
      <p className="text-[11px] text-ink-muted mt-[32px]">Automatisch samengesteld uit de bezichtigingen in Transactly. Het advies is een standaardtekst op basis van het aantal bezichtigingen en de gemiddelde beoordeling.</p>
    </main>
  );
}
