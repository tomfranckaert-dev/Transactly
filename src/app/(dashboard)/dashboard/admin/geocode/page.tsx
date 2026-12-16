"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface Deal {
  id: string;
  address: string | null;
  city: string | null;
  postcode: string | null;
}

interface LogLine {
  text: string;
  ok: boolean;
}

async function nominatim(address: string, city: string): Promise<{ lat: number; lng: number } | null> {
  const q = encodeURIComponent(`${address} ${city} Nederland`);
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&countrycodes=nl`,
    { headers: { "User-Agent": "Transactly/1.0" } }
  );
  const data = await res.json();
  if (!data.length) return null;
  return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export default function GeocodePage() {
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState(0);
  const [log, setLog] = useState<LogLine[]>([]);

  function addLog(text: string, ok: boolean) {
    setLog((prev) => [...prev, { text, ok }]);
  }

  async function start() {
    setRunning(true);
    setDone(false);
    setCurrent(0);
    setLog([]);

    const supabase = createClient();

    const { data: deals, error } = await supabase
      .from("deals")
      .select("id, address, city, postcode")
      .is("lat", null);

    if (error) {
      addLog(`Fout bij ophalen deals: ${error.message}`, false);
      setRunning(false);
      return;
    }

    const todo = (deals as Deal[]).filter((d) => d.address && d.city);
    setTotal(todo.length);
    addLog(`${todo.length} deals te geocoden…`, true);

    let count = 0;
    for (const deal of todo) {
      const coords = await nominatim(deal.address!, deal.city!);
      if (coords) {
        await supabase
          .from("deals")
          .update({ lat: coords.lat, lng: coords.lng })
          .eq("id", deal.id);
        count++;
        addLog(`Gevonden: ${deal.address}, ${deal.city} → ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`, true);
      } else {
        addLog(`Niet gevonden: ${deal.address}, ${deal.city}`, false);
      }
      setCurrent((n) => n + 1);
      await sleep(1100);
    }

    addLog(`\nKlaar — ${count}/${todo.length} deals geocoded`, true);
    setRunning(false);
    setDone(true);
  }

  const pct = total > 0 ? Math.round((current / total) * 100) : 0;

  return (
    <div className="flex-1 bg-surface-sunken flex items-start justify-center py-[48px] px-[24px]">
      <div className="bg-surface border border-line rounded-lg p-[32px] w-full max-w-[640px]">

        <div className="text-[11px] font-bold text-ink-muted uppercase tracking-[0.1em] mb-[8px]">Admin</div>
        <h1 className="text-[22px] font-bold text-ink mt-0 mx-0 mb-[6px]">Geocoding</h1>
        <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[24px] leading-[1.6]">
          Haalt coördinaten op voor alle deals zonder lat/lng via Nominatim (OpenStreetMap). Max 1 request per seconde.
        </p>

        {/* Progress bar */}
        {(running || done) && total > 0 && (
          <div className="mb-[20px]">
            <div className="flex justify-between items-center mb-[6px]">
              <span className="text-[13px] font-semibold text-ink">
                {current}/{total} geocoded
              </span>
              <span className="text-[12px] text-ink-muted">{pct}%</span>
            </div>
            <div className="bg-surface-sunken rounded-md h-[8px] overflow-hidden">
              <div className="h-[8px] rounded-md transition-colors" style={{ width: `${pct}%`, background: done ? "var(--done)" : "var(--petrol)" }} />
            </div>
          </div>
        )}

        {/* Start button */}
        <button
          onClick={start}
          disabled={running}
          className="text-on-petrol border-0 rounded-lg py-[10px] px-[24px] text-[13px] font-semibold mb-[20px]" style={{ background: running ? "var(--ink-muted)" : done ? "var(--done)" : "var(--petrol)", cursor: running ? "not-allowed" : "pointer" }}
        >
          {running ? `Bezig… ${current}/${total}` : done ? "Opnieuw starten" : "Start Geocoding"}
        </button>

        {/* Log output */}
        {log.length > 0 && (
          <div className="bg-ink rounded-lg p-[16px] max-h-[360px] overflow-y-auto font-mono">
            {log.map((line, i) => (
              <div key={i} className="text-[12px] leading-[1.8] whitespace-pre-wrap" style={{ color: line.ok ? "var(--done)" : "var(--risk)" }}>
                {line.text}
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
