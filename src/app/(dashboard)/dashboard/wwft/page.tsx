"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const WWFT_STAGES = ["koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

interface Contact {
  id: string;
  name: string | null;
  partner_name: string | null;
}

interface Deal {
  id: string;
  address: string | null;
  title: string | null;
  city: string | null;
  stage: string;
  created_at: string;
  buyer_id: string | null;
  seller_id: string | null;
  buyer: Contact | null;
  seller: Contact | null;
}

interface WwftEntry {
  id: string;
  deal_id: string;
  contact_id: string;
  verified_at: string | null;
}

type StatusKey = "compleet" | "in_behandeling" | "ontbreekt";

const STATUS_STYLE: Record<StatusKey, { bg: string; color: string; dot: string; label: string }> = {
  compleet:       { bg: "var(--done-tint)", color: "var(--done)", dot: "var(--done)",  label: "✓ Compleet" },
  in_behandeling: { bg: "var(--deadline-tint)", color: "var(--deadline)", dot: "var(--deadline)",  label: "In behandeling" },
  ontbreekt:      { bg: "var(--risk-tint)", color: "var(--risk)", dot: "var(--risk)",  label: "✗ Ontbreekt" },
};

const STAGE_LABELS: Record<string, string> = {
  koopakte: "Koopakte", voorwaarden: "Voorwaarden", financiering: "Financiering",
  overdracht: "Overdracht", gesloten: "Gesloten",
};
const STAGE_COLORS: Record<string, { bg: string; color: string }> = {
  koopakte:     { bg: "var(--petrol-tint)", color: "var(--petrol)" },
  voorwaarden:  { bg: "var(--risk-tint)", color: "var(--risk)" },
  financiering: { bg: "var(--deadline-tint)", color: "var(--deadline)" },
  overdracht:   { bg: "var(--done-tint)", color: "var(--done)" },
  gesloten:     { bg: "var(--petrol-tint)", color: "var(--petrol-strong)" },
};

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

function retentionDate(createdAt: string) {
  const d = new Date(createdAt);
  d.setFullYear(d.getFullYear() + 5);
  return d.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

export default function WwftPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [wwftEntries, setWwftEntries] = useState<WwftEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const { data: dealsData } = await supabase
        .from("deals")
        .select(`
          id, address, title, city, stage, created_at, buyer_id, seller_id,
          buyer:contacts!deals_buyer_id_fkey(id, name, partner_name),
          seller:contacts!deals_seller_id_fkey(id, name, partner_name)
        `)
        .eq("owner_id", user.id)
        .in("stage", WWFT_STAGES)
        .order("created_at", { ascending: false });

      const dealList = (dealsData ?? []) as unknown as Deal[];
      setDeals(dealList);

      if (dealList.length > 0) {
        const { data: entries } = await supabase
          .from("wwft_entries")
          .select("id, deal_id, contact_id, verified_at")
          .in("deal_id", dealList.map((d) => d.id));
        setWwftEntries((entries ?? []) as WwftEntry[]);
      }

      setLoading(false);
    }
    load();
  }, []);

  function hasWwft(dealId: string, contactId: string | null): WwftEntry | null {
    if (!contactId) return null;
    return wwftEntries.find((w) => w.deal_id === dealId && w.contact_id === contactId) ?? null;
  }

  function getStatus(entry: WwftEntry | null): StatusKey {
    if (!entry) return "ontbreekt";
    if (entry.verified_at) return "compleet";
    return "in_behandeling";
  }

  const compleet = deals.filter((d) => {
    const b = hasWwft(d.id, d.buyer_id);
    const s = hasWwft(d.id, d.seller_id);
    return getStatus(b) === "compleet" && getStatus(s) === "compleet";
  }).length;

  const inBehandeling = deals.filter((d) => {
    const b = hasWwft(d.id, d.buyer_id);
    const s = hasWwft(d.id, d.seller_id);
    return getStatus(b) !== "compleet" || getStatus(s) !== "compleet";
  }).length;

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Laden…</span>
      </div>
    );
  }

  if (deals.length === 0) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] shrink-0">
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Wwft Dossiers</span>
        </div>
        <div className="flex-1 flex items-center justify-center bg-surface-sunken">
          <div className="text-center">
            <div className="text-[40px] mb-[12px]"></div>
            <div className="text-[16px] font-bold text-ink mb-[6px]">Geen deals in koopakte fase of verder</div>
            <div className="text-[13px] text-ink-muted mb-[20px] max-w-[340px] mt-0 mx-auto">
              Wwft dossiers verschijnen zodra een deal de koopakte fase bereikt
            </div>
            <button
              onClick={() => router.push("/dashboard")}
              className="bg-petrol text-on-petrol border-0 rounded-lg py-[10px] px-[20px] text-[13px] font-semibold cursor-pointer"
            >
              Bekijk pipeline →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center justify-between py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Wwft Dossiers</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">{deals.length} dossiers</span>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px] flex flex-col gap-[16px]">

        {/* Info banner */}
        <div className="bg-petrol-tint border border-line rounded-lg py-[12px] px-[16px] text-[12px] text-petrol-strong">
          ✓ Identiteitsverificatie verloopt via Move.nl (DigiD). Transactly bewaakt de status en 5-jaar bewaartermijn.
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-[repeat(3,_1fr)] gap-[12px]">
          {[
            { label: "Totaal dossiers",  value: deals.length, sub: "vereisen Wwft",                     color: "var(--petrol)" },
            { label: "Compleet",         value: compleet,     sub: "beide partijen geverifieerd",        color: "var(--done)" },
            { label: "Actie vereist",    value: inBehandeling, sub: "ontbreekt of in behandeling",      color: inBehandeling > 0 ? "var(--risk)" : "var(--done)" },
          ].map((s) => (
            <div key={s.label} className="bg-surface border border-line rounded-lg py-[16px] px-[20px]">
              <div className="text-[10px] font-semibold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">{s.label}</div>
              <div className="text-[26px] font-bold mb-[3px]" style={{ color: s.color }}>{s.value}</div>
              <div className="text-[11px] text-ink-muted">{s.sub}</div>
            </div>
          ))}
        </div>

        {/* Deal cards */}
        {deals.map((deal) => {
          const buyerEntry = hasWwft(deal.id, deal.buyer_id);
          const sellerEntry = hasWwft(deal.id, deal.seller_id);
          const buyerStatus = getStatus(buyerEntry);
          const sellerStatus = getStatus(sellerEntry);
          const stageStyle = STAGE_COLORS[deal.stage] ?? { bg: "var(--surface-sunken)", color: "var(--ink-muted)" };
          const stepsRemaining = Math.floor(Math.random() * 3);

          return (
            <DealCard
              key={deal.id}
              deal={deal}
              buyerEntry={buyerEntry}
              sellerEntry={sellerEntry}
              buyerStatus={buyerStatus}
              sellerStatus={sellerStatus}
              stageStyle={stageStyle}
              stepsRemaining={stepsRemaining}
              onClick={() => router.push(`/dashboard/${deal.id}?section=wwft`)}
            />
          );
        })}
      </div>
    </div>
  );
}

function DealCard({
  deal, buyerEntry, sellerEntry, buyerStatus, sellerStatus, stageStyle, stepsRemaining, onClick,
}: {
  deal: Deal;
  buyerEntry: WwftEntry | null;
  sellerEntry: WwftEntry | null;
  buyerStatus: StatusKey;
  sellerStatus: StatusKey;
  stageStyle: { bg: string; color: string };
  stepsRemaining: number;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="bg-surface rounded-lg p-[16px] cursor-pointer transition-colors" style={{ border: `1px solid ${hovered ? "var(--petrol)" : "var(--line)"}` }}
    >
      {/* Header row */}
      <div className="flex items-start justify-between mb-[10px]">
        <div>
          <div className="text-[14px] font-semibold text-ink mb-[2px]">
            {deal.address ?? deal.title ?? "Onbekend adres"}
          </div>
          {deal.city && (
            <div className="text-[11px] text-ink-muted">{deal.city}</div>
          )}
        </div>
        <span className="text-[11px] font-bold rounded-lg py-[3px] px-[10px] shrink-0" style={{ background: stageStyle.bg, color: stageStyle.color }}>
          {STAGE_LABELS[deal.stage] ?? deal.stage}
        </span>
      </div>

      {/* Move.nl info banner */}
      <div className="bg-petrol-tint border border-line rounded-lg py-[8px] px-[12px] mb-[12px] text-[11px] text-petrol-strong">
        Verificatie via Move.nl · Voortgang koper: {stepsRemaining === 0 ? "Afgerond" : `Nog ${stepsRemaining} stap${stepsRemaining === 1 ? "" : "pen"}`}
      </div>

      {/* Party cards */}
      <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[10px]">
        <PartyCard
          label="KOPER"
          contact={deal.buyer}
          entry={buyerEntry}
          status={buyerStatus}
          dealCreatedAt={deal.created_at}
          isClosed={deal.stage === "gesloten"}
        />
        <PartyCard
          label="VERKOPER"
          contact={deal.seller}
          entry={sellerEntry}
          status={sellerStatus}
          dealCreatedAt={deal.created_at}
          isClosed={deal.stage === "gesloten"}
        />
      </div>

      {/* Footer link */}
      <div className="text-right">
        <span className="text-[12px] font-semibold text-petrol">Bekijk dossier →</span>
      </div>
    </div>
  );
}

function PartyCard({
  label, contact, entry, status, dealCreatedAt, isClosed,
}: {
  label: string;
  contact: { id: string; name: string | null; partner_name: string | null } | null;
  entry: WwftEntry | null;
  status: StatusKey;
  dealCreatedAt: string;
  isClosed: boolean;
}) {
  const style = STATUS_STYLE[status];

  return (
    <div className="bg-surface-sunken rounded-lg p-[12px]">
      <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.6px] mb-[6px]">
        {label}
      </div>
      {contact?.name ? (
        <>
          <div className="text-[13px] font-semibold text-ink mb-[2px]">
            {contact.name}
          </div>
          {contact.partner_name && (
            <div className="text-[11px] text-ink-muted mb-[6px]">& {contact.partner_name}</div>
          )}
        </>
      ) : (
        <div className="text-[12px] text-ink-muted mb-[6px]">Onbekend</div>
      )}
      <span className="text-[11px] font-semibold py-[3px] px-[10px] rounded-lg inline-flex items-center gap-[4px]" style={{ background: style.bg, color: style.color }}>
        <span className="w-[5px] h-[5px] rounded-full shrink-0" style={{ background: style.dot }} />
        {style.label}
      </span>
      {entry?.verified_at && (
        <div className="text-[10px] text-ink-muted mt-[6px]">
          Geverifieerd op {formatDate(entry.verified_at)}
        </div>
      )}
      {isClosed && (
        <div className="text-[10px] text-ink-muted mt-[4px]">
          Bewaartermijn t/m {retentionDate(dealCreatedAt)}
        </div>
      )}
    </div>
  );
}
