"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const inp: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", border: "1px solid var(--line)",
  borderRadius: 10, padding: "12px 14px", fontSize: 15, color: "var(--ink)",
  outline: "none", fontFamily: "inherit",
  background: "var(--surface)", marginTop: 6,
};

const lbl: React.CSSProperties = {
  display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.4px",
};

export default function IncheckenPage() {
  const { dealId } = useParams<{ dealId: string }>();
  const [address, setAddress] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "", phone: "", email: "",
    budget: "Onbekend", interest_level: "neutraal",
    has_agent: false, has_mortgage: false,
  });

  useEffect(() => {
    supabase.from("deals").select("address, city").eq("id", dealId).single()
      .then(({ data }) => {
        if (data) setAddress([data.address, data.city].filter(Boolean).join(", "));
      });
  }, [dealId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSubmitting(true);
    await supabase.from("viewings_guests").insert({
      deal_id: dealId,
      name: form.name.trim(),
      phone: form.phone || null,
      email: form.email || null,
      budget: form.budget,
      interest_level: form.interest_level,
      has_agent: form.has_agent,
      has_mortgage: form.has_mortgage,
      source: "qr",
      event_date: new Date().toISOString().split("T")[0],
    });
    setSubmitting(false);
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="min-h-[100vh] bg-surface flex items-center justify-center p-[24px]">
        <div className="text-center max-w-[400px]">
          <div className="w-[72px] h-[72px] rounded-full bg-petrol flex items-center justify-center mt-0 mx-auto mb-[20px]">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--on-petrol)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
          </div>
          <div className="text-[24px] font-bold text-ink mb-[8px]">Bedankt voor je bezoek!</div>
          <div className="text-[15px] text-ink-muted mb-[6px]">{address}</div>
          <div className="text-[13px] text-ink-muted">De makelaar neemt binnenkort contact op.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100vh] bg-surface-sunken flex justify-center py-[32px] px-[16px]">
      <div className="w-full max-w-[480px]">
        {/* Logo */}
        <div className="text-center mb-[24px]">
          <img src="/logo.png" width={48} height={48} alt="Logo" className="rounded-lg" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
        </div>

        <div className="bg-surface border border-line rounded-lg py-[28px] px-[24px]">
          <h1 className="text-[22px] font-bold text-ink mt-0 mx-0 mb-[6px] text-center">
            {address ? `Welkom bij ${address}` : "Welkom!"}
          </h1>
          <p className="text-[13px] text-ink-muted text-center mt-0 mx-0 mb-[24px]">
            Vul je gegevens in om in te checken
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col gap-[16px]">
            <div>
              <label style={lbl}>Naam *</label>
              <input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Voor- en achternaam" style={inp} />
            </div>
            <div>
              <label style={lbl}>Telefoonnummer</label>
              <input type="tel" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="+31 6 12 34 56 78" style={inp} />
            </div>
            <div>
              <label style={lbl}>E-mailadres</label>
              <input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="naam@email.nl" style={inp} />
            </div>
            <div>
              <label style={lbl}>Budget</label>
              <select value={form.budget} onChange={e => setForm({...form, budget: e.target.value})} style={inp}>
                {["< €300k","€300-400k","€400-500k","€500-700k","> €700k","Onbekend"].map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Interesse in deze woning</label>
              <select value={form.interest_level} onChange={e => setForm({...form, interest_level: e.target.value})} style={inp}>
                <option value="zeer_geinteresseerd">Zeer geïnteresseerd</option>
                <option value="geinteresseerd">Geïnteresseerd</option>
                <option value="neutraal">Neutraal</option>
                <option value="niet_geinteresseerd">Niet geïnteresseerd</option>
              </select>
            </div>
            <div className="flex flex-col gap-[12px]">
              <label className="flex items-center gap-[10px] text-[14px] text-ink cursor-pointer">
                <input type="checkbox" checked={form.has_agent} onChange={e => setForm({...form, has_agent: e.target.checked})} className="w-[16px] h-[16px]" />
                Ik heb al een aankoopmakelaar
              </label>
              <label className="flex items-center gap-[10px] text-[14px] text-ink cursor-pointer">
                <input type="checkbox" checked={form.has_mortgage} onChange={e => setForm({...form, has_mortgage: e.target.checked})} className="w-[16px] h-[16px]" />
                Mijn hypotheek is al geregeld
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting || !form.name.trim()}
              className="bg-petrol text-on-petrol border-0 rounded-lg p-[14px] text-[15px] font-bold mt-[4px]" style={{ cursor: submitting || !form.name.trim() ? "default" : "pointer", opacity: submitting || !form.name.trim() ? 0.6 : 1 }}
            >
              {submitting ? "Inchecken..." : "Inchecken"}
            </button>
          </form>
        </div>

        <p className="text-[11px] text-ink-muted text-center mt-[16px]">
          Je gegevens worden alleen gebruikt door de makelaar
        </p>
      </div>
    </div>
  );
}
