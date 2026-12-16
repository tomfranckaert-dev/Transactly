"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { RealworksProperty } from "@/lib/realworks";
import type { AddressDetails, AddressSuggestion } from "@/lib/address";
import { newDealEmail } from "@/lib/email-templates";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Buyer {
  name: string;
  email: string;
  phone: string;
  partnerName?: string;
  partnerEmail?: string;
  partnerPhone?: string;
}

interface DealData {
  agreed_price: string;
  transfer_date: string;
  notary: string;
  stage: string;
}

const STAGES = ["lead","bezichtiging","bod","koopakte","voorwaarden","financiering","overdracht","gesloten"];

const MOCK_BUYERS: Buyer[] = [
  { name: "Thomas van der Berg", email: "t.vanderberg@gmail.com",  phone: "+31 6 11 22 33 44" },
  { name: "Lisa Bakker",         email: "l.bakker@ziggo.nl",        phone: "+31 6 55 66 77 88" },
  { name: "Erik & Nina Smit",    email: "smit.family@gmail.com",    phone: "+31 6 99 88 77 66" },
  { name: "David Cohen",         email: "d.cohen@xs4all.nl",        phone: "+31 6 44 33 22 11" },
];

// ─── Styles ──────────────────────────────────────────────────────────────────

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", border: "1px solid var(--line)",
  borderRadius: "8px", padding: "10px 14px", fontSize: "14px", color: "var(--ink)",
  outline: "none", fontFamily: "inherit", background: "var(--surface)",
};
const labelSt: React.CSSProperties = {
  display: "block", fontSize: "11px", fontWeight: 600, color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.3px", marginBottom: "6px",
};

// ─── Sub-components ──────────────────────────────────────────────────────────

function ProgressDots({ step }: { step: number }) {
  const LABELS = ["Woning zoeken", "Verkoper", "Koper", "Dealgegevens"];
  return (
    <div className="mb-[32px]">
      <div className="flex items-start justify-center">
        {LABELS.map((label, i) => (
          <div key={i} className="flex items-start" style={{ flex: i < LABELS.length - 1 ? 1 : 0 }}>
            <div className="flex flex-col items-center">
              <div className="w-[32px] h-[32px] rounded-full flex items-center justify-center text-[13px] font-semibold shrink-0 transition-colors" style={{ background: i <= step ? "var(--petrol)" : "transparent", color: i <= step ? "var(--on-petrol)" : "var(--ink-muted)", border: i <= step ? "none" : "1.5px solid var(--line)" }}>
                {i < step ? (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--on-petrol)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
                ) : i + 1}
              </div>
              <span className="text-[11px] mt-[6px] whitespace-nowrap" style={{ color: i === step ? "var(--petrol)" : "var(--ink-muted)", fontWeight: i === step ? 600 : 400 }}>
                {label}
              </span>
            </div>
            {i < LABELS.length - 1 && (
              <div className="flex-1 h-[1.5px] mt-[16px] transition-colors" style={{ background: i < step ? "var(--petrol)" : "var(--line)" }} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function FocusInput({ style, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  const [focused, setFocused] = useState(false);
  return (
    <input
      {...props}
      style={{ ...inputBase, ...style, borderColor: focused ? "var(--petrol)" : "var(--line)", boxShadow: focused ? "0 0 0 3px var(--petrol-tint)" : "none" }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  );
}

// ─── Step 1 ──────────────────────────────────────────────────────────────────

const PROPERTY_TYPES = [
  "tussenwoning", "hoekwoning", "twee-onder-een-kapwoning", "vrijstaande woning",
  "eengezinswoning", "appartement", "bovenwoning", "benedenwoning", "overig",
];

function emptyProperty(a: AddressDetails): RealworksProperty {
  return {
    id: a.id, address: a.address, postcode: a.postcode, city: a.city,
    type: "", surface: 0, rooms: 0, asking_price: 0,
    owner_name: "", owner_email: "", owner_phone: "",
    lat: a.lat, lng: a.lng, source: "pdok",
  };
}

function Step1({ selected, onSelect }: { selected: RealworksProperty | null; onSelect: (p: RealworksProperty | null) => void }) {
  const [query, setQuery] = useState(selected ? `${selected.address}, ${selected.postcode} ${selected.city}` : "");
  const [results, setResults] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const lastQuery = useRef("");

  const search = useCallback(async (q: string) => {
    const clean = q.trim();
    if (clean.length < 2) { setResults([]); setOpen(false); return; }
    lastQuery.current = clean;
    setLoading(true);
    setServiceError(null);
    try {
      const res = await fetch(`/api/address/suggest?q=${encodeURIComponent(clean)}`);
      const json = (await res.json()) as { suggestions?: AddressSuggestion[]; error?: string };
      if (lastQuery.current !== clean) return; // a newer search is running
      setResults(json.suggestions ?? []);
      if (json.error) setServiceError(json.error);
    } catch {
      setResults([]);
      setServiceError("Adresservice niet bereikbaar");
    } finally {
      setLoading(false);
      setOpen(true);
    }
  }, []);

  useEffect(() => {
    if (selected && query === `${selected.address}, ${selected.postcode} ${selected.city}`) return;
    const t = setTimeout(() => search(query), 300);
    return () => clearTimeout(t);
  }, [query, search, selected]);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  async function pick(s: AddressSuggestion) {
    setOpen(false);
    setLookupBusy(true);
    setServiceError(null);
    try {
      const res = await fetch(`/api/address/lookup?id=${encodeURIComponent(s.id)}`);
      const json = (await res.json()) as { address?: AddressDetails; error?: string };
      if (!res.ok || !json.address) { setServiceError(json.error ?? "Adres kon niet worden opgehaald"); return; }
      const p = emptyProperty(json.address);
      setQuery(`${p.address}, ${p.postcode} ${p.city}`);
      onSelect(p);
    } catch {
      setServiceError("Adres kon niet worden opgehaald");
    } finally {
      setLookupBusy(false);
    }
  }

  const update = (patch: Partial<RealworksProperty>) => { if (selected) onSelect({ ...selected, ...patch }); };
  const num = (v: string) => { const n = parseInt(v.replace(/[^0-9]/g, ""), 10); return Number.isFinite(n) ? n : 0; };

  return (
    <div>
      <h2 className="text-[20px] font-bold text-ink mt-0 mx-0 mb-[6px]">Welke woning?</h2>
      <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[24px]">Zoek op straat en huisnummer of postcode. Adressen komen uit de officiële Basisregistratie Adressen (BAG).</p>

      <div ref={ref} className="relative mb-[16px]">
        <div className="relative">
          <svg className="absolute left-[14px] top-[50%] [transform:translateY(-50%)] text-ink-muted" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); if (selected) onSelect(null); }}
            placeholder="Bijv. Godsplein 4 Hulst of 4561 AA 12"
            aria-label="Zoek adres"
            autoComplete="off"
            className="pl-[42px] text-[14px] rounded-lg pt-[12px] pr-[16px] pb-[12px]" style={{ ...inputBase }}
          />
        </div>

        {open && (
          <div role="listbox" className="absolute top-[calc(100%_+_6px)] left-0 right-0 bg-surface border border-line rounded-lg z-[50] overflow-hidden">
            {loading ? (
              <div className="py-[14px] px-[16px] text-[13px] text-ink-muted">Zoeken…</div>
            ) : serviceError ? (
              <div className="py-[14px] px-[16px] text-[13px] text-risk">{serviceError}. Probeer het zo opnieuw.</div>
            ) : results.length === 0 ? (
              <div className="py-[14px] px-[16px] text-[13px] text-ink-muted">Geen adres gevonden. Voeg een huisnummer of plaats toe.</div>
            ) : results.map((s, i) => (
              <button key={s.id} type="button" role="option" aria-selected={false} onClick={() => pick(s)}
                className="w-full text-left block py-[12px] px-[16px] bg-transparent border-0 cursor-pointer text-[14px] text-ink" style={{ borderTop: i > 0 ? "1px solid var(--line)" : "none" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-sunken)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {lookupBusy && <div className="text-[13px] text-ink-muted mb-[12px]">Adres ophalen…</div>}
      {!open && serviceError && !lookupBusy && <div className="text-[13px] text-risk mb-[12px]">{serviceError}</div>}

      {selected && (
        <div className="relative border border-line rounded-lg py-[16px] px-[20px] bg-surface">
          <span className="absolute top-[12px] right-[14px] text-[10px] font-semibold text-done bg-done-tint border border-done-tint rounded-lg py-[2px] px-[8px]">
            Adres uit de BAG
          </span>
          <div className="text-[15px] font-bold text-ink">{selected.address}</div>
          <div className="text-[13px] text-ink-muted mb-[14px]">{selected.postcode} {selected.city}</div>
          <div className="grid grid-cols-[repeat(auto-fit,_minmax(130px,_1fr))] gap-[12px]">
            <label>
              <span style={labelSt}>Type woning</span>
              <select value={selected.type} onChange={(e) => update({ type: e.target.value })} className="py-[9px] px-[10px]" style={{ ...inputBase }}>
                <option value="">Kies…</option>
                {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label>
              <span style={labelSt}>Woonopp. (m²)</span>
              <FocusInput inputMode="numeric" value={selected.surface ? String(selected.surface) : ""} onChange={(e) => update({ surface: num(e.target.value) })} placeholder="bijv. 120" />
            </label>
            <label>
              <span style={labelSt}>Kamers</span>
              <FocusInput inputMode="numeric" value={selected.rooms ? String(selected.rooms) : ""} onChange={(e) => update({ rooms: num(e.target.value) })} placeholder="bijv. 5" />
            </label>
            <label>
              <span style={labelSt}>Vraagprijs (€)</span>
              <FocusInput inputMode="numeric" value={selected.asking_price ? selected.asking_price.toLocaleString("nl-NL") : ""} onChange={(e) => update({ asking_price: num(e.target.value) })} placeholder="bijv. 395.000" />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Step 2 ──────────────────────────────────────────────────────────────────

function Step2({ property, confirmed, onConfirm }: { property: RealworksProperty; confirmed: boolean; onConfirm: (s: { name: string; email: string; phone: string }) => void }) {
  const [name, setName]   = useState(property.owner_name);
  const [email, setEmail] = useState(property.owner_email);
  const [phone, setPhone] = useState(property.owner_phone);
  const [editing, setEditing] = useState<string | null>(property.owner_name ? null : "name");

  const rows = [
    { key: "phone", icon: "", label: "Telefoon", value: phone, set: setPhone },
    { key: "email", icon: "",  label: "E-mail",   value: email, set: setEmail },
    { key: "addr",  icon: "", label: "Adres",    value: `${property.address}, ${property.city}`, set: () => {} },
  ];

  return (
    <div>
      <h2 className="text-[20px] font-bold text-ink mt-0 mx-0 mb-[6px]">Verkoper bevestigen</h2>
      <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[24px]">{property.owner_name ? "Controleer de gegevens van de verkoper" : "Vul de gegevens van de verkoper in"}</p>

      {/* Avatar + name */}
      <div className="flex items-center gap-[14px] mb-[20px]">
        <div className="w-[48px] h-[48px] rounded-full bg-petrol flex items-center justify-center text-on-petrol text-[20px] font-bold shrink-0">
          {(name.charAt(0) || "?").toUpperCase()}
        </div>
        {editing === "name" ? (
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setEditing(null)}
            className="text-[18px] font-bold border border-petrol" style={{ ...inputBase }} />
        ) : (
          <div className="flex items-center gap-[8px]">
            <span className="text-[18px] font-bold" style={{ color: name ? "var(--ink)" : "var(--ink-muted)" }}>{name || "Naam verkoper"}</span>
            <button type="button" onClick={() => setEditing("name")} className="bg-transparent border-0 cursor-pointer text-ink-muted p-[4px]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
            </button>
          </div>
        )}
      </div>

      {/* Info rows */}
      <div className="flex flex-col gap-[8px] mb-[24px]">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-[12px] border border-line rounded-lg py-[10px] px-[14px] bg-surface">
            <span className="text-[16px]">{row.icon}</span>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] text-ink-muted uppercase tracking-[0.3px]">{row.label}</div>
              {editing === row.key && row.key !== "addr" ? (
                <input autoFocus value={row.value} onChange={(e) => row.set(e.target.value)} onBlur={() => setEditing(null)}
                  className="py-[2px] px-0 border-0 border-b border-petrol rounded-none text-[13px]" style={{ ...inputBase }} />
              ) : (
                <div className="text-[13px] text-ink font-medium overflow-hidden text-ellipsis whitespace-nowrap">{row.value}</div>
              )}
            </div>
            {row.key !== "addr" && (
              <button type="button" onClick={() => setEditing(row.key)} className="bg-transparent border-0 cursor-pointer text-ink-muted p-[4px] shrink-0">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Confirm button */}
      <button type="button" onClick={() => onConfirm({ name, email, phone })}
        className="w-full p-[12px] rounded-lg text-[14px] font-semibold cursor-pointer transition-colors" style={{ background: confirmed ? "var(--petrol-tint)" : "var(--surface-sunken)", border: `1.5px solid ${confirmed ? "var(--petrol)" : "var(--line)"}`, color: confirmed ? "var(--petrol)" : "var(--ink-muted)" }}>
        {confirmed ? "Verkoper bevestigd" : "Bevestig verkopersgegevens"}
      </button>
    </div>
  );
}

// ─── Step 3 ──────────────────────────────────────────────────────────────────

function Step3({ buyer, onBuyer }: { buyer: Buyer | null; onBuyer: (b: Buyer) => void }) {
  const [tab, setTab] = useState<"search" | "new">("new");
  const [query, setQuery] = useState("");
  const [name, setName]           = useState(buyer?.name ?? "");
  const [phone, setPhone]         = useState(buyer?.phone ?? "");
  const [email, setEmail]         = useState(buyer?.email ?? "");
  const [partnerName, setPartnerName]   = useState(buyer?.partnerName ?? "");
  const [partnerPhone, setPartnerPhone] = useState(buyer?.partnerPhone ?? "");
  const [partnerEmail, setPartnerEmail] = useState(buyer?.partnerEmail ?? "");

  const filtered = MOCK_BUYERS.filter((b) =>
    b.name.toLowerCase().includes(query.toLowerCase()) ||
    b.email.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (tab === "new" && (name || phone || email)) onBuyer({ name, email, phone, partnerName, partnerPhone, partnerEmail });
  }, [name, phone, email, partnerName, partnerPhone, partnerEmail, tab]);

  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: "10px", fontSize: 13, fontWeight: active ? 600 : 400,
    color: active ? "var(--petrol)" : "var(--ink-muted)", background: "none", border: "none",
    borderBottom: `2px solid ${active ? "var(--petrol)" : "var(--line)"}`,
    cursor: "pointer", fontFamily: "inherit", transition: "all 0.15s",
  });

  return (
    <div>
      <h2 className="text-[20px] font-bold text-ink mt-0 mx-0 mb-[6px]">Koper toevoegen</h2>
      <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[20px]">Zoek een bestaand contact of voeg een nieuwe koper toe.</p>

      <div className="flex border-b border-line mb-[20px]">
        <button type="button" style={tabStyle(tab === "search")} onClick={() => setTab("search")}>Zoek bestaand contact</button>
        <button type="button" style={tabStyle(tab === "new")} onClick={() => setTab("new")}>Nieuwe koper</button>
      </div>

      {tab === "search" && (
        <div>
          <div className="relative mb-[12px]">
            <svg className="absolute left-[14px] top-[50%] [transform:translateY(-50%)] text-ink-muted" width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Zoek op naam of e-mail…"
              className="pl-[40px]" style={{ ...inputBase }} />
          </div>
          <div className="border border-line rounded-lg overflow-hidden">
            {filtered.map((b, i) => (
              <button key={b.email} type="button" onClick={() => onBuyer(b)}
                className="w-full text-left flex justify-between items-center py-[12px] px-[16px] border-0 cursor-pointer" style={{ background: buyer?.email === b.email ? "var(--petrol-tint)" : "none", borderTop: i > 0 ? "1px solid var(--line)" : "none" }}
                onMouseEnter={(e) => { if (buyer?.email !== b.email) e.currentTarget.style.background = "var(--surface-sunken)"; }}
                onMouseLeave={(e) => { if (buyer?.email !== b.email) e.currentTarget.style.background = "none"; }}
              >
                <div>
                  <div className="text-[13px] font-semibold text-ink">{b.name}</div>
                  <div className="text-[12px] text-ink-muted mt-[2px]">{b.email}</div>
                </div>
                {buyer?.email === b.email && (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--petrol)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "new" && (
        <div className="flex flex-col gap-[14px]">
          <div><label style={labelSt}>Volledige naam</label><FocusInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Voor- en achternaam" /></div>
          <div><label style={labelSt}>Telefoonnummer</label><FocusInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+31 6 12 34 56 78" /></div>
          <div><label style={labelSt}>E-mailadres</label><FocusInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="koper@email.nl" /></div>

          <div className="mt-[16px] pt-[16px] border-t border-line">
            <div className="text-[11px] font-semibold text-ink-muted tracking-[0.3px] uppercase mb-[12px]">
              Partner (optioneel)
            </div>
            <div className="flex flex-col gap-[14px]">
              <div><label style={labelSt}>Naam partner</label><FocusInput value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="Voor- en achternaam" /></div>
              <div><label style={labelSt}>Telefoon partner</label><FocusInput value={partnerPhone} onChange={(e) => setPartnerPhone(e.target.value)} placeholder="+31 6 12 34 56 78" /></div>
              <div><label style={labelSt}>E-mail partner</label><FocusInput type="email" value={partnerEmail} onChange={(e) => setPartnerEmail(e.target.value)} placeholder="partner@email.nl" /></div>
            </div>
            <div className="text-[11px] text-ink-muted mt-[10px]">
              Bijv. bij aankoop door twee personen samen
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Step 4 ──────────────────────────────────────────────────────────────────

function Step4({ property, seller, buyer, data, onChange }: {
  property: RealworksProperty; seller: Buyer; buyer: Buyer;
  data: DealData; onChange: (d: DealData) => void;
}) {
  function set(field: keyof DealData, value: string) {
    onChange({ ...data, [field]: value });
  }

  return (
    <div>
      <h2 className="text-[20px] font-bold text-ink mt-0 mx-0 mb-[6px]">Dealgegevens</h2>
      <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[24px]">Vul de prijs, datum en notaris in.</p>

      <div className="flex flex-col gap-[16px] mb-[20px]">
        {/* Price */}
        <div>
          <label style={labelSt}>Overeengekomen prijs</label>
          <div className="flex">
            <div className="bg-surface-sunken border border-line border-r-0 rounded-lg py-[10px] px-[14px] text-[14px] text-ink-muted font-semibold">€</div>
            <FocusInput
              type="text"
              value={data.agreed_price ? parseInt(data.agreed_price).toLocaleString("nl-NL") : ""}
              onChange={(e) => {
                const raw = e.target.value.replace(/\./g, "").replace(/[^\d]/g, "");
                set("agreed_price", raw);
              }}
              placeholder="Bijv. 875.000"
              style={{ borderRadius: "0 8px 8px 0" }}
            />
          </div>
        </div>

        <div><label style={labelSt}>Overdrachtsdatum</label><FocusInput type="date" value={data.transfer_date} onChange={(e) => set("transfer_date", e.target.value)} /></div>

        <div><label style={labelSt}>Notaris</label><FocusInput value={data.notary} onChange={(e) => set("notary", e.target.value)} placeholder="Bijv. Smit & Partners Notarissen" /></div>

        <div>
          <label style={labelSt}>Fase</label>
          <select value={data.stage} onChange={(e) => set("stage", e.target.value)}
            style={{ ...inputBase, fontFamily: "inherit" }}>
            {STAGES.map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      {/* Summary */}
      <div className="bg-petrol-tint border border-line rounded-lg py-[14px] px-[16px]">
        <div className="text-[11px] font-semibold text-petrol uppercase tracking-[0.3px] mb-[10px]">Deal samenvatting</div>
        <div className="grid grid-cols-[1fr_1fr] gap-[6px_16px]">
          {[
            { label: "Adres",    value: `${property.address}, ${property.city}` },
            { label: "Verkoper", value: seller.name },
            { label: "Koper",    value: buyer.name },
            { label: "Prijs",    value: data.agreed_price ? `€ ${parseInt(data.agreed_price).toLocaleString("nl-NL")}` : "—" },
          ].map((item) => (
            <div key={item.label}>
              <div className="text-[10px] text-ink-muted mb-[1px]">{item.label}</div>
              <div className="text-[13px] font-semibold text-ink overflow-hidden text-ellipsis whitespace-nowrap">{item.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main page ───────────────────────────────────────────────────────────────

export default function NewDealPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [property, setProperty]       = useState<RealworksProperty | null>(null);
  const [seller, setSeller]           = useState<Buyer | null>(null);
  const [sellerConfirmed, setSellerConfirmed] = useState(false);
  const [buyer, setBuyer]             = useState<Buyer | null>(null);
  const [dealData, setDealData]       = useState<DealData>({ agreed_price: "", transfer_date: "", notary: "", stage: "lead" });
  const [submitting, setSubmitting]   = useState(false);
  const [error, setError]             = useState<string | null>(null);

  // Pre-fill agreed_price when property selected
  useEffect(() => {
    if (property) {
      setSeller({ name: property.owner_name, email: property.owner_email, phone: property.owner_phone });
      setDealData((d) => ({ ...d, agreed_price: property.asking_price ? property.asking_price.toString() : d.agreed_price }));
    }
  }, [property]);

  const canNext = [
    !!property,
    sellerConfirmed,
    !!buyer?.name,
    true,
  ][step];

  async function handleSubmit() {
    if (!property || !seller || !buyer) return;
    setSubmitting(true);
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push("/login"); return; }

    const { data: sellerContact, error: e1 } = await supabase.from("contacts")
      .insert({ owner_id: user.id, name: seller.name, email: seller.email || null, phone: seller.phone || null })
      .select().single();
    if (e1) { setError(`Contact (verkoper): ${e1.message}`); setSubmitting(false); return; }

    const { data: buyerContact, error: e2 } = await supabase.from("contacts")
      .insert({ owner_id: user.id, name: buyer.name, email: buyer.email || null, phone: buyer.phone || null, partner_name: buyer.partnerName || null, partner_email: buyer.partnerEmail || null, partner_phone: buyer.partnerPhone || null })
      .select().single();
    if (e2) { setError(`Contact (koper): ${e2.message}`); setSubmitting(false); return; }

    const { error: e3 } = await supabase.from("deals").insert({
      owner_id: user.id,
      title: `${property.address}, ${property.city}`,
      stage: dealData.stage,
      address: property.address,
      city: property.city,
      postcode: property.postcode,
      property_type: property.type,
      surface: property.surface || null,
      rooms: property.rooms || null,
      asking_price: property.asking_price || null,
      lat: property.lat ?? null,
      lng: property.lng ?? null,
      agreed_price: dealData.agreed_price ? parseFloat(dealData.agreed_price) : null,
      transfer_date: dealData.transfer_date || null,
      notary_name: dealData.notary || null,
      seller_id: sellerContact.id,
      buyer_id: buyerContact.id,
      contact_name: buyer.name,
    });
    if (e3) { setError(`Deal: ${e3.message}`); setSubmitting(false); return; }
    const agentName = user.email?.split("@")[0] ?? "Makelaar";
    const address = `${property.address}, ${property.city}`;
    fetch("/api/send-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: user.email, subject: `Nieuwe deal: ${address}`, html: newDealEmail(agentName, address) }),
    }).catch(() => {});
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] gap-[12px] shrink-0">
        <Link href="/dashboard" style={{ color: "var(--ink-muted)", textDecoration: "none", display: "flex" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="15,18 9,12 15,6" /></svg>
        </Link>
        <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Nieuwe transactie</span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[32px] px-[24px]">
        <div className="max-w-[640px] my-0 mx-auto bg-surface border border-line rounded-lg py-[28px] px-[32px]">

          <ProgressDots step={step} />

          {error && (
            <div className="bg-risk-tint border border-risk-tint rounded-lg py-[10px] px-[12px] text-[13px] text-risk mb-[20px]">
              {error}
            </div>
          )}

          {step === 0 && <Step1 selected={property} onSelect={setProperty} />}
          {step === 1 && property && (
            <Step2
              property={property}
              confirmed={sellerConfirmed}
              onConfirm={(s) => { if (!s.name.trim()) return; setSeller(s); setSellerConfirmed(true); }}
            />
          )}
          {step === 2 && <Step3 buyer={buyer} onBuyer={setBuyer} />}
          {step === 3 && property && seller && buyer && (
            <Step4 property={property} seller={seller} buyer={buyer} data={dealData} onChange={setDealData} />
          )}

          {/* Navigation */}
          <div className="flex justify-between mt-[28px] pt-[20px] border-t border-line">
            <div>
              {step > 0 && (
                <button type="button" onClick={() => setStep(step - 1)}
                  className="bg-surface-sunken border border-line rounded-lg py-[10px] px-[18px] text-[13px] font-semibold text-ink-muted cursor-pointer">
                  ← Vorige
                </button>
              )}
            </div>

            {step < 3 ? (
              <button type="button" onClick={() => canNext && setStep(step + 1)}
                className="bg-petrol text-on-petrol border-0 rounded-lg py-[10px] px-[18px] text-[13px] font-semibold transition-colors" style={{ cursor: canNext ? "pointer" : "default", opacity: canNext ? 1 : 0.4 }}>
                Volgende →
              </button>
            ) : (
              <button type="button" onClick={handleSubmit} disabled={submitting}
                className="bg-petrol text-on-petrol border-0 rounded-lg py-[14px] px-[24px] text-[14px] font-bold cursor-pointer" style={{ opacity: submitting ? 0.6 : 1 }}>
                {submitting ? "Opslaan…" : "Deal aanmaken"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
