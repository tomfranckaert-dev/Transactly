"use client";

import { useEffect } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip, useMap, Circle } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { DealPin } from "./page";

function formatEuro(v: number) {
  return "€ " + Math.round(v).toLocaleString("nl-NL");
}

function priceColor(eurPerM2: number): string {
  if (eurPerM2 < 2000) return "var(--done)";
  if (eurPerM2 < 2500) return "var(--deadline)";
  if (eurPerM2 < 3000) return "var(--deadline)";
  return "var(--risk)";
}

function FitBounds({ deals }: { deals: DealPin[] }) {
  const map = useMap();
  useEffect(() => {
    if (deals.length === 0) return;
    if (deals.length === 1) {
      map.setView([deals[0].lat, deals[0].lng], 13);
      return;
    }
    const lats = deals.map((d) => d.lat);
    const lngs = deals.map((d) => d.lng);
    map.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [40, 40] }
    );
  }, [deals, map]);
  return null;
}

interface MapViewProps {
  deals: DealPin[];
  stageColors: Record<string, string>;
  onSelectDeal: (deal: DealPin) => void;
  onSelectCity: (city: string) => void;
  onHoverCity: (city: string | null) => void;
  selectedCity: string | null;
  hoveredCity: string | null;
  cityAvg: Record<string, number>;
  cityCoords: Record<string, { lat: number; lng: number }>;
}

const PRICE_LABEL_CSS = `
  .price-label {
    background: rgba(15,23,42,0.85) !important;
    border: none !important;
    border-radius: 6px !important;
    color: white !important;
    padding: 4px 8px !important;
    box-shadow: none !important;
  }
  .price-label::before { display: none !important; }
`;

export default function MapView({
  deals, stageColors, onSelectDeal, onSelectCity, onHoverCity,
  selectedCity, hoveredCity, cityAvg, cityCoords,
}: MapViewProps) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PRICE_LABEL_CSS }} />
      <MapContainer
        center={[52.3, 5.3]}
        zoom={8}
        style={{ width: "100%", height: "100%" }}
        zoomControl={true}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        <FitBounds deals={deals} />

        {/* City price circles — always shown when data exists */}
        {Object.entries(cityAvg).map(([city, avg]) => {
          const coords = cityCoords[city];
          if (!coords) return null;
          const color = priceColor(avg);
          const isHighlighted = city === selectedCity || city === hoveredCity;
          return (
            <Circle
              key={`price-${city}`}
              center={[coords.lat, coords.lng]}
              radius={3000}
              pathOptions={{
                fillColor: color,
                fillOpacity: isHighlighted ? 0.5 : 0.2,
                color: color,
                weight: isHighlighted ? 3 : 1,
              }}
              eventHandlers={{
                click: () => onSelectCity(city),
                mouseover: () => onHoverCity(city),
                mouseout: () => onHoverCity(null),
              }}
            >
              <Tooltip permanent direction="center" className="price-label">
                <div className="text-[11px] font-bold text-center leading-[1.3]">
                  {city}<br />
                  €{Math.round(avg).toLocaleString("nl-NL")}/m²
                </div>
              </Tooltip>
            </Circle>
          );
        })}

        {/* Object markers */}
        {deals.map((deal) => {
          const color = stageColors[deal.stage] ?? "var(--ink-muted)";
          const price = deal.agreed_price ?? deal.asking_price;
          const isInSelectedCity = selectedCity ? deal.city === selectedCity : true;
          return (
            <CircleMarker
              key={deal.id}
              center={[deal.lat, deal.lng]}
              radius={9}
              pathOptions={{
                fillColor: color,
                fillOpacity: isInSelectedCity ? 0.9 : 0.35,
                color: "var(--on-petrol)",
                weight: 2,
              }}
              eventHandlers={{ click: () => onSelectDeal(deal) }}
            >
              <Popup>
                <div className="min-w-[152px]">
                  <div className="text-[13px] font-bold text-ink mb-[4px]">
                    {deal.address ?? "—"}
                  </div>
                  {deal.city && <div className="text-[11px] text-ink-muted mb-[6px]">{deal.city}</div>}
                  <div className="flex items-center gap-[6px] mb-[4px]">
                    <span className="w-[7px] h-[7px] rounded-full inline-block" style={{ background: color }} />
                    <span className="text-[11px] font-semibold text-ink capitalize">{deal.stage}</span>
                  </div>
                  {price != null && (
                    <div className="text-[13px] font-bold text-petrol">{formatEuro(price)}</div>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </>
  );
}
