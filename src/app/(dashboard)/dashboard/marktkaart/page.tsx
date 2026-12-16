"use client";

import { useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import type { DealStage } from "@/types/database";

export interface DealPin {
  id: string;
  address: string | null;
  city: string | null;
  stage: DealStage;
  agreed_price: number | null;
  asking_price: number | null;
  lat: number;
  lng: number;
  has_buyer: boolean;
  viewing_count: number;
  surface: number | null;
  property_type: string | null;
  created_at: string;
}

const STAGE_COLORS: Record<string, string> = {
  lead:         "var(--ink-muted)",
  bezichtiging: "var(--deadline)",
  bod:          "var(--petrol)",
  koopakte:     "var(--petrol)",
  voorwaarden:  "var(--risk)",
  financiering: "var(--deadline)",
  overdracht:   "var(--done)",
  gesloten:     "var(--ink-muted)",
};

const LAYER_DEFS = [
  { key: "objecten", label: "Objecten",    icon: "", color: "var(--petrol)" },
  { key: "prijzen",  label: "Prijsanalyse", icon: "", color: "var(--done)" },
];

const DROP_STYLE = {
  border: "1px solid var(--line)", borderRadius: 20, padding: "5px 14px",
  fontSize: 12, fontWeight: 500, cursor: "pointer", outline: "none",
  background: "var(--surface)", color: "var(--ink-muted)", flexShrink: 0,
} as const;

const DROP_ACTIVE = {
  ...DROP_STYLE, color: "var(--petrol)", background: "var(--petrol-tint)",
} as const;

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-surface-sunken">
      <span className="text-[13px] text-ink-muted">Kaart laden…</span>
    </div>
  ),
});

function formatEuro(v: number) {
  return "€ " + Math.round(v).toLocaleString("nl-NL");
}

function getPrijsColor(eurPerM2: number): string {
  if (eurPerM2 < 2000) return "var(--done)";
  if (eurPerM2 < 2500) return "var(--deadline)";
  if (eurPerM2 < 3000) return "var(--deadline)";
  return "var(--risk)";
}

function periodeLabel(v: string) {
  if (v === "alle") return "alle tijd";
  if (v === "3")    return "afgelopen 3 maanden";
  if (v === "6")    return "afgelopen 6 maanden";
  if (v === "12")   return "afgelopen 12 maanden";
  return "afgelopen 2 jaar";
}

export default function MarktkaartPage() {
  const [deals, setDeals] = useState<DealPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeLayers, setActiveLayers] = useState<string[]>(["objecten"]);
  // objecten filters
  const [activeStage, setActiveStage] = useState<string | null>(null);
  // prijzen filters
  const [periodeFilter, setPeriodeFilter] = useState("12");
  const [typeFilter, setTypeFilter]       = useState("alle");
  const [gemeenteFilter, setGemeenteFilter] = useState("alle");
  // selection
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [hoveredCity,  setHoveredCity]  = useState<string | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<DealPin | null>(null);
  const [copied, setCopied] = useState(false);

  const showObjecten = activeLayers.includes("objecten");
  const showPrijzen  = activeLayers.includes("prijzen");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const [dealsRes, viewingsRes] = await Promise.all([
        supabase
          .from("deals")
          .select("id, address, city, stage, agreed_price, asking_price, lat, lng, buyer_id, surface, property_type, created_at")
          .not("lat", "is", null)
          .not("lng", "is", null),
        supabase.from("viewings").select("deal_id"),
      ]);

      const rawDeals = (dealsRes.data ?? []) as Array<{
        id: string; address: string | null; city: string | null; stage: DealStage;
        agreed_price: number | null; asking_price: number | null;
        lat: number; lng: number; buyer_id: string | null;
        surface: number | null; property_type: string | null; created_at: string;
      }>;

      const viewings = (viewingsRes.data ?? []) as Array<{ deal_id: string }>;
      const viewingCounts: Record<string, number> = {};
      for (const v of viewings) {
        if (v.deal_id) viewingCounts[v.deal_id] = (viewingCounts[v.deal_id] ?? 0) + 1;
      }

      setDeals(rawDeals.map((d) => ({
        id: d.id, address: d.address, city: d.city, stage: d.stage,
        agreed_price: d.agreed_price, asking_price: d.asking_price,
        lat: d.lat, lng: d.lng, has_buyer: Boolean(d.buyer_id),
        viewing_count: viewingCounts[d.id] ?? 0,
        surface: d.surface, property_type: d.property_type, created_at: d.created_at,
      })));
      setLoading(false);
    }
    load();
  }, []);

  // ── Objecten layer ────────────────────────────────────────────────────────
  const filteredDeals = useMemo(() => {
    let d = deals.filter((x) => x.lat !== null && x.lng !== null);
    if (activeStage !== null) d = d.filter((x) => x.stage === activeStage);
    return d;
  }, [deals, activeStage]);

  // ── Prijsanalyse layer (gesloten only) ───────────────────────────────────
  const geslotenDeals = useMemo(
    () => deals.filter((d) => d.stage === "gesloten"),
    [deals]
  );

  const filteredGesloten = useMemo(() => {
    let d = geslotenDeals.filter((x) => x.lat !== null && x.lng !== null);
    if (periodeFilter !== "alle") {
      const months = parseInt(periodeFilter);
      const cutoff = new Date();
      cutoff.setMonth(cutoff.getMonth() - months);
      d = d.filter((x) => x.created_at && new Date(x.created_at) >= cutoff);
    }
    if (typeFilter    !== "alle") d = d.filter((x) => x.property_type === typeFilter);
    if (gemeenteFilter !== "alle") d = d.filter((x) => x.city === gemeenteFilter);
    return d;
  }, [geslotenDeals, periodeFilter, typeFilter, gemeenteFilter]);

  const cities = useMemo(
    () => Array.from(new Set(geslotenDeals.map((d) => d.city).filter(Boolean) as string[])).sort(),
    [geslotenDeals]
  );

  // ── City aggregation from gesloten deals ─────────────────────────────────
  const cityData = useMemo(() => {
    const grouped: Record<string, { price: number; eurPerM2: number; deal: DealPin }[]> = {};
    for (const deal of filteredGesloten) {
      const city = deal.city ?? "Onbekend";
      if (!grouped[city]) grouped[city] = [];
      const price = deal.agreed_price ?? 0;
      if (price > 0) grouped[city].push({ price, eurPerM2: Math.round(price / (deal.surface ?? 100)), deal });
    }
    return Object.entries(grouped)
      .map(([city, items]) => ({
        city,
        avgPrice: Math.round(items.reduce((s, i) => s + i.price, 0) / items.length),
        avgM2:    Math.round(items.reduce((s, i) => s + i.eurPerM2, 0) / items.length),
        count:    items.length,
        lat:      items[0].deal.lat,
        lng:      items[0].deal.lng,
      }))
      .sort((a, b) => b.avgPrice - a.avgPrice);
  }, [filteredGesloten]);

  // ── Right panel mode ──────────────────────────────────────────────────────
  const mode: "type" | "gemeente" | "both" =
    typeFilter !== "alle" && gemeenteFilter !== "alle" ? "both"
    : gemeenteFilter !== "alle" ? "gemeente"
    : "type";

  // Mode B — group by property type within selected gemeente
  const byType = useMemo(() => {
    if (gemeenteFilter === "alle") return [];
    const grouped: Record<string, DealPin[]> = {};
    for (const d of filteredGesloten) {
      const t = d.property_type ?? "overig";
      if (!grouped[t]) grouped[t] = [];
      grouped[t].push(d);
    }
    return Object.entries(grouped)
      .map(([type, items]) => ({
        type,
        avgPrice: Math.round(items.reduce((s, d) => s + (d.agreed_price ?? 0), 0) / items.length),
        avgM2:    Math.round(items.reduce((s, d) => s + (d.agreed_price ?? 0) / (d.surface ?? 100), 0) / items.length),
        count:    items.length,
      }))
      .sort((a, b) => b.avgPrice - a.avgPrice);
  }, [filteredGesloten, gemeenteFilter]);

  // Mode C — comparison stats
  const bothStats = useMemo(() => {
    if (typeFilter === "alle" || gemeenteFilter === "alle" || filteredGesloten.length === 0) return null;
    const avgPrice = Math.round(filteredGesloten.reduce((s, d) => s + (d.agreed_price ?? 0), 0) / filteredGesloten.length);
    const avgM2    = Math.round(filteredGesloten.reduce((s, d) => s + (d.agreed_price ?? 0) / (d.surface ?? 100), 0) / filteredGesloten.length);
    const zeelandTypeDeals = geslotenDeals.filter((d) => d.property_type === typeFilter);
    const zeelandAvg = zeelandTypeDeals.length > 0
      ? Math.round(zeelandTypeDeals.reduce((s, d) => s + (d.agreed_price ?? 0), 0) / zeelandTypeDeals.length)
      : 0;
    const diffPct = zeelandAvg > 0 ? Math.round(((avgPrice - zeelandAvg) / zeelandAvg) * 100) : 0;
    return { avgPrice, avgM2, count: filteredGesloten.length, zeelandAvg, diffPct };
  }, [filteredGesloten, geslotenDeals, typeFilter, gemeenteFilter]);

  // ── Derived map data ──────────────────────────────────────────────────────
  const maxAvgPrice  = Math.max(...cityData.map((c) => c.avgPrice), 1);
  const maxTypePrice = Math.max(...byType.map((t) => t.avgPrice), 1);
  const zeelandGem   = cityData.length > 0
    ? Math.round(cityData.reduce((s, c) => s + c.avgPrice, 0) / cityData.length) : 0;

  const cityAvgM2  = Object.fromEntries(cityData.map((c) => [c.city, c.avgM2]));
  const cityCoords = Object.fromEntries(cityData.map((c) => [c.city, { lat: c.lat, lng: c.lng }]));

  const stageCounts = deals.reduce<Record<string, number>>((acc, d) => {
    acc[d.stage] = (acc[d.stage] ?? 0) + 1;
    return acc;
  }, {});

  // ── Deal panel ────────────────────────────────────────────────────────────
  const dealPrice     = selectedDeal ? (selectedDeal.agreed_price ?? 0) : 0;
  const dealEurM2     = dealPrice > 0 ? Math.round(dealPrice / (selectedDeal?.surface ?? 100)) : 0;
  const dealCityAvgM2 = selectedDeal?.city ? (cityAvgM2[selectedDeal.city] ?? 0) : 0;
  const m2Diff        = dealEurM2 - dealCityAvgM2;
  const m2DiffPct     = dealCityAvgM2 > 0 ? Math.round((m2Diff / dealCityAvgM2) * 100) : 0;

  // ── Handlers ──────────────────────────────────────────────────────────────
  function toggleLayer(key: string) {
    setActiveLayers((prev) =>
      prev.includes(key) ? prev.filter((l) => l !== key) : [...prev, key]
    );
  }

  function handleSelectDeal(deal: DealPin) {
    setSelectedDeal(deal);
    if (deal.city) setSelectedCity(deal.city);
  }

  function handleCopy() {
    const dateStr    = new Date().toLocaleDateString("nl-NL");
    const source     = `\nBron: Transactly — eigen transacties\n${dateStr}`;
    const periodeStr = `Periode: ${periodeLabel(periodeFilter)}`;
    const sep        = "─".repeat(40);
    let text = "";

    if (mode === "type") {
      const typeLabel = typeFilter === "alle" ? "alle woningtypes" : typeFilter;
      const lines = cityData.map((c) =>
        `${c.city}: gem. ${formatEuro(c.avgPrice)} (€${c.avgM2.toLocaleString("nl-NL")}/m²)`
      ).join("\n");
      text = `Prijsoverzicht ${typeLabel} — Zeeland\n${periodeStr}\n${sep}\n${lines}\n${sep}\nZeeland gem.: ${formatEuro(zeelandGem)}${source}`;
    } else if (mode === "gemeente") {
      const lines = byType.map((t) =>
        `${t.type}: gem. ${formatEuro(t.avgPrice)} (€${t.avgM2.toLocaleString("nl-NL")}/m²)`
      ).join("\n");
      const gemeenteGem = byType.length > 0
        ? Math.round(byType.reduce((s, t) => s + t.avgPrice, 0) / byType.length) : 0;
      text = `${gemeenteFilter} — Alle woningtypes\n${periodeStr}\n${sep}\n${lines}\n${sep}\nGem. ${gemeenteFilter}: ${formatEuro(gemeenteGem)}${source}`;
    } else if (bothStats) {
      const diffStr = bothStats.diffPct >= 0 ? `+${bothStats.diffPct}%` : `${bothStats.diffPct}%`;
      text = `${typeFilter} in ${gemeenteFilter}\n${periodeStr}\n${sep}\nGem. prijs: ${formatEuro(bothStats.avgPrice)}\nGem. €/m²: €${bothStats.avgM2.toLocaleString("nl-NL")}\nTransacties: ${bothStats.count}\nvs Zeeland gem.: ${diffStr}${source}`;
    }
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // ── Panel subtitle ────────────────────────────────────────────────────────
  const panelTitle =
    mode === "both"    ? `${typeFilter} in ${gemeenteFilter}` :
    mode === "gemeente" ? `${gemeenteFilter} — Alle types` :
    typeFilter === "alle" ? "Prijsoverzicht Zeeland" :
    `${typeFilter.charAt(0).toUpperCase()}${typeFilter.slice(1)} — Zeeland`;

  const panelSubtitle = `${filteredGesloten.length} transacties · gem. ${formatEuro(zeelandGem)} · ${periodeLabel(periodeFilter)}`;

  // ── Can show copy button ──────────────────────────────────────────────────
  const canCopy = mode === "type" ? cityData.length > 0
    : mode === "gemeente" ? byType.length > 0
    : bothStats !== null;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">

      {/* TOP BAR */}
      <div className="h-[52px] bg-surface border-b border-line flex items-center justify-between py-0 px-[20px] shrink-0">
        <div className="flex items-center gap-[10px]">
          <span className="text-[17px] font-bold text-ink tracking-[-0.3px]">Marktkaart</span>
          {!loading && (
            <span className="text-[11px] text-ink-muted">
              {filteredDeals.length} objecten · {cityData.length} gemeenten
            </span>
          )}
        </div>
        {/* Layer toggles */}
        <div className="flex gap-[6px]">
          {LAYER_DEFS.map((layer) => {
            const on = activeLayers.includes(layer.key);
            return (
              <button
                key={layer.key}
                onClick={() => toggleLayer(layer.key)}
                className="flex items-center gap-[4px] py-[5px] px-[12px] rounded-lg text-[12px] font-semibold cursor-pointer transition-colors" style={{ border: "1px solid", borderColor: on ? layer.color : "var(--line)", background: on ? layer.color + "12" : "var(--surface)", color: on ? layer.color : "var(--ink-muted)" }}
              >
                {layer.icon} {layer.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="bg-surface border-b border-line py-[8px] px-[16px] flex items-center gap-[8px] shrink-0 flex-wrap">
        {showPrijzen ? (
          <>
            {/* Periode */}
            <select
              value={periodeFilter}
              onChange={(e) => setPeriodeFilter(e.target.value)}
              style={periodeFilter !== "12" ? DROP_ACTIVE : DROP_STYLE}
            >
              <option value="3">Afgelopen 3 maanden</option>
              <option value="6">Afgelopen 6 maanden</option>
              <option value="12">Afgelopen 12 maanden</option>
              <option value="24">Afgelopen 2 jaar</option>
              <option value="alle">Alle tijd</option>
            </select>

            {/* Type */}
            <select
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.target.value); setSelectedCity(null); }}
              style={typeFilter !== "alle" ? DROP_ACTIVE : DROP_STYLE}
            >
              <option value="alle">Alle types</option>
              <option value="tussenwoning">Tussenwoning</option>
              <option value="hoekwoning">Hoekwoning</option>
              <option value="twee-onder-een-kapwoning">2-onder-1-kap</option>
              <option value="eengezinswoning">Eengezinswoning</option>
              <option value="appartement">Appartement</option>
              <option value="bovenwoning">Bovenwoning</option>
              <option value="vrijstaande woning">Vrijstaand</option>
              <option value="bungalow">Bungalow</option>
            </select>

            {/* Gemeente */}
            <select
              value={gemeenteFilter}
              onChange={(e) => { setGemeenteFilter(e.target.value); setSelectedCity(null); }}
              style={gemeenteFilter !== "alle" ? DROP_ACTIVE : DROP_STYLE}
            >
              <option value="alle">Alle gemeenten</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>

            <div className="flex-1" />
            <span className="bg-surface-sunken text-ink-muted text-[11px] rounded-lg py-[4px] px-[12px] shrink-0">
              {filteredGesloten.length} gesloten
            </span>
          </>
        ) : (
          <>
            {/* Stage pills */}
            <button
              onClick={() => setActiveStage(null)}
              className="py-[4px] px-[10px] rounded-lg text-[11px] font-semibold cursor-pointer shrink-0" style={{ border: "1px solid", borderColor: activeStage === null ? "var(--petrol)" : "var(--line)", background: activeStage === null ? "var(--petrol-tint)" : "var(--surface)", color: activeStage === null ? "var(--petrol)" : "var(--ink-muted)" }}
            >
              Alle
            </button>
            {Object.entries(stageCounts).map(([stage, count]) => (
              <button
                key={stage}
                onClick={() => setActiveStage(activeStage === stage ? null : stage)}
                className="py-[4px] px-[10px] rounded-lg text-[11px] font-semibold cursor-pointer shrink-0" style={{ border: "1px solid", borderColor: activeStage === stage ? STAGE_COLORS[stage] : "var(--line)", background: activeStage === stage ? (STAGE_COLORS[stage] ?? "var(--ink-muted)") + "18" : "var(--surface)", color: activeStage === stage ? STAGE_COLORS[stage] : "var(--ink-muted)" }}
              >
                <span className="inline-block w-[5px] h-[5px] rounded-full mr-[4px] align-middle" style={{ background: STAGE_COLORS[stage] ?? "var(--ink-muted)" }} />
                {stage.charAt(0).toUpperCase() + stage.slice(1)} ({count})
              </button>
            ))}
            <div className="flex-1" />
            <span className="bg-surface-sunken text-ink-muted text-[11px] rounded-lg py-[4px] px-[12px] shrink-0">
              {filteredDeals.length} objecten
            </span>
          </>
        )}
      </div>

      {/* MAIN SPLIT */}
      <div className="flex flex-1 overflow-hidden min-h-0">

        {/* LEFT — MAP 65% */}
        <div className="flex-[0_0_65%] relative overflow-hidden">
          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-surface-sunken">
              <span className="text-[13px] text-ink-muted">Laden…</span>
            </div>
          ) : (
            <MapView
              deals={showObjecten ? filteredDeals : []}
              stageColors={STAGE_COLORS}
              onSelectDeal={handleSelectDeal}
              onSelectCity={(city) => { setSelectedCity(city); setSelectedDeal(null); }}
              onHoverCity={setHoveredCity}
              selectedCity={selectedCity}
              hoveredCity={hoveredCity}
              cityAvg={showPrijzen ? cityAvgM2 : {}}
              cityCoords={showPrijzen ? cityCoords : {}}
            />
          )}

          {/* Empty state when prijzen active but no gesloten deals match */}
          {showPrijzen && !loading && filteredGesloten.length === 0 && (
            <div className="absolute top-[50%] left-[50%] [transform:translate(-50%,_-50%)] z-[999] bg-surface rounded-lg py-[18px] px-[28px] text-center pointer-events-none">
              <div className="text-[13px] font-semibold text-ink mb-[4px]">
                Geen gesloten transacties gevonden
              </div>
              <div className="text-[11px] text-ink-muted">voor deze filters</div>
            </div>
          )}

          {/* Deal detail overlay */}
          {selectedDeal && (
            <div className="absolute bottom-[20px] right-[20px] z-[1000] w-[264px] bg-surface rounded-lg overflow-hidden">
              <div className="bg-ink py-[10px] px-[14px] flex items-center justify-between">
                <span className="text-[12px] font-bold text-on-petrol overflow-hidden text-ellipsis whitespace-nowrap mr-[8px]">
                  {selectedDeal.address ?? "Object"}
                </span>
                <button onClick={() => setSelectedDeal(null)} className="bg-transparent border-0 text-ink-muted cursor-pointer text-[17px] leading-[1] p-0 shrink-0">×</button>
              </div>
              <div className="py-[12px] px-[14px]">
                {selectedDeal.city && <div className="text-[11px] text-ink-muted mb-[6px]">{selectedDeal.city}</div>}
                <div className="flex items-center gap-[6px] mb-[6px]">
                  <span className="w-[7px] h-[7px] rounded-full inline-block" style={{ background: STAGE_COLORS[selectedDeal.stage] ?? "var(--ink-muted)" }} />
                  <span className="text-[11px] font-semibold text-ink capitalize">{selectedDeal.stage}</span>
                </div>
                {dealPrice > 0 && (
                  <>
                    <div className="text-[16px] font-bold text-petrol mb-[3px]">{formatEuro(dealPrice)}</div>
                    {dealEurM2 > 0 && (
                      <div className="text-[10px] text-ink-muted mb-[10px]">
                        €{dealEurM2.toLocaleString("nl-NL")}/m²
                        {dealCityAvgM2 > 0 && (
                          <span className="ml-[3px] font-semibold" style={{ color: m2Diff > 0 ? "var(--risk)" : m2Diff < 0 ? "var(--done)" : "var(--ink-muted)" }}>
                            {m2Diff > 0 ? ` · +${m2DiffPct}% boven gem.` : m2Diff < 0 ? ` · ${Math.abs(m2DiffPct)}% onder gem.` : " · Gem."}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
                {(selectedDeal.has_buyer || selectedDeal.viewing_count > 0) && (
                  <div className="flex gap-[8px] text-[10px] text-ink-muted mb-[10px]">
                    {selectedDeal.has_buyer && <span>Koper</span>}
                    {selectedDeal.viewing_count > 0 && <span>{selectedDeal.viewing_count} bezichtiging{selectedDeal.viewing_count !== 1 ? "en" : ""}</span>}
                  </div>
                )}
                <a href={`/dashboard/${selectedDeal.id}`} className="block text-center bg-petrol text-on-petrol rounded-lg py-[7px] px-0 text-[11px] font-semibold no-underline">
                  Open deal →
                </a>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT — DATA PANEL 35% */}
        <div className="flex-[0_0_35%] border-l border-line bg-surface overflow-y-auto flex flex-col">

          {!showPrijzen ? (
            /* Prijsanalyse not active — invite user */
            <div className="flex-1 flex flex-col items-center justify-center p-[32px] text-center gap-[12px]">
              <span className="text-[36px]"></span>
              <div className="text-[15px] font-bold text-ink">Prijsanalyse</div>
              <div className="text-[12px] text-ink-muted leading-[1.6] max-w-[220px]">
                Activeer Prijsanalyse om per gemeente en woningtype te zien wat gesloten transacties gemiddeld opbrengen.
              </div>
              <button
                onClick={() => setActiveLayers((prev) => [...prev, "prijzen"])}
                className="mt-[4px] py-[10px] px-[20px] bg-done text-on-petrol border-0 rounded-lg text-[12px] font-semibold cursor-pointer"
              >
                Activeer Prijsanalyse
              </button>
            </div>
          ) : (
            <div className="p-[20px] flex-1">

              {/* Panel header */}
              <div className="mb-[14px]">
                <div className="text-[15px] font-bold text-ink tracking-[-0.3px]">{panelTitle}</div>
                <div className="text-[11px] text-ink-muted mt-[3px]">{panelSubtitle}</div>
                <div className="text-[10px] text-ink-muted italic mt-[1px]">Alleen gesloten transacties</div>
              </div>

              <div className="border-t border-line mb-[14px]" />

              {/* ── MODE A: type — city bars ─────────────────────────────── */}
              {mode === "type" && (
                loading ? (
                  <div className="text-[12px] text-ink-muted text-center py-[24px] px-0">Laden…</div>
                ) : cityData.length === 0 ? (
                  <div className="text-[12px] text-ink-muted text-center py-[24px] px-0">Geen gesloten transacties voor deze filters</div>
                ) : (
                  cityData.map((c) => {
                    const isSelected   = selectedCity === c.city;
                    const isHovered    = hoveredCity === c.city;
                    const isHighlighted = isSelected || isHovered;
                    return (
                      <div
                        key={c.city}
                        onMouseEnter={() => setHoveredCity(c.city)}
                        onMouseLeave={() => setHoveredCity(null)}
                        onClick={() => setSelectedCity(selectedCity === c.city ? null : c.city)}
                        className="mb-[12px] cursor-pointer transition-colors" style={{ opacity: selectedCity && !isHighlighted ? 0.4 : 1 }}
                      >
                        <div className="flex justify-between items-baseline mb-[4px]">
                          <span className="text-[13px]" style={{ fontWeight: isHighlighted ? 700 : 500, color: isHighlighted ? "var(--ink)" : "var(--ink)" }}>{c.city}</span>
                          <div className="text-right">
                            <span className="text-[13px] font-bold" style={{ color: getPrijsColor(c.avgM2) }}>{formatEuro(c.avgPrice)}</span>
                            <span className="text-[10px] text-ink-muted ml-[6px]">€{c.avgM2.toLocaleString("nl-NL")}/m²</span>
                          </div>
                        </div>
                        <div className="h-[8px] bg-surface-sunken rounded-sm overflow-hidden">
                          <div className="h-full rounded-sm transition-colors" style={{ width: `${(c.avgPrice / maxAvgPrice) * 100}%`, background: getPrijsColor(c.avgM2), opacity: isHighlighted ? 1 : 0.7 }} />
                        </div>
                        <div className="text-[10px] text-ink-muted mt-[2px]">{c.count} transactie{c.count !== 1 ? "s" : ""}</div>
                      </div>
                    );
                  })
                )
              )}

              {/* ── MODE B: gemeente — type bars ─────────────────────────── */}
              {mode === "gemeente" && (
                byType.length === 0 ? (
                  <div className="text-[12px] text-ink-muted text-center py-[24px] px-0">Geen data voor {gemeenteFilter}</div>
                ) : (
                  byType.map((t) => (
                    <div key={t.type} className="mb-[12px]">
                      <div className="flex justify-between items-baseline mb-[4px]">
                        <span className="text-[13px] font-medium text-ink capitalize">{t.type}</span>
                        <div className="text-right">
                          <span className="text-[13px] font-bold" style={{ color: getPrijsColor(t.avgM2) }}>{formatEuro(t.avgPrice)}</span>
                          <span className="text-[10px] text-ink-muted ml-[6px]">€{t.avgM2.toLocaleString("nl-NL")}/m²</span>
                        </div>
                      </div>
                      <div className="h-[8px] bg-surface-sunken rounded-sm overflow-hidden">
                        <div className="h-full rounded-sm opacity-[0.8]" style={{ width: `${(t.avgPrice / maxTypePrice) * 100}%`, background: getPrijsColor(t.avgM2) }} />
                      </div>
                      <div className="text-[10px] text-ink-muted mt-[2px]">{t.count} transactie{t.count !== 1 ? "s" : ""}</div>
                    </div>
                  ))
                )
              )}

              {/* ── MODE C: both — centered comparison ───────────────────── */}
              {mode === "both" && (
                !bothStats ? (
                  <div className="text-[12px] text-ink-muted text-center py-[24px] px-0">Geen data</div>
                ) : (
                  <div className="text-center pt-[12px]">
                    <div className="text-[28px] font-bold tracking-[-0.5px]" style={{ color: getPrijsColor(bothStats.avgM2) }}>
                      {formatEuro(bothStats.avgPrice)}
                    </div>
                    <div className="text-[14px] text-ink-muted mt-[4px]">
                      €{bothStats.avgM2.toLocaleString("nl-NL")}/m²
                    </div>
                    <div className="text-[11px] text-ink-muted mt-[4px]">
                      {bothStats.count} transactie{bothStats.count !== 1 ? "s" : ""}
                    </div>

                    <div className="border-t border-line mt-[20px] pt-[16px]">
                      <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.06em] mb-[10px]">
                        Vergelijking
                      </div>
                      <div className="flex justify-between items-center py-[8px] px-0 border-b border-line">
                        <span className="text-[12px] text-ink-muted">vs Zeeland gem. {typeFilter}</span>
                        <span className="text-[13px] font-bold" style={{ color: bothStats.diffPct > 0 ? "var(--risk)" : bothStats.diffPct < 0 ? "var(--done)" : "var(--ink-muted)" }}>
                          {bothStats.diffPct >= 0 ? `+${bothStats.diffPct}%` : `${bothStats.diffPct}%`}
                        </span>
                      </div>
                      {bothStats.zeelandAvg > 0 && (
                        <div className="flex justify-between items-center py-[8px] px-0">
                          <span className="text-[12px] text-ink-muted">Zeeland gem.</span>
                          <span className="text-[12px] font-semibold text-ink">{formatEuro(bothStats.zeelandAvg)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              {/* Zeeland gemiddelde — only in mode A */}
              {mode === "type" && zeelandGem > 0 && (
                <div className="border-t-2 border-dashed border-line pt-[12px] mt-[4px] flex justify-between items-center">
                  <span className="text-[12px] font-semibold text-ink-muted">Zeeland gemiddeld</span>
                  <span className="text-[13px] font-bold text-ink">{formatEuro(zeelandGem)}</span>
                </div>
              )}

              {/* Copy button */}
              {canCopy && (
                <button
                  onClick={handleCopy}
                  className="w-full mt-[20px] py-[10px] px-0 text-on-petrol border-0 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors" style={{ background: copied ? "var(--done)" : "var(--petrol)" }}
                >
                  {copied ? "✓ Gekopieerd naar klembord!" : "Kopieer voor verkoopgesprek"}
                </button>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
