"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import type { DealWithContacts, DealStage } from "@/types/database";

export const STAGES: { id: DealStage; label: string; color: string }[] = [
  { id: "lead",         label: "Lead",         color: "var(--ink)" },
  { id: "bezichtiging", label: "Bezichtiging", color: "var(--petrol)" },
  { id: "bod",          label: "Bod",           color: "var(--petrol)" },
  { id: "koopakte",     label: "Koopakte",      color: "var(--deadline)" },
  { id: "voorwaarden",  label: "Voorwaarden",   color: "var(--deadline)" },
  { id: "financiering", label: "Financiering",  color: "var(--deadline)" },
  { id: "overdracht",   label: "Overdracht",    color: "var(--done)" },
  { id: "gesloten",     label: "Gesloten",      color: "var(--done)" },
];

function stageIndex(stage: DealStage): number {
  return STAGES.findIndex((s) => s.id === stage);
}

function progressPercent(stage: DealStage): number {
  const idx = stageIndex(stage);
  return Math.round(((idx + 1) / STAGES.length) * 100);
}

function daysSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
}

function formatEuro(value: number): string {
  return "€ " + value.toLocaleString("nl-NL");
}

function hasUrgentDeadline(deal: DealWithContacts): boolean {
  if (!deal.transfer_date) return false;
  const days = Math.floor(
    (new Date(deal.transfer_date).getTime() - Date.now()) / 86400000
  );
  return days >= 0 && days <= 7;
}

function DealCard({ deal }: { deal: DealWithContacts }) {
  const router = useRouter();
  const stage = STAGES.find((s) => s.id === deal.stage);
  const progress = progressPercent(deal.stage as DealStage);
  const days = daysSince(deal.created_at);
  const urgent = hasUrgentDeadline(deal);

  return (
    <div
      onClick={() => router.push(`/dashboard/${deal.id}`)}
      className="bg-ink border border-line-strong rounded-lg p-[14px] cursor-pointer mb-[8px] transition-colors relative"
      onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--deadline)")}
      onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--line-strong)")}
    >
      {urgent && (
        <div
          title="Deadline binnen 7 dagen"
          className="absolute top-[12px] right-[12px] w-[8px] h-[8px] rounded-full bg-deadline"
        />
      )}

      <p className="text-deadline text-[13px] font-semibold mt-0 mx-0 mb-[4px] pr-[16px]">
        {deal.address ?? deal.title}
      </p>

      {deal.buyer?.name && (
        <p className="text-ink-muted text-[12px] mt-0 mx-0 mb-[8px]">
          {deal.buyer.name}
        </p>
      )}

      {deal.agreed_price != null && (
        <p className="text-deadline text-[13px] font-semibold mt-0 mx-0 mb-[10px]">
          {formatEuro(deal.agreed_price)}
        </p>
      )}

      {/* Progress bar */}
      <div className="h-[3px] bg-ink rounded-sm mb-[8px]">
        <div className="h-full rounded-sm transition-colors" style={{ width: `${progress}%`, background: stage?.color ?? "var(--deadline)" }} />
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[11px] py-[2px] px-[8px] rounded-lg" style={{ background: stage?.color + "22", color: stage?.color, border: `1px solid ${stage?.color}44` }}>
          {stage?.label}
        </span>
        <span className="text-[11px] text-ink">
          {days}d
        </span>
      </div>
    </div>
  );
}

interface Props {
  deals: DealWithContacts[];
  userEmail: string;
}

export default function TransactlyPipeline({ deals, userEmail }: Props) {
  const totalActive = deals.filter((d) => d.stage !== "gesloten").length;
  const totalValue = deals
    .filter((d) => d.stage !== "gesloten")
    .reduce((sum, d) => sum + (d.agreed_price ?? d.value ?? 0), 0);

  async function handleSignOut() {
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <div className="min-h-[100vh] bg-ink">
      {/* Header */}
      <header className="border-b border-line-strong py-[16px] px-[24px] flex items-center justify-between">
        <div className="flex items-center gap-[32px]">
          <span className="text-deadline text-[20px] font-semibold">
            Transactly.nl
          </span>
          <div className="flex gap-[24px]">
            <div>
              <span className="text-ink text-[11px] uppercase tracking-[0.05em]">Actieve deals</span>
              <p className="text-deadline text-[18px] font-semibold m-0">{totalActive}</p>
            </div>
            <div>
              <span className="text-ink text-[11px] uppercase tracking-[0.05em]">Pipeline waarde</span>
              <p className="text-deadline text-[18px] font-semibold m-0">{formatEuro(totalValue)}</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-[16px]">
          <span className="text-ink text-[13px]">{userEmail}</span>
          <Link
            href="/dashboard/new-deal"
            style={{ background: "var(--deadline)", color: "var(--ink)", fontFamily: "Georgia, serif", fontSize: "13px", fontWeight: "bold", padding: "8px 16px", borderRadius: "8px", textDecoration: "none" }}
          >
            + Nieuwe deal
          </Link>
          <button
            onClick={handleSignOut}
            className="bg-transparent border-0 text-ink text-[13px] cursor-pointer"
          >
            Uitloggen
          </button>
        </div>
      </header>

      {/* Pipeline */}
      <main className="p-[24px] overflow-x-auto">
        {deals.length === 0 ? (
          <div className="text-center py-[80px] px-[24px]">
            <p className="text-ink text-[18px] mb-[20px]">
              Nog geen deals — maak je eerste deal aan
            </p>
            <Link
              href="/dashboard/new-deal"
              style={{ background: "var(--deadline)", color: "var(--ink)", fontFamily: "Georgia, serif", fontSize: "14px", fontWeight: "bold", padding: "12px 24px", borderRadius: "8px", textDecoration: "none" }}
            >
              + Nieuwe deal aanmaken
            </Link>
          </div>
        ) : (
          <div className="flex gap-[12px] min-w-[max-content]">
            {STAGES.map((stage) => {
              const stageDeals = deals.filter((d) => d.stage === stage.id);
              return (
                <div key={stage.id} className="w-[220px] shrink-0">
                  {/* Column header */}
                  <div className="bg-ink border-l border-line-strong border-r border-b rounded-lg py-[10px] px-[12px] mb-[8px]" style={{ borderTop: `3px solid ${stage.color}` }}>
                    <div className="flex items-center justify-between">
                      <span className="text-deadline text-[13px] font-semibold">{stage.label}</span>
                      <span className="bg-ink text-ink-muted text-[11px] rounded-lg py-[1px] px-[7px]">{stageDeals.length}</span>
                    </div>
                    {stageDeals.length > 0 && (
                      <p className="text-ink text-[11px] mt-[3px] mx-0 mb-0">
                        {formatEuro(stageDeals.reduce((s, d) => s + (d.agreed_price ?? d.value ?? 0), 0))}
                      </p>
                    )}
                  </div>

                  {/* Cards */}
                  <div className="min-h-[100px]">
                    {stageDeals.map((deal) => (
                      <DealCard key={deal.id} deal={deal} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
