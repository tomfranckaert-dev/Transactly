"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

interface Contact {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  partner_name: string | null;
}

interface Deal {
  id: string;
  address: string | null;
  title: string | null;
  city: string | null;
  stage: string;
  created_at: string;
  updated_at: string | null;
  buyer_id: string | null;
  seller_id: string | null;
  agreed_price: number | null;
  asking_price: number | null;
  buyer: Contact | null;
  seller: Contact | null;
}

// ── helpers ────────────────────────────────────────────────────────────────

function daysSince(d: string) {
  return Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
}

function isTodayAnniversary(d: string) {
  const date = new Date(d);
  const today = new Date();
  return (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() !== today.getFullYear()
  );
}

function daysUntilAnniversary(d: string): number {
  const date = new Date(d);
  const today = new Date();
  const ann = new Date(today.getFullYear(), date.getMonth(), date.getDate());
  return Math.ceil((ann.getTime() - today.getTime()) / 86400000);
}

function yearsAgo(d: string) {
  return new Date().getFullYear() - new Date(d).getFullYear();
}

function fmt(v: number) {
  return "€ " + Math.round(v).toLocaleString("nl-NL");
}

function formatDateShort(d: string) {
  return new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function firstName(name: string | null | undefined) {
  return name?.split(" ")[0] ?? "daar";
}

const ACTIVE_STAGES = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht"];

// ── sub-components ─────────────────────────────────────────────────────────

function SectionCard({ header, children }: { header: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface border border-line rounded-lg p-[16px] mb-[16px]">
      <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[14px]">
        {header}
      </div>
      {children}
    </div>
  );
}

function ActionRow({
  icon, title, sub, buttonLabel, sent, onAction,
}: {
  icon: string; title: string; sub?: string;
  buttonLabel: string; sent: boolean; onAction: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-[12px] py-[10px] px-0 border-b border-line">
      <div className="flex items-start gap-[10px]">
        <span className="text-[18px] leading-[1]">{icon}</span>
        <div>
          <div className="text-[13px] font-semibold text-ink mb-[1px]">{title}</div>
          {sub && <div className="text-[11px] text-ink-muted">{sub}</div>}
        </div>
      </div>
      <button
        onClick={() => !sent && onAction()}
        className="py-[5px] px-[12px] rounded-md text-[11px] font-semibold shrink-0" style={{ background: sent ? "var(--done-tint)" : "var(--surface)", border: `1px solid ${sent ? "var(--line)" : "var(--line)"}`, color: sent ? "var(--done)" : "var(--ink-muted)", cursor: sent ? "default" : "pointer" }}
      >
        {sent ? "✓ Verzonden" : buttonLabel}
      </button>
    </div>
  );
}

function Avatar({ name, role }: { name: string; role: "Koper" | "Verkoper" }) {
  const bg = role === "Koper"
    ? "var(--petrol)"
    : "var(--petrol)";
  return (
    <div className="w-[36px] h-[36px] rounded-full shrink-0 flex items-center justify-center text-on-petrol text-[13px] font-bold" style={{ background: bg }}>
      {initials(name)}
    </div>
  );
}

function RolePill({ role }: { role: "Koper" | "Verkoper" }) {
  const isKoper = role === "Koper";
  return (
    <span className="text-[9px] font-bold rounded-lg py-[2px] px-[7px]" style={{ background: isKoper ? "var(--petrol-tint)" : "var(--petrol-tint)", color: isKoper ? "var(--petrol-strong)" : "var(--petrol-strong)" }}>
      {role}
    </span>
  );
}

// ── main page ──────────────────────────────────────────────────────────────

export default function RelatiesPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [agentName, setAgentName] = useState("uw makelaar");
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState<"actief" | "gesloten">("actief");
  const [search, setSearch] = useState("");
  useEffect(() => { const q = new URLSearchParams(window.location.search).get("q"); if (q) setSearch(q); }, []);
  const [jubileaOpen, setJubileaOpen] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      if (user.user_metadata?.full_name) setAgentName(user.user_metadata.full_name);

      const { data } = await supabase
        .from("deals")
        .select(`*, buyer:contacts!deals_buyer_id_fkey(*), seller:contacts!deals_seller_id_fkey(*)`)
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false });

      setDeals((data ?? []) as unknown as Deal[]);
      setLoading(false);
    }
    load();
  }, []);

  // ── calculations ─────────────────────────────────────────────────────────

  const closed = deals.filter((d) => d.stage?.toLowerCase() === "gesloten");
  const active = deals.filter((d) => ACTIVE_STAGES.includes(d.stage?.toLowerCase() ?? ""));

  // Section 1 — Vandaag
  const todayJubilea = closed.filter((d) => isTodayAnniversary(d.created_at));
  const recentClosed = closed.filter((d) => daysSince(d.created_at) <= 14);
  const noContact = active.filter((d) => daysSince(d.updated_at ?? d.created_at) > 180);
  const todayItems = todayJubilea.length + recentClosed.length + noContact.length;

  // Section 2 — Deze week
  const weekJubilea = closed.filter((d) => {
    const diff = daysUntilAnniversary(d.created_at);
    return diff > 0 && diff <= 7;
  });

  // Section 3 — Match alerts
  const previousBuyers = closed.map((d) => ({
    dealId: d.id,
    name: d.buyer?.name ?? null,
    phone: d.buyer?.phone ?? null,
    city: d.city,
    previousAddress: d.address ?? d.title,
    previousPrice: d.agreed_price,
  })).filter((b) => b.name);

  const activeListings = deals.filter((d) =>
    ["lead", "bezichtiging", "bod"].includes(d.stage?.toLowerCase() ?? "")
  );

  const matchAlerts: { buyerName: string; buyerPhone: string | null; previousAddress: string | null; previousDealId: string; listingAddress: string; listingPrice: number; listingId: string; city: string }[] = [];
  for (const buyer of previousBuyers) {
    for (const listing of activeListings) {
      const priceOk = (buyer.previousPrice ?? 0) * 1.2 >= (listing.asking_price ?? 0) && (listing.asking_price ?? 0) > 0;
      const cityOk = buyer.city && listing.city && buyer.city.toLowerCase() === listing.city.toLowerCase();
      if (priceOk && cityOk) {
        matchAlerts.push({
          buyerName: buyer.name!,
          buyerPhone: buyer.phone,
          previousAddress: buyer.previousAddress,
          previousDealId: buyer.dealId,
          listingAddress: listing.address ?? listing.title ?? "Onbekend adres",
          listingPrice: listing.asking_price!,
          listingId: listing.id,
          city: buyer.city!,
        });
      }
    }
  }

  // Section 4 — Alle relaties
  interface RelCard { key: string; dealId: string; name: string; role: "Koper" | "Verkoper"; address: string; phone: string | null; partnerName: string | null; createdAt: string; isClosed: boolean }
  const allRelations: RelCard[] = [];
  for (const deal of deals) {
    const addr = deal.address ?? deal.title ?? "Onbekend adres";
    const isClosed = deal.stage?.toLowerCase() === "gesloten";
    if (deal.buyer?.name) {
      allRelations.push({ key: `${deal.id}-buyer`, dealId: deal.id, name: deal.buyer.name, role: "Koper", address: addr, phone: deal.buyer.phone, partnerName: deal.buyer.partner_name, createdAt: deal.created_at, isClosed });
    }
    if (deal.seller?.name) {
      allRelations.push({ key: `${deal.id}-seller`, dealId: deal.id, name: deal.seller.name, role: "Verkoper", address: addr, phone: deal.seller.phone, partnerName: deal.seller.partner_name, createdAt: deal.created_at, isClosed });
    }
  }

  const q = search.toLowerCase();
  const filteredRelations = allRelations.filter((r) =>
    !q || r.name.toLowerCase().includes(q) || r.address.toLowerCase().includes(q)
  );
  const activeRelations = filteredRelations.filter((r) => !r.isClosed);
  const closedRelations = filteredRelations.filter((r) => r.isClosed);

  // ── message helpers ───────────────────────────────────────────────────────

  async function sendConcept(dealId: string, contactId: string | null, content: string, triggerEvent: string, key: string) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !contactId) return;
    await supabase.from("messages").insert({
      owner_id: user.id, deal_id: dealId, contact_id: contactId,
      channel: "whatsapp", content, trigger_event: triggerEvent,
      status: "concept", scheduled_at: null,
    });
    setSent((prev) => new Set(prev).add(key));
    setToast("Concept bericht aangemaakt");
    setTimeout(() => setToast(""), 2500);
  }

  // ── render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Laden…</span>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          {toast}
        </div>
      )}

      {/* Topbar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Relaties</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">Jouw netwerk en nazorg</span>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px]">

        {/* ── Jubilea & Verjaardagen ── */}
        <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[16px]">
          <div className="flex justify-between items-center" style={{ marginBottom: jubileaOpen ? 12 : 0 }}>
            <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">
              Verjaardagen &amp; Jubilea
            </div>
            <button
              onClick={() => setJubileaOpen((o) => !o)}
              className="bg-transparent border-0 cursor-pointer text-ink-muted text-[18px] leading-[1] py-0 px-[4px]"
            >
              {jubileaOpen ? "−" : "+"}
            </button>
          </div>
          {jubileaOpen && (
            todayJubilea.length === 0 && weekJubilea.length === 0 ? (
              <div className="text-[12px] text-ink-muted text-center py-[8px] px-0">
                Geen jubilea deze week
              </div>
            ) : (
              <>
                {todayJubilea.map((deal, i) => {
                  const years = yearsAgo(deal.created_at);
                  const addr = deal.address ?? deal.title ?? "Onbekend adres";
                  const key = `jub-today-${deal.id}`;
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-[12px] py-[8px] px-0" style={{ borderBottom: (i < todayJubilea.length - 1 || weekJubilea.length > 0) ? "1px solid var(--line)" : "none" }}
                    >
                      <span className="text-[20px] shrink-0"></span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-semibold text-ink">
                          {years} jaar geleden verkocht — <Link href={`/dashboard/${deal.id}`} className="text-petrol no-underline hover:underline">{addr}</Link>
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Koper: {deal.buyer?.name ?? "Onbekend"} · Vandaag jubileum!
                        </div>
                      </div>
                      <button
                        onClick={() => router.push(`/dashboard/${deal.id}?section=whatsapp`)}
                        className="text-[11px] py-[4px] px-[10px] rounded-md bg-petrol-tint border border-line text-petrol cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Stuur bericht
                      </button>
                    </div>
                  );
                })}
                {weekJubilea.map((deal, i) => {
                  const years = yearsAgo(deal.created_at);
                  const daysLeft = daysUntilAnniversary(deal.created_at);
                  const addr = deal.address ?? deal.title ?? "Onbekend adres";
                  const key = `jub-week-${deal.id}`;
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-[12px] py-[8px] px-0" style={{ borderBottom: i < weekJubilea.length - 1 ? "1px solid var(--line)" : "none" }}
                    >
                      <span className="text-[20px] shrink-0"></span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-semibold text-ink">
                          {years} jaar geleden verkocht — <Link href={`/dashboard/${deal.id}`} className="text-petrol no-underline hover:underline">{addr}</Link>
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Koper: {deal.buyer?.name ?? "Onbekend"} · Over {daysLeft} dag{daysLeft === 1 ? "" : "en"}
                        </div>
                      </div>
                      <button
                        onClick={() => router.push(`/dashboard/${deal.id}?section=whatsapp`)}
                        className="text-[11px] py-[4px] px-[10px] rounded-md bg-petrol-tint border border-line text-petrol cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Stuur bericht
                      </button>
                    </div>
                  );
                })}
              </>
            )
          )}
        </div>

        {/* ── Section 1: VANDAAG ── */}
        <SectionCard header="Vandaag">
          {todayItems === 0 ? (
            <div className="text-center py-[16px] px-0 text-[13px] font-semibold text-done">
              ✓ Geen actie vereist vandaag
            </div>
          ) : (
            <>
              {todayJubilea.map((deal) => {
                const years = yearsAgo(deal.created_at);
                const key = `jub-${deal.id}`;
                const addr = deal.address ?? deal.title ?? "Onbekend adres";
                const name = deal.buyer?.name ?? "Koper";
                return (
                  <ActionRow
                    key={key}
                    icon=""
                    title={`${years} jaar geleden verkocht — ${addr}`}
                    sub={`Koper: ${name}`}
                    buttonLabel="Stuur jubileum bericht"
                    sent={sent.has(key)}
                    onAction={() => sendConcept(
                      deal.id, deal.buyer_id,
                      `Beste ${firstName(deal.buyer?.name)}, alweer ${years} jaar geleden dat jullie de sleutels kregen van ${addr}! Hoe bevalt het nog steeds? — ${agentName}`,
                      "Jubileum bericht", key,
                    )}
                  />
                );
              })}

              {recentClosed.map((deal) => {
                const key = `review-${deal.id}`;
                const addr = deal.address ?? deal.title ?? "Onbekend adres";
                const days = daysSince(deal.created_at);
                return (
                  <ActionRow
                    key={key}
                    icon=""
                    title={`Review nog niet gevraagd — ${addr}`}
                    sub={`${days} dagen geleden gesloten`}
                    buttonLabel="Vraag review"
                    sent={sent.has(key)}
                    onAction={() => sendConcept(
                      deal.id, deal.buyer_id,
                      `Hi ${firstName(deal.buyer?.name)}, hopelijk geniet je al van je nieuwe woning! Zou je een moment hebben voor een review? Dat helpt ons enorm. — ${agentName}`,
                      "Review verzoek", key,
                    )}
                  />
                );
              })}

              {noContact.map((deal) => {
                const key = `checkin-${deal.id}`;
                const addr = deal.address ?? deal.title ?? "Onbekend adres";
                const months = Math.floor(daysSince(deal.updated_at ?? deal.created_at) / 30);
                return (
                  <ActionRow
                    key={key}
                    icon=""
                    title={`Geen contact in ${months} maanden — ${addr}`}
                    buttonLabel="Stuur check-in bericht"
                    sent={sent.has(key)}
                    onAction={() => sendConcept(
                      deal.id, deal.buyer_id,
                      `Hoi ${firstName(deal.buyer?.name)}, we wilden even checken hoe het gaat met de voortgang! — ${agentName}`,
                      "Check-in bericht", key,
                    )}
                  />
                );
              })}
            </>
          )}
        </SectionCard>

        {/* ── Section 2: DEZE WEEK ── */}
        <SectionCard header="Deze week">
          {weekJubilea.length === 0 ? (
            <div className="text-[13px] text-ink-muted text-center py-[12px] px-0">
              Geen jubilea de komende 7 dagen
            </div>
          ) : (
            weekJubilea.map((deal) => {
              const key = `week-jub-${deal.id}`;
              const addr = deal.address ?? deal.title ?? "Onbekend adres";
              const days = daysUntilAnniversary(deal.created_at);
              const years = yearsAgo(deal.created_at);
              return (
                <ActionRow
                  key={key}
                  icon=""
                  title={`Jubileum over ${days} dagen — ${addr}`}
                  sub={`${years} jaar — Koper: ${deal.buyer?.name ?? "onbekend"}`}
                  buttonLabel="Plan bericht in"
                  sent={sent.has(key)}
                  onAction={() => sendConcept(
                    deal.id, deal.buyer_id,
                    `Beste ${firstName(deal.buyer?.name)}, over ${days} dagen is het alweer ${years} jaar geleden dat jullie de sleutels kregen van ${addr}! Hoe bevalt het nog steeds? — ${agentName}`,
                    "Jubileum bericht", key,
                  )}
                />
              );
            })
          )}
        </SectionCard>

        {/* ── Section 3: MATCH ALERTS ── */}
        <SectionCard header="Match alerts">
          <div className="text-[11px] text-ink-muted mt-[-8px] mb-[12px]">
            Kopers uit eerdere transacties die matchen met jouw aanbod
          </div>
          {matchAlerts.length === 0 ? (
            <div className="text-[13px] text-ink-muted text-center py-[12px] px-0">
              Geen matches gevonden op basis van prijsklasse en stad
            </div>
          ) : (
            matchAlerts.map((m, i) => (
              <div
                key={`${m.buyerName}-${m.listingId}`}
                className="bg-petrol-tint border border-line rounded-lg p-[12px]" style={{ marginBottom: i < matchAlerts.length - 1 ? 8 : 0 }}
              >
                <div className="flex items-start justify-between gap-[10px]">
                  <div>
                    <div className="text-[13px] font-semibold text-ink mb-[2px]">
                      <Link href={`/dashboard/${m.previousDealId}`} className="text-ink no-underline hover:underline">{m.buyerName}</Link> kocht eerder in {m.city}
                      {m.previousAddress && <> (<Link href={`/dashboard/${m.previousDealId}`} className="text-petrol no-underline hover:underline font-normal">{m.previousAddress}</Link>)</>}
                    </div>
                    <div className="text-[11px] text-ink-muted mb-[1px]">
                      Mogelijk interesse in: <Link href={`/dashboard/${m.listingId}`} className="text-petrol no-underline hover:underline">{m.listingAddress}</Link>
                    </div>
                    <div className="text-[11px] text-petrol-strong font-semibold">
                      {fmt(m.listingPrice)}
                    </div>
                  </div>
                  {m.buyerPhone && (
                    <a
                      href={`https://wa.me/${m.buyerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hoi ${m.buyerName.split(" ")[0]}, ik heb een woning die goed bij je past. Heb je even?`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-[5px] px-[10px] bg-done-tint border border-line rounded-md text-done text-[11px] font-semibold no-underline inline-flex items-center gap-[4px] shrink-0"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M11.5 2C6.262 2 2 6.262 2 11.5c0 1.89.528 3.655 1.443 5.163L2 22l5.453-1.424A9.455 9.455 0 0011.5 21C16.738 21 21 16.738 21 11.5S16.738 2 11.5 2z"/></svg>
                      WhatsApp sturen
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </SectionCard>

        {/* ── Section 4: ALLE RELATIES ── */}
        <div className="bg-surface border border-line rounded-lg p-[16px]">
          {/* Header + search */}
          <div className="flex items-center justify-between mb-[14px]">
            <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">
              Alle relaties
            </div>
            <div className="bg-surface-sunken border border-line rounded-lg py-[5px] px-[10px] flex items-center gap-[5px]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input
                placeholder="Zoek op naam…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="border-0 bg-transparent text-[12px] text-ink outline-none w-[140px]"
              />
            </div>
          </div>

          {/* Tab toggle */}
          <div className="flex gap-[6px] mb-[14px]">
            {(["actief", "gesloten"] as const).map((t) => {
              const count = t === "actief" ? activeRelations.length : closedRelations.length;
              const active2 = tab === t;
              return (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className="py-[5px] px-[14px] rounded-lg text-[12px] cursor-pointer" style={{ fontWeight: active2 ? 700 : 400, background: active2 ? "var(--petrol)" : "var(--surface-sunken)", color: active2 ? "var(--on-petrol)" : "var(--ink-muted)", border: active2 ? "1px solid var(--petrol)" : "1px solid var(--line)" }}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)} ({count})
                </button>
              );
            })}
          </div>

          {/* Contact list */}
          {(tab === "actief" ? activeRelations : closedRelations).map((r, i, arr) => (
            <div
              key={r.key}
              onClick={() => router.push(`/dashboard/${r.dealId}`)}
              className="flex items-center gap-[12px] py-[12px] px-0 cursor-pointer" style={{ borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none" }}
            >
              <Avatar name={r.name} role={r.role} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-[6px] mb-[1px]">
                  <span className="text-[13px] font-semibold text-ink">{r.name}</span>
                  {r.partnerName && (
                    <span className="text-[11px] text-ink-muted">& {r.partnerName}</span>
                  )}
                  <RolePill role={r.role} />
                </div>
                <div className="text-[11px] text-ink-muted">{r.address}</div>
              </div>
              <div className="flex items-center gap-[8px] shrink-0">
                <span className="text-[11px] text-ink-muted">
                  {r.isClosed ? formatDateShort(r.createdAt) : `${daysSince(r.createdAt)}d geleden`}
                </span>
                {r.phone && (
                  <a
                    href={`https://wa.me/${r.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hoi ${firstName(r.name)}! `)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="py-[4px] px-[8px] bg-done-tint border border-line rounded-md text-done text-[10px] font-semibold no-underline"
                  >
                    WA
                  </a>
                )}
              </div>
            </div>
          ))}

          {(tab === "actief" ? activeRelations : closedRelations).length === 0 && (
            <div className="text-center py-[32px] px-0 text-[13px] text-ink-muted">
              {search ? `Geen resultaten voor '${search}'` : "Geen relaties in dit tabblad"}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
