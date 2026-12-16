"use client";

import { loadConditions } from "@/lib/condition-store";
import type { Condition } from "@/types/database";
import { conditionLabel, effectiveDeadline } from "@/lib/deadlines";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Deal } from "@/types/database";
import { COURTAGE_RATE } from "@/lib/metrics";

const supabase = createClient();

const TEAM = [
  { id: "1", name: "Marco de Boer",  initials: "MB", color: "var(--petrol)" },
  { id: "2", name: "Lisa Vermeer",   initials: "LV", color: "var(--petrol)" },
  { id: "3", name: "Jeroen Smit",    initials: "JS", color: "var(--done)" },
  { id: "4", name: "Sarah Bakker",   initials: "SB", color: "var(--deadline)" },
  { id: "5", name: "Thomas Klein",   initials: "TK", color: "var(--risk)" },
];

const STAGE_ORDER = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

const STAGE_STYLE: Record<string, { bg: string; text: string; dot: string }> = {
  lead:         { bg: "var(--surface-sunken)", text: "var(--ink-muted)",  dot: "var(--ink-muted)" },
  bezichtiging: { bg: "var(--deadline-tint)", text: "var(--deadline)",  dot: "var(--deadline)" },
  bod:          { bg: "var(--petrol-tint)", text: "var(--petrol-strong)",  dot: "var(--petrol)" },
  koopakte:     { bg: "var(--petrol-tint)", text: "var(--petrol-strong)",  dot: "var(--petrol)" },
  voorwaarden:  { bg: "var(--risk-tint)", text: "var(--risk)",  dot: "var(--risk)" },
  financiering: { bg: "var(--deadline-tint)", text: "var(--deadline)",  dot: "var(--deadline)" },
  overdracht:   { bg: "var(--done-tint)", text: "var(--done)",  dot: "var(--done)" },
  gesloten:     { bg: "var(--surface-sunken)", text: "var(--ink)",  dot: "var(--ink-muted)" },
};

const fmt = (n: number) =>
  new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

function daysUntil(dateStr: string) {
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000);
}


function KpiCard({ label, value, sub, color }: { label: string; value: string | number; sub: string; color: string }) {
  return (
    <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px]">
      <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.6px] mb-[8px]">
        {label}
      </div>
      <div className="text-[24px] font-bold tracking-[-0.5px] mb-[4px]" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] text-ink-muted">{sub}</div>
    </div>
  );
}

export default function MakelaarPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [loading, setLoading] = useState(true);

  const memberIndex = TEAM.findIndex((m) => m.id === id);
  const member = TEAM[memberIndex];

  useEffect(() => {
    if (memberIndex === -1) { setLoading(false); return; }
    supabase
      .from("deals")
      .select("*")
      .neq("stage", "gesloten")
      .then(async ({ data }) => {
        const all = (data as Deal[]) ?? [];
        const mine = all.filter((_, idx) => idx % 5 === memberIndex);
        setDeals(mine);

        if (mine.length > 0) {
          const conds = await loadConditions(supabase, { dealIds: mine.map((d) => d.id), openOnly: true }).catch(() => [] as Condition[]);
          setConditions(conds);
        }

        setLoading(false);
      });
  }, [memberIndex]);

  if (!member) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <div className="text-center">
          <div className="text-[14px] text-ink-muted">Makelaar niet gevonden</div>
          <button onClick={() => router.push("/dashboard/directeur")} className="mt-[12px] text-petrol bg-transparent border-0 cursor-pointer text-[13px]">
            ← Terug
          </button>
        </div>
      </div>
    );
  }

  // ── KPI calculations ─────────────────────────────────────────────────────

  const criticalCount = conditions.filter((c) =>
    Math.ceil((new Date(effectiveDeadline(c) ?? "9999-12-31").getTime() - Date.now()) / 86400000) <= 3
  ).length;

  const courtageDeals = deals.filter((d) => d.transfer_date);
  const courtageTotal = courtageDeals.reduce((s, d) => s + (d.agreed_price ?? 0) * COURTAGE_RATE, 0);
  const pipelineTotal = deals.reduce((s, d) => s + (d.agreed_price ?? 0), 0);

  // ── Urgent conditions (within 7 days) ────────────────────────────────────

  const urgentConditions = conditions
    .filter((c) => Math.ceil((new Date(effectiveDeadline(c) ?? "9999-12-31").getTime() - Date.now()) / 86400000) <= 7)
    .sort((a, b) => new Date(effectiveDeadline(a) ?? "9999-12-31").getTime() - new Date(effectiveDeadline(b) ?? "9999-12-31").getTime());

  // ── Deals grouped by stage ───────────────────────────────────────────────

  const byStage = STAGE_ORDER.reduce<Record<string, Deal[]>>((acc, s) => {
    const group = deals.filter((d) => d.stage === s);
    if (group.length > 0) acc[s] = group;
    return acc;
  }, {});

  // ── Courtage table deals ─────────────────────────────────────────────────

  const courtageRows = deals
    .filter((d) => d.transfer_date)
    .sort((a, b) => new Date(a.transfer_date!).getTime() - new Date(b.transfer_date!).getTime());

  return (
    <div className="flex-1 overflow-y-auto bg-surface-sunken">
      <div className="py-[28px] px-[32px] max-w-[960px] my-0 mx-auto">

        {/* Back button */}
        <button
          onClick={() => router.push("/dashboard/directeur")}
          className="flex items-center gap-[6px] bg-transparent border-0 cursor-pointer text-ink-muted text-[13px] font-medium mb-[20px] p-0"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15,18 9,12 15,6" /></svg>
          Terug naar kantoor
        </button>

        {/* Header */}
        <div className="flex items-center gap-[16px] mb-[28px]">
          <div className="w-[52px] h-[52px] rounded-full text-on-petrol flex items-center justify-center text-[18px] font-bold shrink-0" style={{ background: member.color }}>
            {member.initials}
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-ink m-0 tracking-[-0.5px]">{member.name}</h1>
            <p className="text-[13px] text-ink-muted mt-[3px] mx-0 mb-0">Makelaar overzicht</p>
          </div>
        </div>

        {loading ? (
          <div className="text-center p-[40px] text-ink-muted text-[13px]">Laden…</div>
        ) : (
          <>
            {/* ── Section 1: KPI row ─────────────────────────────────────────── */}
            <div className="grid grid-cols-[1fr_1fr_1fr_1fr] gap-[12px] mb-[20px]">
              <KpiCard
                label="Actieve objecten"
                value={deals.length}
                sub="in behandeling"
                color="var(--petrol)"
              />
              <KpiCard
                label="Kritieke acties"
                value={criticalCount}
                sub="deadlines binnen 3 dagen"
                color={criticalCount > 0 ? "var(--risk)" : "var(--done)"}
              />
              <KpiCard
                label="Verwachte courtage"
                value={fmt(courtageTotal)}
                sub="transport ingepland"
                color="var(--done)"
              />
              <KpiCard
                label="Pipeline totaal"
                value={fmt(pipelineTotal)}
                sub="alle actieve objecten"
                color="var(--petrol)"
              />
            </div>

            {/* ── Section 2: Kritieke acties ─────────────────────────────────── */}
            <div className="bg-surface border border-line rounded-lg p-[16px] mb-[16px]">
              <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.6px] mb-[14px]">
                Kritieke acties
              </div>
              {urgentConditions.length === 0 ? (
                <div className="bg-done-tint border border-line rounded-lg py-[12px] px-[16px] text-[13px] font-semibold text-done">
                  ✓ Geen kritieke acties
                </div>
              ) : (
                urgentConditions.map((c, i) => {
                  const days = Math.ceil((new Date(effectiveDeadline(c) ?? "9999-12-31").getTime() - Date.now()) / 86400000);
                  const deal = deals.find((d) => d.id === c.deal_id);
                  const dotColor = days <= 1 ? "var(--risk)" : days <= 3 ? "var(--deadline)" : "var(--deadline)";
                  const textColor = days <= 1 ? "var(--risk)" : days <= 3 ? "var(--deadline)" : "var(--deadline)";
                  return (
                    <div
                      key={c.id}
                      onClick={() => router.push(`/dashboard/${deal?.id}?section=voorwaarden`)}
                      className="cursor-pointer flex gap-[12px] items-center py-[10px] px-0" style={{ borderBottom: i < urgentConditions.length - 1 ? "1px solid var(--line)" : "none" }}
                    >
                      <div className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: dotColor }} />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-semibold text-ink">{conditionLabel(c)}</div>
                        <div className="text-[11px] text-ink-muted">{deal?.address ?? "Onbekend adres"}</div>
                      </div>
                      <div className="text-[11px] font-bold shrink-0" style={{ color: textColor }}>
                        {days <= 0 ? "Verlopen" : days === 1 ? "Morgen" : `${days} dagen`}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Section 3: Status per object ───────────────────────────────── */}
            <div className="bg-surface border border-line rounded-lg p-[16px] mb-[16px]">
              <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.6px] mb-[14px]">
                Objecten status
              </div>
              {deals.length === 0 ? (
                <div className="text-center py-[24px] px-0 text-[13px] text-ink-muted">Geen actieve objecten</div>
              ) : (
                Object.entries(byStage).map(([stage, stageDeals]) => {
                  const s = STAGE_STYLE[stage] ?? STAGE_STYLE.lead;
                  return (
                    <div key={stage} className="mb-[14px]">
                      <div className="flex items-center gap-[8px] mb-[8px]">
                        <span className="text-[11px] font-bold rounded-lg py-[2px] px-[10px]" style={{ color: s.text, background: s.bg }}>
                          {stage.charAt(0).toUpperCase() + stage.slice(1)}
                        </span>
                        <span className="text-[11px] text-ink-muted">{stageDeals.length} object{stageDeals.length !== 1 ? "en" : ""}</span>
                      </div>
                      {stageDeals.map((d) => {
                        const daysUntilTransfer = d.transfer_date ? daysUntil(d.transfer_date) : null;
                        return (
                          <div
                            key={d.id}
                            onClick={() => router.push(`/dashboard/${d.id}`)}
                            className="flex justify-between items-center py-[10px] px-[12px] bg-surface-sunken rounded-lg mb-[6px] cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-ink whitespace-nowrap overflow-hidden text-ellipsis">
                                {d.address ?? d.title ?? "Onbekend adres"}
                              </div>
                              {d.city && <div className="text-[11px] text-ink-muted mt-[2px]">{d.city}</div>}
                            </div>
                            <div className="text-right shrink-0 ml-[12px]">
                              <div className="text-[13px] font-semibold text-petrol">
                                {d.agreed_price ? fmt(d.agreed_price) : d.asking_price ? fmt(d.asking_price) : "—"}
                              </div>
                              {d.transfer_date && (
                                <div className="text-[10px] mt-[2px]" style={{ color: daysUntilTransfer !== null && daysUntilTransfer <= 14 ? "var(--risk)" : "var(--ink-muted)" }}>
                                  {new Date(d.transfer_date).toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Section 4: Courtage overzicht ──────────────────────────────── */}
            <div className="bg-surface border border-line rounded-lg p-[16px] mb-[16px]">
              <div className="mb-[14px]">
                <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.6px]">
                  Courtage forecast
                </div>
                <div className="text-[11px] text-ink-muted mt-[2px]">Alleen deals met transport datum</div>
              </div>

              {courtageRows.length === 0 ? (
                <div className="text-center py-[24px] px-0">
                  <div className="text-[13px] text-ink-muted mb-[4px]">Geen transport datums ingesteld</div>
                  <div className="text-[11px] text-ink-muted">Courtage wordt zichtbaar zodra transport is ingepland</div>
                </div>
              ) : (
                <table className="w-full [border-collapse:collapse] text-[12px]">
                  <thead>
                    <tr className="border-b border-line">
                      {["Adres", "Transport datum", "Koopsom", "Courtage"].map((h) => (
                        <th key={h} className="py-[6px] px-[8px] text-left text-[10px] font-bold text-ink-muted uppercase tracking-[0.5px]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {courtageRows.map((d) => (
                      <tr
                        key={d.id}
                        onClick={() => router.push(`/dashboard/${d.id}`)}
                        className="border-b border-line cursor-pointer"
                        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "var(--surface-sunken)"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
                      >
                        <td className="py-[10px] px-[8px] text-ink font-medium">
                          {d.address ?? d.title ?? "—"}
                        </td>
                        <td className="py-[10px] px-[8px] text-ink-muted">
                          {new Date(d.transfer_date!).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}
                        </td>
                        <td className="py-[10px] px-[8px] text-ink">
                          {d.agreed_price ? fmt(d.agreed_price) : "—"}
                        </td>
                        <td className="py-[10px] px-[8px] text-done font-bold">
                          {d.agreed_price ? fmt(d.agreed_price * COURTAGE_RATE) : "—"}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-line bg-surface-sunken">
                      <td colSpan={3} className="py-[10px] px-[8px] text-[11px] font-bold text-ink uppercase tracking-[0.5px]">Totaal</td>
                      <td className="py-[10px] px-[8px] text-done font-bold text-[14px]">{fmt(courtageTotal)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
