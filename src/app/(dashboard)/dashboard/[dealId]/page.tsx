"use client";

import { deleteCondition, insertConditions, loadConditions, updateCondition } from "@/lib/condition-store";
import type { ConditionPatch, Evidence } from "@/lib/milestones";
import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Condition, ConditionStatus, ConditionType, Deal, DealWithContacts, DealStage } from "@/types/database";
import { CONDITION_LABEL, conditionStatusNow, deadlineItemsForDeal, type ReminderLevel } from "@/lib/deadlines";
import { todayISO } from "@/lib/dates";
import { ensureDefaultConditions, onStageEntered } from "@/lib/deal-actions";
import { documentReminderDraft, stageUpdateDraft, viewingFeedbackDraft } from "@/lib/drafts";
import { ctxFor, loadDealPeople } from "@/lib/draft-loaders";
import DraftReview, { type DraftTarget } from "@/components/DraftReview";
import { dealClosedEmail } from "@/lib/email-templates";
import { COURTAGE_RATE } from "@/lib/metrics";

const STAGES: { id: DealStage; label: string }[] = [
  { id: "lead",         label: "Lead" },
  { id: "bezichtiging", label: "Bezichtiging" },
  { id: "bod",          label: "Bod" },
  { id: "koopakte",     label: "Koopakte" },
  { id: "voorwaarden",  label: "Voorwaarden" },
  { id: "financiering", label: "Financiering" },
  { id: "overdracht",   label: "Overdracht" },
  { id: "gesloten",     label: "Gesloten" },
];

const STAGE_BADGE: Record<DealStage, { bg: string; text: string; dot: string }> = {
  lead:         { bg: "#f1f5f9", text: "#64748b", dot: "#94a3b8" },
  bezichtiging: { bg: "#fef9c3", text: "#854d0e", dot: "#eab308" },
  bod:          { bg: "#dbeafe", text: "#1e40af", dot: "#3b82f6" },
  koopakte:     { bg: "#ede9fe", text: "#5b21b6", dot: "#8b5cf6" },
  voorwaarden:  { bg: "#fee2e2", text: "#991b1b", dot: "#ef4444" },
  financiering: { bg: "#ffedd5", text: "#9a3412", dot: "#f97316" },
  overdracht:   { bg: "#dcfce7", text: "#14532d", dot: "#22c55e" },
  gesloten:     { bg: "#f1f5f9", text: "#374151", dot: "#6b7280" },
};

type SubNav = "overzicht" | "documenten" | "marketing" | "voorwaarden" | "wwft" | "whatsapp" | "gesprekken" | "overdracht" | "bezichtigingen" | "verkoper" | "gastenlijst";

const SUB_NAV: { id: SubNav; label: string; icon: React.ReactNode }[] = [
  {
    id: "overzicht", label: "Overzicht",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>,
  },
  {
    id: "bezichtigingen", label: "Bezichtigingen",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  },
  {
    id: "gastenlijst", label: "Gastenlijst",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
  },
  {
    id: "verkoper", label: "Verkoper",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  },
  {
    id: "documenten", label: "Documenten",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14,2 14,8 20,8" /></svg>,
  },
  {
    id: "marketing", label: "Marketing",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" /></svg>,
  },
  {
    id: "voorwaarden", label: "Voorwaarden",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>,
  },
  {
    id: "wwft", label: "Wwft",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  },
  {
    id: "whatsapp", label: "WhatsApp",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
  },
  {
    id: "gesprekken", label: "Gesprekken",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  },
  {
    id: "overdracht", label: "Overdracht",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="17,1 21,5 17,9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><polyline points="7,23 3,19 7,15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></svg>,
  },
];

interface WwftEntry {
  id: string;
  contact_id: string;
  created_at: string;
  risk_score: "laag" | "middel" | "hoog";
  pep_check: boolean;
  sanctions_check: boolean;
  funding_source: string | null;
  verified_at: string | null;
  retention_until: string | null;
}

interface WwftForm {
  risk_score: "laag" | "middel" | "hoog";
  pep_check: boolean;
  sanctions_check: boolean;
  financing_type: string;
  bank: string;
  mortgage_amount: string;
  own_funds: string;
  own_funds_source: string;
}

function emptyForm(): WwftForm {
  return {
    risk_score: "laag",
    pep_check: false,
    sanctions_check: false,
    financing_type: "Hypotheek",
    bank: "",
    mortgage_amount: "",
    own_funds: "",
    own_funds_source: "",
  };
}

function entryToForm(e: WwftEntry): WwftForm {
  let funding: Partial<WwftForm> = {};
  try { if (e.funding_source) funding = JSON.parse(e.funding_source); } catch {}
  return {
    risk_score: e.risk_score ?? "laag",
    pep_check: e.pep_check ?? false,
    sanctions_check: e.sanctions_check ?? false,
    financing_type: (funding as WwftForm).financing_type ?? "Hypotheek",
    bank: (funding as WwftForm).bank ?? "",
    mortgage_amount: (funding as WwftForm).mortgage_amount ?? "",
    own_funds: (funding as WwftForm).own_funds ?? "",
    own_funds_source: (funding as WwftForm).own_funds_source ?? "",
  };
}

function fmtDate(d: string | null) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

const inp: React.CSSProperties = {
  width: "100%", padding: "9px 12px", border: "1px solid #e8ecf0", borderRadius: "8px",
  fontSize: "13px", color: "#0f172a", background: "#fff", outline: "none",
  boxSizing: "border-box", fontFamily: "DM Sans, Helvetica Neue, sans-serif",
};
const lbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "500", color: "#94a3b8",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

const RISK_EXPLANATION: Record<string, { bg: string; color: string; border: string; text: string }> = {
  laag:   { bg: "#f0fdf4", color: "#16a34a", border: "#bbf7d0", text: "Standaard transactie — geen bijzonderheden" },
  middel: { bg: "#fef9c3", color: "#854d0e", border: "#fde047", text: "Verhoogd risico — extra documentatie vereist" },
  hoog:   { bg: "#fee2e2", color: "#991b1b", border: "#fca5a5", text: "Hoog risico — overweeg FIU melding via fiu.nl" },
};

function WwftSection({ deal, dealId }: { deal: DealWithContacts; dealId: string }) {
  const [activeParty, setActiveParty] = useState<"buyer" | "seller">("buyer");
  const [buyerEntry, setBuyerEntry] = useState<WwftEntry | null>(null);
  const [sellerEntry, setSellerEntry] = useState<WwftEntry | null>(null);
  const [buyerForm, setBuyerForm] = useState<WwftForm>(emptyForm());
  const [sellerForm, setSellerForm] = useState<WwftForm>(emptyForm());
  const [buyerMockVerified, setBuyerMockVerified] = useState(false);
  const [sellerMockVerified, setSellerMockVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(false);
  const [reminderSent, setReminderSent] = useState<Set<string>>(new Set());
  const [reminderToast, setReminderToast] = useState(false);

  const loadEntries = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("wwft_entries").select("*").eq("deal_id", dealId);
    if (!data) return;
    for (const e of data) {
      if (deal.buyer_id && e.contact_id === deal.buyer_id) { setBuyerEntry(e); setBuyerForm(entryToForm(e)); }
      if (deal.seller_id && e.contact_id === deal.seller_id) { setSellerEntry(e); setSellerForm(entryToForm(e)); }
    }
  }, [dealId, deal.buyer_id, deal.seller_id]);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  const currentEntry = activeParty === "buyer" ? buyerEntry : sellerEntry;
  const currentForm = activeParty === "buyer" ? buyerForm : sellerForm;
  const setCurrentForm = (updater: (f: WwftForm) => WwftForm) =>
    activeParty === "buyer" ? setBuyerForm(updater) : setSellerForm(updater);
  const currentContact = activeParty === "buyer" ? deal.buyer : deal.seller;
  const currentContactId = activeParty === "buyer" ? deal.buyer_id : deal.seller_id;
  const mockVerified = activeParty === "buyer" ? buyerMockVerified : sellerMockVerified;
  const setMockVerified = activeParty === "buyer" ? setBuyerMockVerified : setSellerMockVerified;

  async function handleReminder() {
    if (!currentContactId || !currentContact) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const agentName = user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "uw makelaar";
    await supabase.from("messages").insert({
      owner_id: user.id,
      deal_id: dealId,
      contact_id: currentContactId,
      channel: "whatsapp",
      content: `Hi ${currentContact.name}, je hebt nog een verificatieverzoek openstaan via Move.nl voor ${deal.address ?? "uw woning"}. Kun je dit zo snel mogelijk afronden? — ${agentName}`,
      status: "concept",
      trigger_event: "Wwft herinnering",
      scheduled_at: null,
    });
    setReminderSent((prev) => new Set(prev).add(currentContactId));
    setReminderToast(true);
    setTimeout(() => setReminderToast(false), 3000);
  }

  const compliant = buyerMockVerified && sellerMockVerified && !!buyerEntry && !!sellerEntry;
  const showsHypotheek = ["Hypotheek", "Combinatie"].includes(currentForm.financing_type);
  const showsEigenMiddelen = ["Eigen middelen", "Combinatie"].includes(currentForm.financing_type);

  async function handleSave() {
    if (!currentContactId) return;
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }

    const retentionUntil = new Date();
    retentionUntil.setFullYear(retentionUntil.getFullYear() + 5);

    const funding_source = JSON.stringify({
      type: currentForm.financing_type,
      bank: currentForm.bank,
      mortgage_amount: currentForm.mortgage_amount,
      own_funds: currentForm.own_funds,
      own_funds_source: currentForm.own_funds_source,
    });

    const payload = {
      owner_id: user.id,
      deal_id: dealId,
      contact_id: currentContactId,
      risk_score: currentForm.risk_score,
      pep_check: currentForm.pep_check,
      sanctions_check: currentForm.sanctions_check,
      funding_source,
      verified_at: new Date().toISOString(),
      retention_until: retentionUntil.toISOString(),
    };

    if (currentEntry) {
      await supabase.from("wwft_entries").update(payload).eq("id", currentEntry.id);
    } else {
      await supabase.from("wwft_entries").insert(payload);
    }
    await loadEntries();
    setSaving(false);
    setToast(true);
    setTimeout(() => setToast(false), 2500);
  }

  const avatarGradient = activeParty === "buyer"
    ? "linear-gradient(135deg, #0ea5e9, #0284c7)"
    : "linear-gradient(135deg, #818cf8, #6366f1)";
  const initial = currentContact?.name?.charAt(0)?.toUpperCase() ?? "?";
  const risk = RISK_EXPLANATION[currentForm.risk_score];

  return (
    <div style={{ padding: "20px 24px", maxWidth: "680px", position: "relative" }}>

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", bottom: "24px", right: "24px", background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: "10px", fontSize: "13px", fontWeight: "600", zIndex: 999, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
          Opgeslagen ✓
        </div>
      )}

      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
        <span style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px" }}>Wwft Dossier</span>
        <span style={{ padding: "4px 10px", borderRadius: "20px", fontSize: "11px", fontWeight: "600", background: compliant ? "#dcfce7" : "#fff7ed", color: compliant ? "#16a34a" : "#c2410c" }}>
          {compliant ? "✓ Compliant" : "In behandeling"}
        </span>
      </div>

      {/* Info banner */}
      <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "10px", padding: "12px 16px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
        <span style={{ fontSize: "12px", color: "#0369a1", lineHeight: "1.5" }}>
          ✓ Identiteitsverificatie verloopt via Move.nl — koper en verkoper ontvangen een verificatieverzoek via DigiD. Dealflow bewaakt de status en bewaartermijn.
        </span>
        <span style={{ fontSize: "11px", color: "#64748b", whiteSpace: "nowrap" }}>Bewaartermijn: 5 jaar na overdracht</span>
      </div>

      {/* Party tabs */}
      <div style={{ display: "flex", border: "1px solid #e8ecf0", borderRadius: "8px", overflow: "hidden", marginBottom: "16px" }}>
        {(["buyer", "seller"] as const).map((p) => {
          const active = activeParty === p;
          return (
            <button key={p} onClick={() => setActiveParty(p)} style={{ flex: 1, padding: "10px", textAlign: "center", fontSize: "13px", fontWeight: active ? "600" : "400", cursor: "pointer", border: "none", background: active ? "#0284c7" : "#fff", color: active ? "#fff" : "#64748b", transition: "all 0.1s" }}>
              {p === "buyer" ? "Koper" : "Verkoper"}
            </button>
          );
        })}
      </div>

      {/* Move.nl verification status card */}
      <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "16px", marginBottom: "14px" }}>
        <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "14px" }}>Move.nl Verificatiestatus</div>

        {/* Contact name row */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "50%", background: avatarGradient, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: "16px", fontWeight: "700", flexShrink: 0 }}>
            {initial}
          </div>
          <div>
            <div style={{ fontSize: "14px", fontWeight: "600", color: "#0f172a" }}>{currentContact?.name ?? "Onbekend"}</div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>{activeParty === "buyer" ? "Koper" : "Verkoper"}</div>
          </div>
        </div>

        {/* Reminder toast */}
        {reminderToast && (
          <div style={{ position: "fixed", bottom: 24, right: 24, background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: 10, fontSize: 13, fontWeight: 600, zIndex: 999, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
            Herinnering aangemaakt in WhatsApp inbox ✓
          </div>
        )}

        {/* Verification status */}
        {!mockVerified ? (
          <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "8px", padding: "12px 14px", marginBottom: "10px" }}>
            <div style={{ fontSize: "12px", color: "#c2410c", marginBottom: "8px" }}>
              ⏳ Verificatieverzoek verstuurd via Move.nl — wacht op DigiD verificatie van {currentContact?.name ?? "de partij"}
            </div>
            <button
              onClick={() => console.log("Resend Move.nl verification for", currentContactId)}
              style={{ padding: "6px 12px", background: "#fff", border: "1px solid #e8ecf0", borderRadius: "6px", fontSize: "11px", color: "#64748b", cursor: "pointer" }}
            >
              Opnieuw versturen
            </button>
            <button
              onClick={handleReminder}
              disabled={currentContactId ? reminderSent.has(currentContactId) : false}
              style={{
                display: "block", marginTop: 10,
                padding: "6px 14px", background: "#f0f9ff", border: "1px solid #bae6fd",
                borderRadius: "6px", fontSize: "11px", color: "#0284c7",
                cursor: currentContactId && reminderSent.has(currentContactId) ? "default" : "pointer",
                fontWeight: 600, opacity: currentContactId && reminderSent.has(currentContactId) ? 0.6 : 1,
                fontFamily: "DM Sans, Helvetica Neue, sans-serif",
              }}
            >
              {currentContactId && reminderSent.has(currentContactId) ? "✓ Herinnering aangemaakt" : "Herinnering sturen"}
            </button>
            <div style={{ marginTop: 6, fontSize: 10, color: "#94a3b8", fontStyle: "italic" }}>
              Automatische herinnering wordt verstuurd na 3 dagen geen actie
            </div>
          </div>
        ) : (
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "12px 14px", marginBottom: "10px" }}>
            <div style={{ fontSize: "12px", color: "#16a34a", marginBottom: "10px" }}>✓ Geverifieerd via DigiD op {fmtDate(new Date().toISOString())}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "8px" }}>
              {[
                { label: "Naam",         value: currentContact?.name ?? "—" },
                { label: "Geboortedatum",value: "— (via Move.nl)" },
                { label: "ID type",      value: "Paspoort (via Move.nl)" },
                { label: "ID nummer",    value: "•••••• (via Move.nl)" },
              ].map((f) => (
                <div key={f.label}>
                  <div style={{ fontSize: "9px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "2px" }}>{f.label}</div>
                  <div style={{ fontSize: "13px", color: "#0f172a" }}>{f.value}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: "10px", color: "#94a3b8", fontStyle: "italic" }}>(ontvangen via Move.nl)</div>
          </div>
        )}

        {/* Date timeline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, padding: "10px 12px", background: "#f8fafc", borderRadius: 8, fontSize: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "#94a3b8" }}>📤 Verificatieverzoek verstuurd</span>
            <span style={{ color: "#0f172a", fontWeight: 500 }}>
              {currentEntry?.created_at
                ? new Date(currentEntry.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })
                : deal.created_at
                ? new Date(deal.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })
                : "Onbekend"}
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "#94a3b8" }}>⏰ Deadline verificatie</span>
            <span style={{ fontWeight: 600, color: (() => {
              const deadline = new Date(deal.created_at);
              deadline.setDate(deadline.getDate() + 14);
              const days = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
              return days <= 3 ? "#ef4444" : days <= 7 ? "#f97316" : "#0f172a";
            })() }}>
              {(() => {
                const deadline = new Date(deal.created_at);
                deadline.setDate(deadline.getDate() + 14);
                const days = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
                const formatted = deadline.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
                return days <= 0 ? `${formatted} — VERLOPEN` : days === 1 ? `${formatted} — morgen!` : `${formatted} — over ${days} dagen`;
              })()}
            </span>
          </div>
          {currentEntry?.verified_at && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#94a3b8" }}>✓ Geverifieerd op</span>
              <span style={{ color: "#16a34a", fontWeight: 600 }}>
                {new Date(currentEntry.verified_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}
              </span>
            </div>
          )}
          {currentEntry?.retention_until && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#94a3b8" }}>🔒 Bewaartermijn t/m</span>
              <span style={{ color: "#64748b" }}>
                {new Date(currentEntry.retention_until).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}
              </span>
            </div>
          )}
        </div>

        {/* Demo toggle */}
        <button
          onClick={() => setMockVerified(!mockVerified)}
          style={{ fontSize: "10px", color: "#cbd5e1", background: "none", border: "none", cursor: "pointer", padding: 0 }}
        >
          [Demo] Toggle verificatiestatus
        </button>
      </div>

      {/* Risk assessment card */}
      <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "16px", marginBottom: "14px" }}>
        <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "4px" }}>Risicobeoordeling Makelaar</div>
        <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "14px" }}>In te vullen door de makelaar — eigen professionele beoordeling</div>

        <div style={{ marginBottom: "12px" }}>
          <label style={lbl}>Risicoscore</label>
          <select value={currentForm.risk_score} onChange={(e) => setCurrentForm((f) => ({ ...f, risk_score: e.target.value as WwftForm["risk_score"] }))} style={{ ...inp, width: "100%" }}>
            <option value="laag">Laag</option>
            <option value="middel">Middel</option>
            <option value="hoog">Hoog</option>
          </select>
          <div style={{ background: risk.bg, border: `1px solid ${risk.border}`, borderRadius: "8px", padding: "10px 12px", fontSize: "11px", color: risk.color, marginTop: "8px" }}>
            {risk.text}
          </div>
        </div>

        <div
          onClick={() => setCurrentForm((f) => ({ ...f, pep_check: !f.pep_check }))}
          style={{ display: "flex", alignItems: "flex-start", gap: "10px", padding: "10px 14px", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px", marginBottom: "8px", cursor: "pointer" }}
        >
          <input type="checkbox" checked={currentForm.pep_check} onChange={() => {}} style={{ width: "16px", height: "16px", accentColor: "#0284c7", cursor: "pointer", marginTop: "2px", flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: "13px", fontWeight: "500", color: "#0f172a" }}>PEP — Politiek Prominent Persoon</div>
            <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Vink aan indien {currentContact?.name ?? "deze partij"} een politiek prominente functie bekleedt of heeft bekleed</div>
          </div>
        </div>

        <div
          onClick={() => setCurrentForm((f) => ({ ...f, sanctions_check: !f.sanctions_check }))}
          style={{ display: "flex", alignItems: "flex-start", gap: "10px", padding: "10px 14px", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px", cursor: "pointer" }}
        >
          <input type="checkbox" checked={currentForm.sanctions_check} onChange={() => {}} style={{ width: "16px", height: "16px", accentColor: "#0284c7", cursor: "pointer", marginTop: "2px", flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: "13px", fontWeight: "500", color: "#0f172a" }}>Sanctielijst gecontroleerd en vrij</div>
            <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Bevestig dat u de EU sanctielijst heeft geraadpleegd en geen treffer gevonden</div>
          </div>
        </div>
      </div>

      {/* Herkomst vermogen — buyer only */}
      {activeParty === "buyer" && (
        <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "16px", marginBottom: "14px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "4px" }}>Herkomst Vermogen</div>
          <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "14px" }}>Wettelijk verplicht vast te leggen o.g.v. Wwft artikel 3</div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={lbl}>Financieringsvorm</label>
              <select value={currentForm.financing_type} onChange={(e) => setCurrentForm((f) => ({ ...f, financing_type: e.target.value }))} style={{ ...inp, width: "100%" }}>
                <option>Hypotheek</option>
                <option>Eigen middelen</option>
                <option>Combinatie</option>
                <option>Anders</option>
              </select>
            </div>

            {showsHypotheek && (
              <div>
                <label style={lbl}>Geldverstrekker</label>
                <input value={currentForm.bank} onChange={(e) => setCurrentForm((f) => ({ ...f, bank: e.target.value }))} placeholder="ING Bank" style={inp} />
              </div>
            )}

            {showsHypotheek && (
              <div>
                <label style={lbl}>Hypotheekbedrag</label>
                <div style={{ position: "relative" }}>
                  <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", fontSize: "13px", color: "#94a3b8" }}>€</span>
                  <input type="number" value={currentForm.mortgage_amount} onChange={(e) => setCurrentForm((f) => ({ ...f, mortgage_amount: e.target.value }))} placeholder="350000" style={{ ...inp, paddingLeft: "26px" }} />
                </div>
              </div>
            )}

            {showsEigenMiddelen && (
              <div style={{ gridColumn: showsHypotheek ? "1 / -1" : "auto" }}>
                <label style={lbl}>Eigen middelen</label>
                <div style={{ position: "relative" }}>
                  <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", fontSize: "13px", color: "#94a3b8" }}>€</span>
                  <input type="number" value={currentForm.own_funds} onChange={(e) => setCurrentForm((f) => ({ ...f, own_funds: e.target.value }))} placeholder="50000" style={{ ...inp, paddingLeft: "26px" }} />
                </div>
              </div>
            )}
          </div>

          <div>
            <label style={lbl}>Herkomst eigen middelen</label>
            <textarea
              value={currentForm.own_funds_source}
              onChange={(e) => setCurrentForm((f) => ({ ...f, own_funds_source: e.target.value }))}
              placeholder="Bijv. spaartegoed, erfenis, verkoop vorig appartement..."
              rows={3}
              style={{ ...inp, resize: "vertical", lineHeight: "1.5", width: "100%" }}
            />
          </div>
        </div>
      )}

      {/* FIU card */}
      <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px 16px", marginBottom: "14px" }}>
        <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" }}>FIU — Ongebruikelijke Transacties</div>
        {currentForm.risk_score === "laag" ? (
          <div style={{ fontSize: "12px", color: "#16a34a" }}>✓ Geen aanleiding voor FIU melding</div>
        ) : (
          <div>
            <div style={{ background: "#fef9c3", border: "1px solid #fde047", borderRadius: "8px", padding: "10px 12px", fontSize: "12px", color: "#854d0e", marginBottom: "6px" }}>
              ⚠️ Verhoogd risico — overweeg melding bij FIU-Nederland via fiu.nl
            </div>
            <a href="https://www.fiu.nl" target="_blank" rel="noopener noreferrer" style={{ fontSize: "11px", color: "#0284c7", textDecoration: "none", display: "inline-block" }}>
              FIU-Nederland →
            </a>
          </div>
        )}
      </div>

      {/* Save button */}
      <button
        onClick={handleSave}
        disabled={saving}
        style={{ width: "100%", background: "#0284c7", border: "none", borderRadius: "10px", padding: "12px", fontSize: "14px", fontWeight: "700", color: "#fff", cursor: "pointer", opacity: saving ? 0.6 : 1, marginBottom: "8px", fontFamily: "DM Sans, Helvetica Neue, sans-serif" }}
      >
        {saving ? "Opslaan…" : "Risicobeoordeling opslaan"}
      </button>

      {/* Export button */}
      <button
        onClick={() => console.log("wwft export", { buyerEntry, sellerEntry, buyerForm, sellerForm })}
        style={{ width: "100%", background: "#fff", border: "1px solid #e8ecf0", borderRadius: "8px", padding: "10px", fontSize: "13px", color: "#64748b", cursor: "pointer", fontFamily: "DM Sans, Helvetica Neue, sans-serif" }}
      >
        Dossier exporteren
      </button>
    </div>
  );
}

interface Message {
  id: string;
  created_at: string;
  contact_id: string | null;
  content: string;
  status: "concept" | "gepland" | "verzonden" | "mislukt";
  trigger_event: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
}

const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  concept:   { bg: "#fef9c3", color: "#854d0e", label: "Concept" },
  gepland:   { bg: "#dbeafe", color: "#1e40af", label: "Gepland" },
  verzonden: { bg: "#dcfce7", color: "#14532d", label: "Verzonden" },
  mislukt:   { bg: "#fee2e2", color: "#991b1b", label: "Mislukt" },
};

function DealMessageCard({ msg, recipients, onRefresh }: {
  msg: Message;
  recipients: { id: string; name: string; label: string }[];
  onRefresh: () => void;
}) {
  const recipient = recipients.find((r) => r.id === msg.contact_id);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(msg.content);
  const [approving, setApproving] = useState(false);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isPending = msg.status === "concept";

  async function handleApprove() {
    setApproving(true);
    const supabase = createClient();
    await supabase.from("messages").update({ status: "verzonden", sent_at: new Date().toISOString() }).eq("id", msg.id);
    setApproving(false);
    setDone(true);
    setTimeout(() => onRefresh(), 1600);
  }

  async function handleSaveEdit() {
    const supabase = createClient();
    await supabase.from("messages").update({ content: editText }).eq("id", msg.id);
    setEditing(false);
    onRefresh();
  }

  async function handleDelete() {
    const supabase = createClient();
    await supabase.from("messages").delete().eq("id", msg.id);
    onRefresh();
  }

  const badge = STATUS_BADGE[msg.status] ?? STATUS_BADGE.concept;

  return (
    <div style={{ background: "#fff", border: `1px solid ${isPending ? "#e8ecf0" : "#e8ecf0"}`, borderLeft: `4px solid ${isPending ? "#f59e0b" : "#16a34a"}`, borderRadius: "12px", padding: "14px 16px", marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{recipient?.name ?? "Onbekend"}</div>
          {msg.trigger_event && <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>{msg.trigger_event}</div>}
        </div>
        <span style={{ padding: "3px 8px", borderRadius: "20px", fontSize: "11px", fontWeight: "600", background: badge.bg, color: badge.color, flexShrink: 0 }}>{badge.label}</span>
      </div>

      {editing ? (
        <div style={{ marginBottom: 8 }}>
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            style={{ width: "100%", padding: "10px 14px", border: "1px solid #0284c7", borderRadius: 10, fontSize: "12px", color: "#0f172a", resize: "vertical", minHeight: 70, boxSizing: "border-box", outline: "none", fontFamily: "DM Sans, Helvetica Neue, sans-serif", lineHeight: 1.5 }}
          />
          <button onClick={handleSaveEdit} style={{ marginTop: 6, padding: "5px 12px", background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer" }}>Opslaan</button>
        </div>
      ) : (
        <div style={{ background: "#dcfce7", borderRadius: "4px 12px 12px 12px", padding: "10px 14px", fontSize: "12px", color: "#0f172a", maxWidth: "85%", lineHeight: "1.5", marginBottom: isPending ? 10 : 0 }}>
          {editText}
        </div>
      )}

      {confirming && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", margin: "8px 0" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#dc2626", marginBottom: 8 }}>Weet je zeker dat je dit bericht wilt verwijderen?</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleDelete} style={{ padding: "4px 10px", background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer" }}>Ja, verwijderen</button>
            <button onClick={() => setConfirming(false)} style={{ padding: "4px 10px", background: "#fff", color: "#64748b", border: "1px solid #e8ecf0", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer" }}>Annuleren</button>
          </div>
        </div>
      )}

      {isPending && !done && (
        <div style={{ display: "flex", gap: 6 }}>
          <button onClick={handleApprove} disabled={approving} style={{ padding: "7px 14px", background: "#16a34a", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: approving ? 0.7 : 1 }}>
            {approving ? "Versturen…" : "✓ Goedkeuren"}
          </button>
          <button onClick={() => { setEditing(!editing); setConfirming(false); }} style={{ padding: "7px 14px", background: "#fff", color: "#64748b", border: "1px solid #e8ecf0", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>✏️ Aanpassen</button>
          <button onClick={() => { setConfirming(true); setEditing(false); }} style={{ padding: "7px 14px", background: "#fff", color: "#dc2626", border: "1px solid #fecaca", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>✗ Verwijderen</button>
        </div>
      )}
      {done && (
        <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 600, marginTop: 4 }}>✓ Verstuurd!</div>
      )}
    </div>
  );
}

function WhatsAppSection({ deal, dealId }: { deal: DealWithContacts; dealId: string }) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [showCompose, setShowCompose] = useState(false);
  const [recipientId, setRecipientId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [generatingAI, setGeneratingAI] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(false);

  const recipients = [
    deal.buyer_id && deal.buyer ? { id: deal.buyer_id, name: deal.buyer.name, label: "Koper" } : null,
    deal.seller_id && deal.seller ? { id: deal.seller_id, name: deal.seller.name, label: "Verkoper" } : null,
  ].filter(Boolean) as { id: string; name: string; label: string }[];

  const loadMessages = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("deal_id", dealId)
      .order("created_at", { ascending: false });
    setMessages((data ?? []) as Message[]);
  }, [dealId]);

  useEffect(() => { loadMessages(); }, [loadMessages]);

  const selectedRecipient = recipients.find((r) => r.id === recipientId) ?? recipients[0];

  async function handleGenerateAI() {
    if (!selectedRecipient) return;
    setGeneratingAI(true);
    try {
      const res = await fetch("/api/generate-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dealAddress: deal.address ?? "",
          dealCity: deal.city ?? "",
          recipientName: selectedRecipient.name,
          triggerEvent: "Handmatig",
          agentName: "Uw makelaar",
        }),
      });
      const { message } = await res.json();
      setMessageText(message);
    } finally {
      setGeneratingAI(false);
    }
  }

  async function handleSave() {
    if (!messageText.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from("messages").insert({
      owner_id: user.id,
      deal_id: dealId,
      contact_id: selectedRecipient?.id ?? null,
      channel: "whatsapp",
      content: messageText,
      status: "concept",
      trigger_event: null,
      scheduled_at: null,
    });
    setMessageText("");
    setShowCompose(false);
    await loadMessages();
    setSaving(false);
    setToast(true);
    setTimeout(() => setToast(false), 2500);
  }

  const inpStyle: React.CSSProperties = {
    width: "100%", padding: "9px 12px", border: "1px solid #e8ecf0", borderRadius: "8px",
    fontSize: "13px", color: "#0f172a", background: "#fff", outline: "none",
    boxSizing: "border-box", fontFamily: "DM Sans, Helvetica Neue, sans-serif",
  };

  return (
    <div style={{ padding: "20px 24px", maxWidth: "640px" }}>
      {toast && (
        <div style={{ position: "fixed", bottom: "24px", right: "24px", background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: "10px", fontSize: "13px", fontWeight: "600", zIndex: 999, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
          Opgeslagen ✓
        </div>
      )}

      {/* 1. Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px" }}>WhatsApp</span>
          <button onClick={() => router.push("/dashboard/whatsapp")} style={{ background: "none", border: "none", fontSize: 12, color: "#0284c7", fontWeight: 600, cursor: "pointer", padding: 0 }}>
            Naar inbox →
          </button>
        </div>
        <button onClick={() => setShowCompose(!showCompose)} style={{ padding: "7px 14px", background: "#0284c7", border: "none", borderRadius: "8px", color: "#fff", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}>
          + Bericht opstellen
        </button>
      </div>

      {/* 2. Compose form */}
      {showCompose && (
        <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "12px", padding: "16px", marginBottom: "16px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#0369a1", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "12px" }}>Nieuw bericht</div>

          <div style={{ marginBottom: "10px" }}>
            <label style={{ display: "block", fontSize: "10px", fontWeight: "500", color: "#0369a1", textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px" }}>Ontvanger</label>
            <select value={recipientId} onChange={(e) => setRecipientId(e.target.value)} style={inpStyle}>
              {recipients.map((r) => (
                <option key={r.id} value={r.id}>{r.label}: {r.name}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: "8px" }}>
            <label style={{ display: "block", fontSize: "10px", fontWeight: "500", color: "#0369a1", textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px" }}>Bericht</label>
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Typ je bericht of laat AI het genereren..."
              rows={4}
              style={{ ...inpStyle, resize: "vertical", lineHeight: "1.5" }}
            />
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "12px" }}>
            <button onClick={handleGenerateAI} disabled={generatingAI} style={{ padding: "6px 12px", background: "#fff", border: "1px solid #bae6fd", borderRadius: "6px", fontSize: "11px", color: "#0284c7", cursor: "pointer", fontWeight: "500", opacity: generatingAI ? 0.6 : 1 }}>
              {generatingAI ? "Genereren…" : "✦ AI genereer"}
            </button>
          </div>

          <button onClick={handleSave} disabled={saving || !messageText.trim()} style={{ width: "100%", background: "#0284c7", border: "none", borderRadius: "8px", padding: "10px", fontSize: "13px", fontWeight: "600", color: "#fff", cursor: "pointer", opacity: saving || !messageText.trim() ? 0.5 : 1, fontFamily: "DM Sans, Helvetica Neue, sans-serif" }}>
            {saving ? "Opslaan…" : "Opslaan"}
          </button>
        </div>
      )}

      {/* 3/4. Message list or empty state */}
      {messages.length === 0 ? (
        <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "48px 24px", textAlign: "center" }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto 12px" }}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          <div style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>Nog geen berichten voor deze deal</div>
          <button onClick={() => setShowCompose(true)} style={{ padding: "8px 16px", background: "#0284c7", border: "none", borderRadius: "8px", color: "#fff", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>
            + Eerste bericht opstellen
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {messages.map((msg) => (
            <DealMessageCard key={msg.id} msg={msg} recipients={recipients} onRefresh={loadMessages} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section components ───────────────────────────────────────────────────────

const sectionInp: React.CSSProperties = {
  width: "100%", padding: "9px 12px", border: "1px solid #e8ecf0", borderRadius: "8px",
  fontSize: "13px", color: "#0f172a", background: "#fff", outline: "none",
  boxSizing: "border-box", fontFamily: "DM Sans, Helvetica Neue, sans-serif",
};
const sectionLbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "500", color: "#94a3b8",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

function SectionWrap({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: "20px 24px", maxWidth: "680px" }}>
      <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "16px" }}>{title}</div>
      {children}
    </div>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "16px 20px", marginBottom: "12px", ...style }}>
      {children}
    </div>
  );
}

// ─── Bezichtigingen ───────────────────────────────────────────────────────────

function BezichtigingenSection({ dealId, currentStage, onAdvanceStage }: { dealId: string; currentStage: DealStage; onAdvanceStage: (s: DealStage, msg: string) => Promise<void> }) {
  const [items, setItems] = useState<{ id: string; date: string; time: string; feedback: string; rating: number | null; created_at: string }[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [feedback, setFeedback] = useState("");
  const [rating, setRating] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(false);
  const [showBodBanner, setShowBodBanner] = useState(false);
  const [feedbackDrafts, setFeedbackDrafts] = useState<DraftTarget[] | null>(null);

  async function openFeedbackRequest() {
    const supabase = createClient();
    const people = await loadDealPeople(supabase, dealId);
    const ctx = people ? ctxFor(people, "buyer") : null;
    if (!people || !ctx || !people.buyer) { setFeedbackDrafts([]); return; }
    setFeedbackDrafts([{ ...viewingFeedbackDraft(ctx), dealId, email: people.buyer.email, phone: people.buyer.phone, contactId: people.buyer.id }]);
  }

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("bezichtigingen").select("*").eq("deal_id", dealId).order("date", { ascending: true });
    const loaded = data ?? [];
    setItems(loaded);
    if (currentStage === "bezichtiging" && loaded.some((v: { rating: number | null }) => (v.rating ?? 0) >= 4)) {
      setShowBodBanner(true);
    }
  }, [dealId, currentStage]);

  useEffect(() => { load(); }, [load]);

  async function handleSave() {
    if (!date) return;
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from("bezichtigingen").insert({ owner_id: user.id, deal_id: dealId, date, time, feedback, rating: rating || null });
    await load();
    setDate(""); setTime(""); setFeedback(""); setRating(0); setShowForm(false); setSaving(false);
    setToast(true); setTimeout(() => setToast(false), 2500);
    if (currentStage === "lead") {
      await onAdvanceStage("bezichtiging", "Fase bijgewerkt naar Bezichtiging");
    }
    if (rating >= 4 && currentStage === "bezichtiging") {
      setShowBodBanner(true);
    }
  }

  return (
    <SectionWrap title="Bezichtigingen">
      {toast && <div style={{ position: "fixed", bottom: "24px", right: "24px", background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: "10px", fontSize: "13px", fontWeight: "600", zIndex: 999 }}>Opgeslagen ✓</div>}
      {showBodBanner && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "10px", padding: "14px 16px", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "600", color: "#92400e", marginBottom: "2px" }}>Goede match! Bod bespreken?</div>
            <div style={{ fontSize: "12px", color: "#b45309" }}>Een bezichtiging scoorde 4+ sterren. Wil je de fase naar Bod zetten?</div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
            <button onClick={() => setShowBodBanner(false)} style={{ padding: "6px 12px", border: "1px solid #fde68a", background: "#fff", borderRadius: "6px", fontSize: "12px", color: "#92400e", cursor: "pointer" }}>Later</button>
            <button onClick={async () => { await onAdvanceStage("bod", "Fase bijgewerkt naar Bod"); setShowBodBanner(false); }} style={{ padding: "6px 12px", background: "#f59e0b", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600", color: "#fff", cursor: "pointer" }}>Ja, zet naar Bod →</button>
          </div>
        </div>
      )}
      {feedbackDrafts && (feedbackDrafts.length > 0
        ? <DraftReview drafts={feedbackDrafts} title="Feedbackverzoek na bezichtiging (concept)" onClose={() => setFeedbackDrafts(null)} />
        : <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: 12, fontSize: 12, color: "#92400e", marginBottom: 12 }}>Geen koper gekoppeld aan deze deal: er is geen ontvanger voor het feedbackverzoek. <button onClick={() => setFeedbackDrafts(null)} style={{ background: "none", border: "none", color: "#0284c7", cursor: "pointer" }}>Sluiten</button></div>)}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: "12px" }}>
        <a href={`/dashboard/${dealId}/weekrapport`} target="_blank" rel="noopener noreferrer" style={{ padding: "7px 14px", background: "#fff", border: "1px solid #e8ecf0", borderRadius: "8px", color: "#0f172a", fontSize: "12px", fontWeight: 600, textDecoration: "none" }}>Weekrapport verkoper (printbaar)</a>
        <button onClick={openFeedbackRequest} style={{ padding: "7px 14px", background: "#fff", border: "1px solid #bae6fd", borderRadius: "8px", color: "#0284c7", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>Feedbackverzoek opstellen</button>
        <button onClick={() => setShowForm(!showForm)} style={{ padding: "7px 14px", background: "#0284c7", border: "none", borderRadius: "8px", color: "#fff", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}>+ Bezichtiging plannen</button>
      </div>
      {showForm && (
        <Card>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
            <div><label style={sectionLbl}>Datum</label><input type="date" value={date} onChange={e => setDate(e.target.value)} style={sectionInp} /></div>
            <div><label style={sectionLbl}>Tijd</label><input type="time" value={time} onChange={e => setTime(e.target.value)} style={sectionInp} /></div>
          </div>
          <div style={{ marginBottom: "10px" }}><label style={sectionLbl}>Feedback koper</label><textarea value={feedback} onChange={e => setFeedback(e.target.value)} placeholder="Bijv. interesse, opmerkingen..." rows={3} style={{ ...sectionInp, resize: "vertical", lineHeight: "1.5" }} /></div>
          <div style={{ marginBottom: "14px" }}>
            <label style={sectionLbl}>Beoordeling</label>
            <div style={{ display: "flex", gap: "6px" }}>
              {[1, 2, 3, 4, 5].map(s => (
                <button key={s} onClick={() => setRating(s === rating ? 0 : s)} style={{ width: "32px", height: "32px", borderRadius: "6px", border: "1px solid #e8ecf0", background: s <= rating ? "#fbbf24" : "#f8fafc", cursor: "pointer", fontSize: "16px", lineHeight: "1", color: s <= rating ? "#fff" : "#94a3b8" }}>★</button>
              ))}
            </div>
          </div>
          <button onClick={handleSave} disabled={saving || !date} style={{ background: "#0284c7", border: "none", borderRadius: "8px", padding: "9px 16px", fontSize: "13px", fontWeight: "600", color: "#fff", cursor: "pointer", opacity: saving || !date ? 0.5 : 1 }}>{saving ? "Opslaan…" : "Opslaan"}</button>
        </Card>
      )}
      {items.length === 0 && !showForm ? (
        <Card style={{ textAlign: "center", padding: "40px" }}><p style={{ fontSize: "13px", color: "#94a3b8", margin: 0 }}>Nog geen bezichtigingen gepland</p></Card>
      ) : items.map(item => (
        <Card key={item.id}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: "14px", fontWeight: "600", color: "#0f172a", marginBottom: "4px" }}>
                {new Date(item.date).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}
                {item.time && <span style={{ fontSize: "13px", color: "#64748b", fontWeight: "400", marginLeft: "8px" }}>om {item.time}</span>}
              </div>
              {item.feedback && <div style={{ fontSize: "12px", color: "#64748b", lineHeight: "1.5" }}>{item.feedback}</div>}
              {item.rating && <div style={{ fontSize: "13px", color: "#f59e0b", marginTop: "4px" }}>{"★".repeat(item.rating)}{"☆".repeat(5 - item.rating)}</div>}
            </div>
            <span style={{ fontSize: "10px", color: "#94a3b8", whiteSpace: "nowrap", marginLeft: "12px" }}>{new Date(item.created_at).toLocaleDateString("nl-NL")}</span>
          </div>
        </Card>
      ))}
    </SectionWrap>
  );
}

// ─── Verkoper ─────────────────────────────────────────────────────────────────

function VerkoperSection({ deal }: { deal: DealWithContacts }) {
  const seller = deal.seller;
  const [generating, setGenerating] = useState(false);
  const [rapport, setRapport] = useState("");
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState("");

  async function handleGenerateRapport() {
    setGenerating(true);
    setRapport("");
    setSaved(false);
    const res = await fetch("/api/generate-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "weekrapport-verkoper",
        dealAddress: deal.address,
        dealCity: deal.city,
        dealStage: deal.stage,
        recipientName: seller?.name ?? "Verkoper",
      }),
    });
    const data = await res.json();
    setRapport(data.message ?? "");
    setGenerating(false);
  }

  async function handleSaveAsWhatsApp() {
    if (!rapport || !deal.seller_id) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("messages").insert({
      owner_id: user.id,
      deal_id: deal.id,
      contact_id: deal.seller_id,
      content: rapport,
      trigger_event: "Weekrapport verkoper",
      status: "concept",
    });
    setSaved(true);
    setToast("Opgeslagen als WhatsApp concept");
    setTimeout(() => setToast(""), 3000);
  }

  if (!seller) return (
    <SectionWrap title="Verkoper">
      <Card style={{ textAlign: "center", padding: "40px" }}>
        <p style={{ fontSize: "13px", color: "#94a3b8", margin: 0 }}>Geen verkoper gekoppeld aan deze deal</p>
      </Card>
    </SectionWrap>
  );

  return (
    <SectionWrap title="Verkoper">
      {toast && (
        <div style={{ position: "fixed", bottom: 24, right: 24, background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: 10, fontSize: 13, fontWeight: 600, zIndex: 999, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
          {toast}
        </div>
      )}

      {/* Seller contact */}
      <Card style={{ marginBottom: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
          <div style={{ width: "48px", height: "48px", borderRadius: "50%", background: "linear-gradient(135deg, #10b981, #059669)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: "20px", fontWeight: "700", flexShrink: 0 }}>
            {seller.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div style={{ fontSize: "16px", fontWeight: "700", color: "#0f172a" }}>{seller.name}</div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>Verkoper</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "16px" }}>
          {([
            { icon: "📞", label: "Telefoon", value: seller.phone },
            { icon: "✉️", label: "E-mail",   value: seller.email },
            { icon: "📍", label: "Object",   value: deal.address },
          ] as { icon: string; label: string; value: string | null | undefined }[]).filter(r => r.value).map(row => (
            <div key={row.label} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px" }}>
              <span style={{ fontSize: "16px" }}>{row.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.3px" }}>{row.label}</div>
                <div style={{ fontSize: "13px", color: "#0f172a", fontWeight: "500" }}>{row.value}</div>
              </div>
            </div>
          ))}
        </div>
        {seller.phone && (
          <a href={`https://wa.me/${seller.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", color: "#16a34a", fontSize: "12px", fontWeight: "600", textDecoration: "none" }}>
            WhatsApp sturen
          </a>
        )}
      </Card>

      {/* AI weekrapport generator */}
      <Card>
        <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "4px" }}>
          AI Weekrapport
        </div>
        <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "14px" }}>
          Stuur wekelijks een update naar de verkoper over de voortgang van de verkoop
        </div>
        <button
          onClick={handleGenerateRapport}
          disabled={generating}
          style={{
            width: "100%", padding: "10px 16px",
            background: generating ? "#94a3b8" : "linear-gradient(135deg, #0284c7, #0369a1)",
            color: "#fff", border: "none", borderRadius: "8px",
            fontSize: "13px", fontWeight: "700", cursor: generating ? "default" : "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            fontFamily: "DM Sans, Helvetica Neue, sans-serif",
          }}
        >
          {generating ? "Genereren…" : "✦ Genereer weekrapport"}
        </button>

        {rapport && (
          <div style={{ marginTop: 14 }}>
            <div style={{ background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: 8, padding: "14px 16px", fontSize: "13px", color: "#0f172a", lineHeight: 1.7, whiteSpace: "pre-wrap", marginBottom: 10 }}>
              {rapport}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={handleSaveAsWhatsApp}
                disabled={saved}
                style={{ padding: "7px 14px", background: saved ? "#f0fdf4" : "#0284c7", border: saved ? "1px solid #bbf7d0" : "none", borderRadius: 8, fontSize: 12, fontWeight: 600, color: saved ? "#16a34a" : "#fff", cursor: saved ? "default" : "pointer" }}
              >
                {saved ? "✓ Opgeslagen" : "WhatsApp naar verkoper"}
              </button>
              <button
                onClick={handleGenerateRapport}
                disabled={generating}
                style={{ padding: "7px 14px", background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, fontSize: 12, fontWeight: 600, color: "#64748b", cursor: "pointer" }}
              >
                Opnieuw genereren
              </button>
            </div>
          </div>
        )}
      </Card>
    </SectionWrap>
  );
}

// ─── Documenten ───────────────────────────────────────────────────────────────

const DOCUMENT_TYPES = [
  "Energielabel", "Plattegrond", "Foto's", "Opdracht tot dienstverlening",
  "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Splitsingsakte",
  "VvE documenten", "Gemeentelijke voorzieningen", "Concept koopovereenkomst",
  "Getekend koopovereenkomst", "Hypotheekakte", "Transportakte",
  "Wwft verificatie", "Overig",
];

const DOC_SOURCE: Record<string, string> = {
  "Energielabel": "Realworks", "Foto's": "Zibber", "Plattegrond": "Zibber",
  "Opdracht tot dienstverlening": "Realworks", "Lijst van zaken": "Move.nl",
  "Vragenlijst": "Move.nl", "Eigendomsakte": "Kadaster", "Splitsingsakte": "Kadaster",
  "VvE documenten": "Handmatig", "Gemeentelijke voorzieningen": "Handmatig",
  "Concept koopovereenkomst": "Realworks", "Getekend koopovereenkomst": "Move.nl",
  "Hypotheekakte": "Notaris", "Transportakte": "Notaris",
  "Wwft verificatie": "Move.nl", "Overig": "Handmatig",
};

const STAGE_ORDER: DealStage[] = ["lead","bezichtiging","bod","koopakte","voorwaarden","financiering","overdracht","gesloten"];
function stageAtOrAfter(current: DealStage, target: DealStage) {
  return STAGE_ORDER.indexOf(current) >= STAGE_ORDER.indexOf(target);
}

function expectedDocsForStage(stage: DealStage): string[] {
  const docs = ["Energielabel", "Foto's", "Plattegrond", "Opdracht tot dienstverlening"];
  if (stageAtOrAfter(stage, "koopakte"))
    docs.push("Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst");
  if (stageAtOrAfter(stage, "voorwaarden"))
    docs.push("Getekend koopovereenkomst", "Wwft verificatie");
  if (stageAtOrAfter(stage, "overdracht"))
    docs.push("Hypotheekakte", "Transportakte");
  return docs;
}

function DocumentenSection({ dealId, currentStage, onAdvanceStage }: { dealId: string; currentStage: DealStage; onAdvanceStage: (s: DealStage, msg: string) => Promise<void> }) {
  const [docs, setDocs] = useState<{ id: string; name: string; type: string; signed: boolean; created_at: string }[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [docType, setDocType] = useState(DOCUMENT_TYPES[0]);
  const [docName, setDocName] = useState("");
  const [saving, setSaving] = useState(false);
  const [showVoorwaardenBanner, setShowVoorwaardenBanner] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("documents").select("*").eq("deal_id", dealId).order("created_at", { ascending: false });
    const loaded = (data ?? []) as { id: string; name: string; type: string; signed: boolean; created_at: string }[];
    setDocs(loaded);
    if (currentStage === "koopakte" && loaded.some(d => d.type === "Getekend koopovereenkomst" && d.signed)) {
      setShowVoorwaardenBanner(true);
    }
  }, [dealId, currentStage]);

  useEffect(() => { load(); }, [load]);

  async function handleAdd(typeOverride?: string) {
    const type = typeOverride ?? docType;
    const name = docName.trim() || type;
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from("documents").insert({ owner_id: user.id, deal_id: dealId, name, type, signed: false });
    await load();
    setDocName(""); setShowForm(false); setSaving(false);
  }

  async function handleSign(doc: { id: string; type: string }) {
    const supabase = createClient();
    await supabase.from("documents").update({ signed: true }).eq("id", doc.id);
    await load();
    if (doc.type === "Getekend koopovereenkomst" && currentStage === "koopakte") {
      setShowVoorwaardenBanner(true);
    }
  }

  async function handleAdvanceToVoorwaarden() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await ensureDefaultConditions(supabase, dealId, user.id); // no-op when they already exist
    await onAdvanceStage("voorwaarden", "Fase bijgewerkt naar Voorwaarden");
    setShowVoorwaardenBanner(false);
  }

  const expected = expectedDocsForStage(currentStage);
  const [reminderDrafts, setReminderDrafts] = useState<DraftTarget[] | null>(null);
  const missing = expected.filter(name => !docs.some(d => d.type === name));

  async function openReminder() {
    const supabase = createClient();
    const people = await loadDealPeople(supabase, dealId);
    if (!people) return;
    const targets: DraftTarget[] = [];
    // Listing documents are the seller's; mortgage and transfer documents are the buyer's.
    const buyerDocs = missing.filter(m => ["Hypotheekakte", "Wwft verificatie"].includes(m));
    const sellerDocs = missing.filter(m => !buyerDocs.includes(m));
    for (const [who, list] of [["seller", sellerDocs], ["buyer", buyerDocs]] as const) {
      const ctx = ctxFor(people, who);
      const draft = ctx ? documentReminderDraft(ctx, list) : null;
      const c = who === "buyer" ? people.buyer : people.seller;
      if (draft && c) targets.push({ ...draft, dealId, email: c.email, phone: c.phone, contactId: c.id });
    }
    setReminderDrafts(targets);
  }

  const completeCount = expected.filter(name => docs.some(d => d.type === name)).length;
  const progressPct = expected.length > 0 ? Math.round((completeCount / expected.length) * 100) : 0;

  function docStatus(name: string): "ontbreekt" | "ontvangen" | "ondertekend" {
    const match = docs.find(d => d.type === name);
    if (!match) return "ontbreekt";
    return match.signed ? "ondertekend" : "ontvangen";
  }

  const STATUS_STYLE: Record<string, { bg: string; color: string; border: string }> = {
    ontbreekt:  { bg: "#fef2f2", color: "#ef4444", border: "#fca5a5" },
    ontvangen:  { bg: "#eff6ff", color: "#0284c7", border: "#bae6fd" },
    ondertekend:{ bg: "#f0fdf4", color: "#16a34a", border: "#bbf7d0" },
  };

  const SOURCE_STYLE: Record<string, { bg: string; color: string }> = {
    Realworks: { bg: "#f0f9ff", color: "#0284c7" },
    "Zibber":  { bg: "#faf5ff", color: "#7c3aed" },
    "Move.nl": { bg: "#fff7ed", color: "#f97316" },
    Kadaster:  { bg: "#f0fdf4", color: "#16a34a" },
    Notaris:   { bg: "#fef9c3", color: "#854d0e" },
    Handmatig: { bg: "#f8fafc", color: "#64748b" },
  };

  return (
    <SectionWrap title="Documenten">
      {showVoorwaardenBanner && (
        <div style={{ background: "#faf5ff", border: "1px solid #e9d5ff", borderRadius: "10px", padding: "14px 16px", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "600", color: "#7c3aed", marginBottom: "2px" }}>Koopovereenkomst ondertekend!</div>
            <div style={{ fontSize: "12px", color: "#9333ea" }}>Ga verder naar ontbindende voorwaarden. 3 standaardvoorwaarden worden aangemaakt.</div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
            <button onClick={() => setShowVoorwaardenBanner(false)} style={{ padding: "6px 12px", border: "1px solid #e9d5ff", background: "#fff", borderRadius: "6px", fontSize: "12px", color: "#7c3aed", cursor: "pointer" }}>Later</button>
            <button onClick={handleAdvanceToVoorwaarden} style={{ padding: "6px 12px", background: "#7c3aed", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600", color: "#fff", cursor: "pointer" }}>Naar Voorwaarden →</button>
          </div>
        </div>
      )}

      {/* Progress bar */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: "#64748b" }}>{completeCount} van {expected.length} documenten compleet</span>
          {missing.length > 0 && <button onClick={openReminder} style={{ marginLeft: 10, padding: "3px 9px", fontSize: 11, fontWeight: 600, color: "#0284c7", background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 6, cursor: "pointer" }}>Herinnering opstellen (concept)</button>}
          {reminderDrafts && <DraftReview drafts={reminderDrafts} title="Documentherinnering (concept)" onClose={() => setReminderDrafts(null)} />}
          <span style={{ fontSize: 11, fontWeight: 600, color: "#0284c7" }}>{progressPct}%</span>
        </div>
        <div style={{ height: 6, background: "#f1f5f9", borderRadius: 4, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${progressPct}%`, background: "#0284c7", borderRadius: 4, transition: "width 0.4s" }} />
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
        <button onClick={() => setShowForm(!showForm)} style={{ padding: "7px 14px", background: "#0284c7", border: "none", borderRadius: "8px", color: "#fff", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}>+ Document toevoegen</button>
      </div>

      {showForm && (
        <Card>
          <div style={{ marginBottom: "10px" }}><label style={sectionLbl}>Type</label><select value={docType} onChange={e => setDocType(e.target.value)} style={{ ...sectionInp }}>{DOCUMENT_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
          <div style={{ marginBottom: "12px" }}><label style={sectionLbl}>Naam (optioneel)</label><input value={docName} onChange={e => setDocName(e.target.value)} placeholder={docType} style={sectionInp} /></div>
          <button onClick={() => handleAdd()} disabled={saving} style={{ background: "#0284c7", border: "none", borderRadius: "8px", padding: "9px 16px", fontSize: "13px", fontWeight: "600", color: "#fff", cursor: "pointer", opacity: saving ? 0.5 : 1 }}>{saving ? "Toevoegen…" : "Toevoegen"}</button>
        </Card>
      )}

      {/* Expected document checklist */}
      <div style={{ marginBottom: 16 }}>
        {expected.map((name) => {
          const status = docStatus(name);
          const ss = STATUS_STYLE[status];
          const source = DOC_SOURCE[name] ?? "Handmatig";
          const src = SOURCE_STYLE[source] ?? SOURCE_STYLE["Handmatig"];
          const uploadedDoc = docs.find(d => d.type === name);
          return (
            <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>
                <span style={{ fontSize: 13, color: "#0f172a", fontWeight: 500 }}>{name}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 600, background: src.bg, color: src.color, borderRadius: 20, padding: "2px 8px" }}>{source}</span>
                <span style={{ fontSize: 10, fontWeight: 600, background: ss.bg, color: ss.color, border: `1px solid ${ss.border}`, borderRadius: 20, padding: "2px 8px" }}>{status}</span>
                {status === "ontbreekt" ? (
                  <button onClick={() => handleAdd(name)} style={{ fontSize: 11, fontWeight: 600, color: "#0284c7", background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>Uploaden</button>
                ) : !uploadedDoc?.signed ? (
                  <button onClick={() => handleSign(uploadedDoc!)} style={{ fontSize: 11, fontWeight: 600, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>Ondertekend</button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Additional uploaded docs not in checklist */}
      {docs.filter(d => !expected.includes(d.type)).map(doc => (
        <Card key={doc.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>
            <div>
              <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{doc.name}</div>
              <div style={{ fontSize: "11px", color: doc.signed ? "#16a34a" : "#94a3b8" }}>{doc.signed ? "✓ Ondertekend" : doc.type}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {!doc.signed && (
              <button onClick={() => handleSign(doc)} style={{ padding: "5px 10px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "6px", color: "#16a34a", fontSize: "11px", fontWeight: "600", cursor: "pointer" }}>Ondertekend</button>
            )}
            <span style={{ fontSize: "11px", color: "#94a3b8" }}>{new Date(doc.created_at).toLocaleDateString("nl-NL")}</span>
          </div>
        </Card>
      ))}
    </SectionWrap>
  );
}

// ─── Voorwaarden ──────────────────────────────────────────────────────────────

const LEVEL_STYLE: Record<ReminderLevel, { bg: string; color: string; text: string }> = {
  overdue: { bg: "#fef2f2", color: "#dc2626", text: "Te laat" },
  "1d": { bg: "#fef2f2", color: "#dc2626", text: "≤ 1 werkdag" },
  "2d": { bg: "#fff7ed", color: "#ea580c", text: "≤ 2 werkdagen" },
  "5d": { bg: "#fefce8", color: "#a16207", text: "≤ 5 werkdagen" },
  later: { bg: "#f8fafc", color: "#64748b", text: "Later" },
};
const CONDITION_STATUSES: { value: ConditionStatus; label: string }[] = [
  { value: "open", label: "Open" }, { value: "vervuld", label: "Vervuld" }, { value: "ingeroepen", label: "Ingeroepen (ontbonden)" }, { value: "verlopen", label: "Verlopen" },
];

type DeadlineDeal = Pick<Deal, "id" | "stage" | "koopakte_date" | "waarborgsom_deadline" | "waarborgsom_received" | "notary_date" | "transfer_date">;

function VoorwaardenSection({ dealId, currentStage, onAdvanceStage }: { dealId: string; currentStage: DealStage; onAdvanceStage: (s: DealStage, msg: string) => Promise<void> }) {
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [dealDates, setDealDates] = useState<DeadlineDeal | null>(null);
  const [loadingConds, setLoadingConds] = useState(true);
  const [showFinancieringBanner, setShowFinancieringBanner] = useState(false);
  const today = todayISO();

  const load = useCallback(async () => {
    const supabase = createClient();
    const [loadedConditions, { data: d }] = await Promise.all([
      loadConditions(supabase, { dealIds: [dealId] }).catch(() => [] as Condition[]),
      supabase.from("deals").select("id, stage, koopakte_date, waarborgsom_deadline, waarborgsom_received, notary_date, transfer_date").eq("id", dealId).single(),
    ]);
    const loaded = loadedConditions;
    setConditions(loaded);
    setDealDates((d as DeadlineDeal | null) ?? null);
    setLoadingConds(false);
    if (currentStage === "voorwaarden" && loaded.length > 0 && loaded.every(c => c.status !== "open")) setShowFinancieringBanner(true);
  }, [dealId, currentStage]);

  useEffect(() => { load(); }, [load]);

  async function patchCondition(id: string, patch: ConditionPatch, evidence?: Evidence | null) {
    const supabase = createClient();
    try {
      await updateCondition(supabase, id, patch, evidence);
    } catch (e) {
      alert((e as Error).message);
      return;
    }
    const updated = conditions.map(c => c.id === id ? { ...c, ...patch } : c);
    setConditions(updated);
    setShowFinancieringBanner(currentStage === "voorwaarden" && updated.length > 0 && updated.every(c => c.status !== "open"));
  }

  async function addCondition() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await insertConditions(supabase, [{ deal_id: dealId, owner_id: user.id, type: "overig", deadline: null, note: "Nieuwe voorwaarde" }]).catch((e) => alert((e as Error).message));
    await load();
  }

  /** Ticking a condition needs evidence (A2). Until the afwikkeling tab exists, the agent confirms the date. */
  async function changeStatus(id: string, status: ConditionStatus) {
    let evidence: Evidence | null = null;
    if (status === "vervuld" || status === "ingeroepen") {
      const d = window.prompt(`Op welke datum is deze voorwaarde ${status}? (jjjj-mm-dd)`, today);
      if (!d) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { alert("Gebruik de vorm jjjj-mm-dd."); return; }
      evidence = { kind: "datum", date: d };
    }
    await patchCondition(id, { status }, evidence);
  }

  async function removeCondition(id: string) {
    if (!confirm("Voorwaarde verwijderen?")) return;
    const supabase = createClient();
    try { await deleteCondition(supabase, id); } catch (e) { alert((e as Error).message); return; }
    setConditions(prev => prev.filter(c => c.id !== id));
  }

  async function patchDeal(patch: Partial<Deal>) {
    const supabase = createClient();
    await supabase.from("deals").update(patch).eq("id", dealId);
    setDealDates(prev => (prev ? { ...prev, ...patch } as DeadlineDeal : prev));
  }

  const items = dealDates ? deadlineItemsForDeal(dealDates, conditions, today) : [];
  const dateInput = { ...sectionInp, width: "140px", fontSize: "11px", padding: "5px 8px" };

  return (
    <SectionWrap title="Voorwaarden en deadlines">
      {showFinancieringBanner && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "14px 16px", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "600", color: "#15803d", marginBottom: "2px" }}>Alle voorwaarden zijn afgehandeld</div>
            <div style={{ fontSize: "12px", color: "#16a34a" }}>De deal kan door naar de financiering fase.</div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
            <button onClick={() => setShowFinancieringBanner(false)} style={{ padding: "6px 12px", border: "1px solid #bbf7d0", background: "#fff", borderRadius: "6px", fontSize: "12px", color: "#15803d", cursor: "pointer" }}>Later</button>
            <button onClick={async () => { await onAdvanceStage("financiering", "Fase bijgewerkt naar Financiering"); setShowFinancieringBanner(false); }} style={{ padding: "6px 12px", background: "#16a34a", border: "none", borderRadius: "6px", fontSize: "12px", color: "#fff", cursor: "pointer", fontWeight: 600 }}>Naar financiering →</button>
          </div>
        </div>
      )}

      <Card>
        <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 10 }}>Deadlines (werkdagen: ma-vr, zonder feestdagen)</div>
        {items.length === 0 ? (
          <div style={{ fontSize: 13, color: "#94a3b8" }}>Geen openstaande deadlines. Vul hieronder de datum van de koopakte in.</div>
        ) : items.map(i => {
          const st = LEVEL_STYLE[i.level];
          return (
            <div key={i.id} data-testid="deadline-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid #f1f5f9", fontSize: 13 }}>
              <div>
                <span style={{ fontWeight: 600, color: "#0f172a" }}>{i.label}</span>
                <span style={{ color: "#94a3b8", marginLeft: 8 }}>{new Date(`${i.date}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" })}{i.derived ? " (afgeleid)" : ""}</span>
              </div>
              <span style={{ fontSize: 11, fontWeight: 700, background: st.bg, color: st.color, padding: "3px 9px", borderRadius: 20 }}>{i.workingDaysLeft < 0 ? st.text : `${st.text} · nog ${i.workingDaysLeft} werkd.`}</span>
            </div>
          );
        })}
        {dealDates && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginTop: 14 }}>
            <label style={sectionLbl}>Koopakte getekend<input type="date" value={dealDates.koopakte_date?.slice(0, 10) ?? ""} onChange={e => patchDeal({ koopakte_date: e.target.value || null })} style={dateInput} /></label>
            <label style={sectionLbl}>Waarborgsom uiterlijk<input type="date" value={dealDates.waarborgsom_deadline?.slice(0, 10) ?? ""} onChange={e => patchDeal({ waarborgsom_deadline: e.target.value || null })} style={dateInput} /></label>
            <label style={sectionLbl}>Afspraak notaris<input type="date" value={dealDates.notary_date?.slice(0, 10) ?? ""} onChange={e => patchDeal({ notary_date: e.target.value || null })} style={dateInput} /></label>
            <label style={{ ...sectionLbl, display: "flex", alignItems: "center", gap: 6, marginTop: 18 }}><input type="checkbox" checked={!!dealDates.waarborgsom_received} onChange={e => patchDeal({ waarborgsom_received: e.target.checked })} />Waarborgsom ontvangen</label>
          </div>
        )}
        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 10 }}>Bedenktijd = 3 werkdagen na ondertekening. Waarborgsom zonder eigen datum = 10 werkdagen na ondertekening (standaardaanname).</div>
      </Card>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px" }}>Ontbindende voorwaarden</div>
          <button onClick={addCondition} style={{ padding: "5px 10px", fontSize: 12, fontWeight: 600, color: "#0284c7", background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 6, cursor: "pointer" }}>+ Voorwaarde</button>
        </div>
        {loadingConds ? (
          <div style={{ textAlign: "center", padding: "20px", fontSize: "13px", color: "#94a3b8" }}>Laden…</div>
        ) : conditions.length === 0 ? (
          <div style={{ textAlign: "center", padding: "20px", fontSize: "13px", color: "#94a3b8" }}>Nog geen voorwaarden. Ze worden automatisch aangemaakt zodra de deal naar Koopakte gaat; u kunt ze ook hier toevoegen.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {conditions.map(c => {
              const now = conditionStatusNow(c, today);
              return (
                <div key={c.id} data-testid="condition-row" style={{ display: "grid", gridTemplateColumns: "minmax(150px,1.4fr) 130px 130px 150px auto", gap: 8, alignItems: "center", padding: "10px 12px", background: c.status === "vervuld" ? "#f0fdf4" : now === "verlopen" ? "#fef2f2" : "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px" }}>
                  <div>
                    <select value={c.type} onChange={e => patchCondition(c.id, { type: e.target.value as ConditionType })} style={{ ...sectionInp, fontSize: 12, padding: "5px 8px" }}>
                      {(Object.keys(CONDITION_LABEL) as ConditionType[]).map(t => <option key={t} value={t}>{CONDITION_LABEL[t]}</option>)}
                    </select>
                    {c.type === "overig" && <input value={c.note ?? ""} onChange={e => setConditions(prev => prev.map(x => x.id === c.id ? { ...x, note: e.target.value } : x))} onBlur={e => patchCondition(c.id, { note: e.target.value })} placeholder="Omschrijving" style={{ ...sectionInp, fontSize: 11, padding: "4px 8px", marginTop: 4 }} />}
                  </div>
                  <label style={{ fontSize: 10, color: "#94a3b8" }}>Deadline<input type="date" value={c.deadline?.slice(0, 10) ?? ""} onChange={e => patchCondition(c.id, { deadline: e.target.value || null })} style={dateInput} /></label>
                  <label style={{ fontSize: 10, color: "#94a3b8" }}>Verlengd tot<input type="date" value={c.extended_until?.slice(0, 10) ?? ""} onChange={e => patchCondition(c.id, { extended_until: e.target.value || null })} style={dateInput} /></label>
                  <label style={{ fontSize: 10, color: "#94a3b8" }}>Status{now !== c.status ? " (verlopen)" : ""}
                    <select value={c.status} onChange={e => changeStatus(c.id, e.target.value as ConditionStatus)} style={{ ...sectionInp, fontSize: 12, padding: "5px 8px" }}>
                      {CONDITION_STATUSES.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
                    </select>
                  </label>
                  <button onClick={() => removeCondition(c.id)} aria-label="Verwijderen" style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 16 }}>×</button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </SectionWrap>
  );
}

// ─── Gesprekken ───────────────────────────────────────────────────────────────

interface Note {
  id: string;
  created_at: string;
  content: string;
  trigger_event: string | null;
}

function GesprekkenSection({ dealId }: { dealId: string }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("messages").select("id,created_at,content,trigger_event").eq("deal_id", dealId).eq("channel", "gesprek").order("created_at", { ascending: false });
    setNotes(data ?? []);
  }, [dealId]);

  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!text.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from("messages").insert({ owner_id: user.id, deal_id: dealId, channel: "gesprek", content: text, status: "verzonden", trigger_event: "Notitie" });
    setText(""); await load(); setSaving(false);
  }

  return (
    <SectionWrap title="Gesprekken & Notities">
      <Card>
        <label style={sectionLbl}>Nieuwe notitie</label>
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Sla een gesprek of afspraak op..." rows={3} style={{ ...sectionInp, resize: "vertical", lineHeight: "1.5", marginBottom: "10px" }} />
        <button onClick={handleAdd} disabled={saving || !text.trim()} style={{ background: "#0284c7", border: "none", borderRadius: "8px", padding: "9px 16px", fontSize: "13px", fontWeight: "600", color: "#fff", cursor: "pointer", opacity: saving || !text.trim() ? 0.5 : 1 }}>{saving ? "Opslaan…" : "Toevoegen"}</button>
      </Card>
      {notes.length === 0 ? (
        <Card style={{ textAlign: "center", padding: "32px" }}><p style={{ fontSize: "13px", color: "#94a3b8", margin: 0 }}>Nog geen notities</p></Card>
      ) : notes.map(note => (
        <Card key={note.id} style={{ padding: "12px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
            <span style={{ fontSize: "11px", fontWeight: "600", color: "#94a3b8" }}>{note.trigger_event ?? "Notitie"}</span>
            <span style={{ fontSize: "11px", color: "#94a3b8" }}>{new Date(note.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          </div>
          <p style={{ fontSize: "13px", color: "#0f172a", margin: 0, lineHeight: "1.5" }}>{note.content}</p>
        </Card>
      ))}
    </SectionWrap>
  );
}

// ─── Overdracht ───────────────────────────────────────────────────────────────

interface InvoiceState {
  invoice_created_at: string | null;
  invoice_created_by: string | null;
  invoice_in_move: boolean | null;
  invoice_move_uploaded_at: string | null;
  invoice_move_uploaded_by: string | null;
  invoice_paid: boolean | null;
  invoice_paid_at: string | null;
  created_by_name: string | null;
  move_by_name: string | null;
}

function TimelineStep({
  label, completed, pending, last, children,
}: {
  label: string; completed: boolean; pending?: boolean; last?: boolean; children: React.ReactNode;
}) {
  const dotColor = completed ? "#16a34a" : pending ? "#f97316" : "#d1d5db";
  return (
    <div style={{ display: "flex", gap: 12, paddingBottom: last ? 0 : 20, position: "relative" }}>
      {!last && (
        <div style={{ position: "absolute", left: 5, top: 14, width: 2, bottom: 0, background: completed ? "#16a34a" : "#e8ecf0" }} />
      )}
      <div style={{ width: 12, height: 12, borderRadius: "50%", background: dotColor, flexShrink: 0, marginTop: 3 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" as const, letterSpacing: "0.5px", marginBottom: 4 }}>{label}</div>
        {children}
      </div>
    </div>
  );
}

function OverdrachtSection({ deal, dealId }: { deal: DealWithContacts; dealId: string; currentStage: DealStage; onAdvanceStage: (s: DealStage, msg: string) => Promise<void> }) {
  const [inv, setInv] = useState<InvoiceState>({
    invoice_created_at: null, invoice_created_by: null,
    invoice_in_move: null, invoice_move_uploaded_at: null, invoice_move_uploaded_by: null,
    invoice_paid: null, invoice_paid_at: null,
    created_by_name: null, move_by_name: null,
  });
  const [userId, setUserId] = useState<string | null>(null);

  const loadInvoice = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);

    const { data } = await supabase
      .from("deals")
      .select("invoice_created_at, invoice_created_by, invoice_in_move, invoice_move_uploaded_at, invoice_move_uploaded_by, invoice_paid, invoice_paid_at")
      .eq("id", dealId)
      .single();

    if (!data) return;

    const row = data as Record<string, string | boolean | null>;
    const state: InvoiceState = {
      invoice_created_at:      (row.invoice_created_at as string | null) ?? null,
      invoice_created_by:      (row.invoice_created_by as string | null) ?? null,
      invoice_in_move:         (row.invoice_in_move as boolean | null) ?? null,
      invoice_move_uploaded_at:(row.invoice_move_uploaded_at as string | null) ?? null,
      invoice_move_uploaded_by:(row.invoice_move_uploaded_by as string | null) ?? null,
      invoice_paid:            (row.invoice_paid as boolean | null) ?? null,
      invoice_paid_at:         (row.invoice_paid_at as string | null) ?? null,
      created_by_name: null, move_by_name: null,
    };

    const agentIds = Array.from(new Set([state.invoice_created_by, state.invoice_move_uploaded_by].filter(Boolean))) as string[];
    if (agentIds.length > 0) {
      const { data: agents } = await supabase.from("agents").select("id, name").in("id", agentIds);
      const byId = Object.fromEntries((agents ?? []).map(a => [a.id, a.name]));
      state.created_by_name = state.invoice_created_by ? (byId[state.invoice_created_by] ?? null) : null;
      state.move_by_name    = state.invoice_move_uploaded_by ? (byId[state.invoice_move_uploaded_by] ?? null) : null;
    }

    setInv(state);
  }, [dealId]);

  useEffect(() => { loadInvoice(); }, [loadInvoice]);

  async function markCreated() {
    if (!userId) return;
    const supabase = createClient();
    await supabase.from("deals").update({ invoice_created_at: new Date().toISOString(), invoice_created_by: userId }).eq("id", dealId);
    await loadInvoice();
  }

  async function markInMove() {
    if (!userId) return;
    const supabase = createClient();
    await supabase.from("deals").update({ invoice_in_move: true, invoice_move_uploaded_at: new Date().toISOString(), invoice_move_uploaded_by: userId }).eq("id", dealId);
    await loadInvoice();
  }

  async function markPaid() {
    const supabase = createClient();
    await supabase.from("deals").update({ invoice_paid: true, invoice_paid_at: new Date().toISOString() }).eq("id", dealId);
    await loadInvoice();
  }

  const courtageExcl = (deal.agreed_price ?? 0) * COURTAGE_RATE;
  const courtageIncl = courtageExcl * 1.21;
  const fmt = (n: number) => "€ " + Math.round(n).toLocaleString("nl-NL");
  const fmtNl = (d: string | null) => d ? new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }) : null;

  const daysUntilTransfer = deal.transfer_date
    ? Math.ceil((new Date(deal.transfer_date).getTime() - Date.now()) / 86400000)
    : null;

  const btnPrimary: React.CSSProperties = { padding: "8px 16px", background: "#0284c7", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "DM Sans, Helvetica Neue, sans-serif" };
  const btnOrange: React.CSSProperties  = { ...btnPrimary, background: "#f97316" };
  const btnGhost:  React.CSSProperties  = { ...btnPrimary, background: "#fff", color: "#64748b", border: "1px solid #e8ecf0" };

  return (
    <SectionWrap title="Overdracht">

      {/* ── COURTAGE FACTUUR ── */}
      <Card>
        <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 14 }}>
          Courtage factuur
        </div>

        {/* Bedragen */}
        <div style={{ display: "flex", gap: 24, marginBottom: 20, padding: "12px 14px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e8ecf0" }}>
          <div>
            <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 2 }}>Excl. BTW</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{fmt(courtageExcl)}</div>
          </div>
          <div>
            <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 2 }}>Incl. BTW (21%)</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{fmt(courtageIncl)}</div>
          </div>
        </div>

        {/* Timeline */}
        <TimelineStep label="Stap 1 — Factuur aangemaakt" completed={!!inv.invoice_created_at}>
          {inv.invoice_created_at ? (
            <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500 }}>
              ✓ Aangemaakt door {inv.created_by_name ?? "makelaar"}<br />
              <span style={{ color: "#94a3b8", fontWeight: 400 }}>{fmtNl(inv.invoice_created_at)}</span>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Nog niet aangemaakt</div>
              <button onClick={markCreated} style={btnPrimary}>Factuur aanmaken (demo-koppeling WeFact) →</button>
            </div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 2 — In Move.nl geplaatst" completed={!!inv.invoice_in_move} pending={!!inv.invoice_created_at && !inv.invoice_in_move}>
          {inv.invoice_in_move ? (
            <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500 }}>
              ✓ Geüpload door {inv.move_by_name ?? "makelaar"}<br />
              <span style={{ color: "#94a3b8", fontWeight: 400 }}>{fmtNl(inv.invoice_move_uploaded_at)}</span><br />
              <span style={{ color: "#94a3b8", fontWeight: 400 }}>Notaris kan factuur inzien</span>
            </div>
          ) : inv.invoice_created_at ? (
            <div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Nog niet gedeeld met notaris</div>
              <button onClick={markInMove} style={btnOrange}>Markeer als geüpload →</button>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "#d1d5db" }}>Volgt na aanmaken factuur</div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 3 — Notaris geïnformeerd" completed={!!inv.invoice_in_move}>
          {inv.invoice_in_move ? (
            <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500 }}>
              ✓ Notaris ontvangt factuur automatisch via Move.nl
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "#d1d5db" }}>Volgt na upload naar Move.nl</div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 4 — Courtage ontvangen" completed={!!inv.invoice_paid} last>
          {inv.invoice_paid ? (
            <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500 }}>
              ✓ Ontvangen op {fmtNl(inv.invoice_paid_at)}<br />
              <span style={{ color: "#94a3b8", fontWeight: 400 }}>Via: WeFact (demo-koppeling)</span>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Wordt geboekt bij transport</div>
              <button onClick={markPaid} style={btnGhost}>Markeer als ontvangen</button>
            </div>
          )}
        </TimelineStep>
      </Card>

      {/* ── NOTARIS ── */}
      <Card>
        <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 14 }}>
          Notaris
        </div>

        {deal.notary_name ? (
          <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a", marginBottom: 12 }}>{deal.notary_name}</div>
        ) : (
          <div style={{ fontSize: 13, color: "#94a3b8", fontStyle: "italic", marginBottom: 12 }}>Nog geen notaris gekoppeld</div>
        )}

        {deal.transfer_date && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: 8, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 2 }}>Overdracht datum</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
                {fmtNl(deal.transfer_date)}
              </div>
            </div>
            {daysUntilTransfer !== null && (
              <div style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: daysUntilTransfer <= 7 ? "#ef4444" : daysUntilTransfer <= 14 ? "#f97316" : "#94a3b8" }}>
                Over {daysUntilTransfer} dag{daysUntilTransfer === 1 ? "" : "en"}{daysUntilTransfer <= 7 ? " ⚠️" : ""}
              </div>
            )}
          </div>
        )}

        {!deal.transfer_date && (
          <div style={{ padding: "10px 14px", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: 8, marginBottom: 12, fontSize: 13, color: "#94a3b8" }}>
            Overdracht datum nog niet ingesteld
          </div>
        )}

        <div style={{ fontSize: 10, color: "#94a3b8", fontStyle: "italic", lineHeight: 1.6 }}>
          Notaris wordt automatisch gekoppeld via Move.nl zodra koper een notaris selecteert in hun dossier.
        </div>
      </Card>

    </SectionWrap>
  );
}

// ─── End section components ───────────────────────────────────────────────────

function formatEuro(v: number) {
  return "€ " + v.toLocaleString("nl-NL");
}

function formatDate(d: string | null) {
  if (!d) return "Nog niet ingesteld";
  const parts = d.slice(0, 10).split("-");
  if (parts.length === 3) {
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
  }
  return new Date(d).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

function daysSince(d: string) {
  return Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
}

function daysUntil(d: string) {
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
}


const CATEGORY_COLORS: Record<string, { color: string; bg: string }> = {
  Fotografie:        { color: "#7c3aed", bg: "#f5f3ff" },
  Video:             { color: "#7c3aed", bg: "#f5f3ff" },
  Drone:             { color: "#7c3aed", bg: "#f5f3ff" },
  "Funda plaatsing": { color: "#0284c7", bg: "#f0f9ff" },
  "Funda toppositie":{ color: "#0284c7", bg: "#f0f9ff" },
  "Te Koop bord":    { color: "#f97316", bg: "#fff7ed" },
  Brochure:          { color: "#f97316", bg: "#fff7ed" },
  "Social media":    { color: "#16a34a", bg: "#f0fdf4" },
  Stylist:           { color: "#16a34a", bg: "#f0fdf4" },
  Overig:            { color: "#64748b", bg: "#f8fafc" },
};

const CATEGORIES = ["Fotografie","Video","Drone","Funda plaatsing","Funda toppositie","Te Koop bord","Brochure","Social media","Stylist","Overig"];

interface MarketingCost {
  id: string;
  deal_id: string;
  category: string;
  description: string | null;
  amount: number;
  supplier: string | null;
  date: string;
  created_at: string;
}

function MarketingSection({ deal, dealId }: { deal: DealWithContacts; dealId: string }) {
  const [costs, setCosts] = useState<MarketingCost[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    category: "Fotografie",
    supplier: "",
    amount: "",
    date: new Date().toISOString().split("T")[0],
    description: "",
  });

  const loadCosts = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("marketing_costs")
      .select("*")
      .eq("deal_id", dealId)
      .order("date", { ascending: false });
    setCosts(data ?? []);
  };

  useEffect(() => { loadCosts(); }, [dealId]);

  const totalCosts = costs.reduce((sum, c) => sum + Number(c.amount), 0);
  const courtage = (deal.agreed_price || 0) * COURTAGE_RATE;
  const netto = courtage - totalCosts;
  const margin = courtage > 0 ? (netto / courtage * 100).toFixed(1) : "0.0";
  const fmt = (v: number) => "€ " + v.toLocaleString("nl-NL", { maximumFractionDigits: 0 });

  const daysSinceCreated = Math.floor((Date.now() - new Date(deal.created_at).getTime()) / 86400000);
  const showRoiAlert =
    totalCosts > 500 &&
    (deal.stage === "lead" || deal.stage === "bezichtiging") &&
    daysSinceCreated > 30;

  async function handleAdd() {
    if (!form.amount || isNaN(Number(form.amount))) return;
    setSaving(true);
    const supabase = createClient();
    await supabase.from("marketing_costs").insert({
      deal_id: dealId,
      category: form.category,
      description: form.description || null,
      amount: Number(form.amount),
      supplier: form.supplier || null,
      date: form.date,
    });
    setSaving(false);
    setShowForm(false);
    setForm({ category: "Fotografie", supplier: "", amount: "", date: new Date().toISOString().split("T")[0], description: "" });
    loadCosts();
  }

  async function handleDelete(id: string) {
    const supabase = createClient();
    await supabase.from("marketing_costs").delete().eq("id", id);
    loadCosts();
  }

  return (
    <div style={{ padding: "20px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: "#94a3b8", letterSpacing: "0.15em" }}>MARKETING BUDGET</div>
        <button
          onClick={() => setShowForm((v) => !v)}
          style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 8, padding: "7px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
        >
          + Uitgave toevoegen
        </button>
      </div>

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginBottom: 16 }}>
        {[
          {
            label: "UITGAVEN",
            value: fmt(totalCosts),
            color: totalCosts > courtage * 0.1 ? "#ef4444" : "#0f172a",
            bg: totalCosts > courtage * 0.1 ? "#fef2f2" : "#f8fafc",
            border: totalCosts > courtage * 0.1 ? "#fca5a5" : "#e8ecf0",
          },
          { label: "COURTAGE", value: fmt(courtage), color: "#0284c7", bg: "#f0f9ff", border: "#bae6fd" },
          {
            label: "NETTO MARGE",
            value: fmt(netto) + " (" + margin + "%)",
            color: netto >= 0 ? "#16a34a" : "#ef4444",
            bg: netto >= 0 ? "#f0fdf4" : "#fef2f2",
            border: netto >= 0 ? "#bbf7d0" : "#fca5a5",
          },
        ].map((c) => (
          <div key={c.label} style={{ background: c.bg, border: `1px solid ${c.border}`, borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 9, fontWeight: 600, color: c.color, letterSpacing: "0.08em", marginBottom: 6, textTransform: "uppercase" }}>{c.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: c.color }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* ROI alert */}
      {showRoiAlert && (
        <div style={{ background: "#fef9c3", border: "1px solid #fde047", borderRadius: 8, padding: "12px 14px", marginBottom: 16, fontSize: 13, color: "#854d0e" }}>
          ⚠️ Hoog marketingbudget ({fmt(totalCosts)}) — woning staat al {daysSinceCreated} dagen te koop zonder bod. Overweeg prijsaanpassing of nieuwe marketing aanpak.
        </div>
      )}

      {/* Add form */}
      {showForm && (
        <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 12, padding: 16, marginBottom: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <label style={lbl}>CATEGORIE</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={inp}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>LEVERANCIER</label>
              <input placeholder="Bijv. Zibber, Funda" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} style={inp} />
            </div>
            <div>
              <label style={lbl}>BEDRAG</label>
              <div style={{ display: "flex", alignItems: "center", border: "1px solid #e8ecf0", borderRadius: 8, background: "#fff", overflow: "hidden" }}>
                <span style={{ padding: "9px 10px", fontSize: 13, color: "#64748b", borderRight: "1px solid #e8ecf0" }}>€</span>
                <input type="number" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} style={{ ...inp, border: "none", borderRadius: 0 }} />
              </div>
            </div>
            <div>
              <label style={lbl}>DATUM</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} style={inp} />
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>OMSCHRIJVING (optioneel)</label>
            <input placeholder="Toelichting" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={inp} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleAdd} disabled={saving} style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              {saving ? "Opslaan..." : "Toevoegen"}
            </button>
            <button onClick={() => setShowForm(false)} style={{ background: "transparent", color: "#64748b", border: "1px solid #e8ecf0", borderRadius: 8, padding: "8px 16px", fontSize: 13, cursor: "pointer" }}>
              Annuleren
            </button>
          </div>
        </div>
      )}

      {/* Costs list */}
      {costs.length === 0 ? (
        <div style={{ textAlign: "center", padding: "32px 0", fontSize: 13, color: "#94a3b8" }}>Nog geen marketinguitgaven geregistreerd</div>
      ) : (
        costs.map((c) => {
          const cat = CATEGORY_COLORS[c.category] ?? CATEGORY_COLORS["Overig"];
          return (
            <div key={c.id} style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, padding: "12px 16px", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <span style={{ display: "inline-block", background: cat.bg, color: cat.color, borderRadius: 20, padding: "2px 10px", fontSize: 11, fontWeight: 600, marginBottom: 4 }}>{c.category}</span>
                {c.supplier && <div style={{ fontSize: 11, color: "#94a3b8" }}>{c.supplier}</div>}
              </div>
              <div style={{ textAlign: "right", display: "flex", alignItems: "center", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#ef4444" }}>{"€ " + Number(c.amount).toLocaleString("nl-NL", { maximumFractionDigits: 0 })}</div>
                  <div style={{ fontSize: 10, color: "#94a3b8" }}>{new Date(c.date).toLocaleDateString("nl-NL")}</div>
                </div>
                <button onClick={() => handleDelete(c.id)} style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: 16, cursor: "pointer", lineHeight: 1 }}>×</button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

// ─── Gastenlijst ──────────────────────────────────────────────────────────────

interface Guest {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  budget: string | null;
  interest_level: string | null;
  has_agent: boolean;
  has_mortgage: boolean;
  note: string | null;
  created_at: string;
}

const INTEREST_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  zeer_geinteresseerd: { bg: "#dcfce7", color: "#16a34a", label: "Zeer geïnteresseerd" },
  geinteresseerd:      { bg: "#dbeafe", color: "#1e40af", label: "Geïnteresseerd" },
  neutraal:            { bg: "#f1f5f9", color: "#64748b", label: "Neutraal" },
  niet_geinteresseerd: { bg: "#fee2e2", color: "#991b1b", label: "Niet geïnteresseerd" },
};

function GastenlijstSection({ deal, dealId }: { deal: DealWithContacts; dealId: string }) {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "", phone: "", email: "",
    budget: "Onbekend", interest_level: "neutraal",
    has_agent: false, has_mortgage: false, note: "",
  });

  const loadGuests = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("viewings_guests")
      .select("*")
      .eq("deal_id", dealId)
      .order("created_at", { ascending: false });
    setGuests((data ?? []) as Guest[]);
  };

  useEffect(() => { loadGuests(); }, [dealId]);

  async function openQr() {
    const QRCode = (await import("qrcode")).default;
    const url = `${window.location.origin}/inchecken/${dealId}`;
    const dataUrl = await QRCode.toDataURL(url, { width: 200, margin: 2 });
    setQrDataUrl(dataUrl);
    setShowQr(true);
  }

  async function handleAdd() {
    if (!form.name.trim()) return;
    setSaving(true);
    const supabase = createClient();
    await supabase.from("viewings_guests").insert({
      deal_id: dealId,
      name: form.name.trim(),
      phone: form.phone || null,
      email: form.email || null,
      budget: form.budget,
      interest_level: form.interest_level,
      has_agent: form.has_agent,
      has_mortgage: form.has_mortgage,
      note: form.note || null,
      source: "manual",
      event_date: new Date().toISOString().split("T")[0],
    });
    setSaving(false);
    setShowForm(false);
    setForm({ name: "", phone: "", email: "", budget: "Onbekend", interest_level: "neutraal", has_agent: false, has_mortgage: false, note: "" });
    loadGuests();
  }

  const interested = guests.filter(g => ["geinteresseerd","zeer_geinteresseerd"].includes(g.interest_level ?? ""));
  const hasAgent = guests.filter(g => g.has_agent);

  return (
    <div style={{ padding: "20px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: "#94a3b8", letterSpacing: "0.15em" }}>GASTENLIJST</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={openQr} style={{ padding: "7px 14px", background: "transparent", border: "1px solid #0284c7", borderRadius: 8, color: "#0284c7", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>QR Code</button>
          <button onClick={() => setShowForm(v => !v)} style={{ padding: "7px 14px", background: "#0284c7", border: "none", borderRadius: 8, color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>+ Gast toevoegen</button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 16 }}>
        {[
          { label: "TOTAAL GASTEN",    value: guests.length,      bg: "#f8fafc", color: "#0f172a" },
          { label: "GEÏNTERESSEERD",   value: interested.length,  bg: "#f0fdf4", color: "#16a34a" },
          { label: "HEBBEN MAKELAAR",  value: hasAgent.length,    bg: "#fef2f2", color: "#ef4444" },
        ].map(s => (
          <div key={s.label} style={{ background: s.bg, border: "1px solid #e8ecf0", borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 9, fontWeight: 600, color: "#94a3b8", letterSpacing: "0.08em", marginBottom: 6, textTransform: "uppercase" }}>{s.label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Add form */}
      {showForm && (
        <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 12, padding: 16, marginBottom: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div style={{ gridColumn: "1/-1" }}>
              <label style={lbl}>NAAM *</label>
              <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Voor- en achternaam" style={inp} />
            </div>
            <div><label style={lbl}>TELEFOON</label><input type="tel" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="+31 6 12 34 56 78" style={inp} /></div>
            <div><label style={lbl}>E-MAIL</label><input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="naam@email.nl" style={inp} /></div>
            <div>
              <label style={lbl}>BUDGET</label>
              <select value={form.budget} onChange={e => setForm({...form, budget: e.target.value})} style={inp}>
                {["< €300k","€300-400k","€400-500k","€500-700k","> €700k","Onbekend"].map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>INTERESSE</label>
              <select value={form.interest_level} onChange={e => setForm({...form, interest_level: e.target.value})} style={inp}>
                <option value="zeer_geinteresseerd">Zeer geïnteresseerd</option>
                <option value="geinteresseerd">Geïnteresseerd</option>
                <option value="neutraal">Neutraal</option>
                <option value="niet_geinteresseerd">Niet geïnteresseerd</option>
              </select>
            </div>
          </div>
          <div style={{ display: "flex", gap: 20, marginBottom: 10 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#374151", cursor: "pointer" }}>
              <input type="checkbox" checked={form.has_agent} onChange={e => setForm({...form, has_agent: e.target.checked})} />
              Heeft al een makelaar
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#374151", cursor: "pointer" }}>
              <input type="checkbox" checked={form.has_mortgage} onChange={e => setForm({...form, has_mortgage: e.target.checked})} />
              Hypotheek al geregeld
            </label>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>NOTITIE</label>
            <textarea rows={2} value={form.note} onChange={e => setForm({...form, note: e.target.value})} placeholder="Optionele notitie..." style={{ ...inp, resize: "vertical" }} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleAdd} disabled={saving || !form.name.trim()} style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: saving || !form.name.trim() ? 0.5 : 1 }}>
              {saving ? "Opslaan..." : "Gast toevoegen"}
            </button>
            <button onClick={() => setShowForm(false)} style={{ background: "transparent", border: "1px solid #e8ecf0", color: "#64748b", borderRadius: 8, padding: "8px 16px", fontSize: 13, cursor: "pointer" }}>Annuleren</button>
          </div>
        </div>
      )}

      {/* Guest list */}
      {guests.length === 0 ? (
        <div style={{ textAlign: "center", padding: "32px 0", fontSize: 13, color: "#94a3b8" }}>Nog geen gasten — deel de QR code bij de bezichtiging</div>
      ) : guests.map(g => {
        const ist = INTEREST_STYLE[g.interest_level ?? "neutraal"] ?? INTEREST_STYLE.neutraal;
        return (
          <div key={g.id} style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: 10, padding: "12px 16px", marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{g.name}</span>
              <span style={{ fontSize: 11, fontWeight: 600, background: ist.bg, color: ist.color, borderRadius: 20, padding: "2px 10px" }}>{ist.label}</span>
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>
              {[g.phone, g.email].filter(Boolean).join(" · ")}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {g.budget && g.budget !== "Onbekend" && (
                <span style={{ fontSize: 11, fontWeight: 600, background: "#f0f9ff", color: "#0284c7", borderRadius: 20, padding: "2px 8px" }}>{g.budget}</span>
              )}
              {g.has_agent && (
                <span style={{ fontSize: 11, fontWeight: 600, background: "#fee2e2", color: "#991b1b", borderRadius: 20, padding: "2px 8px" }}>Heeft makelaar</span>
              )}
              {g.has_mortgage && (
                <span style={{ fontSize: 11, fontWeight: 600, background: "#f0fdf4", color: "#16a34a", borderRadius: 20, padding: "2px 8px" }}>Hypotheek klaar</span>
              )}
            </div>
          </div>
        );
      })}

      {/* QR modal */}
      {showQr && (
        <>
          <div onClick={() => setShowQr(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 200 }} />
          <div style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%,-50%)", background: "#fff", borderRadius: 16, padding: 32, maxWidth: 400, width: "90%", zIndex: 201, textAlign: "center" }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>Check-in QR Code</div>
            <div style={{ fontSize: 13, color: "#64748b", marginBottom: 20 }}>{deal.address}</div>
            {qrDataUrl && <img src={qrDataUrl} width={200} height={200} alt="QR code" style={{ display: "block", margin: "0 auto 16px" }} />}
            <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 20 }}>Laat gasten scannen bij binnenkomst</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              <button onClick={() => window.print()} style={{ padding: "8px 16px", background: "#f0f9ff", border: "1px solid #bae6fd", color: "#0284c7", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Print QR code</button>
              <button onClick={() => setShowQr(false)} style={{ padding: "8px 16px", background: "transparent", border: "1px solid #e8ecf0", color: "#64748b", borderRadius: 8, fontSize: 13, cursor: "pointer" }}>Sluit</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface NextAction {
  nr: number;
  title: string;
  sub: string;
  cta: string;
  color: string;
  href?: string;
  section?: string;
}

function getNextActions(stage: string): NextAction[] {
  const s = stage?.toLowerCase();
  if (s === "lead") return [
    { nr: 1, title: "Bezichtiging inplannen",         sub: "Plan een tijdslot in Realworks",                   cta: "Open Realworks →",    color: "#0284c7", href: "https://crm.realworks.nl" },
    { nr: 2, title: "Welkomst WhatsApp verkoper",     sub: "Stel jezelf voor als makelaar",                    cta: "Naar WhatsApp →",     color: "#16a34a", section: "whatsapp" },
    { nr: 3, title: "Foto's bestellen bij Zibber",   sub: "Fotograaf inplannen voor publicatie",               cta: "Open Zibber →",       color: "#7c3aed", href: "https://myzibber.nl" },
  ];
  if (s === "bezichtiging") return [
    { nr: 1, title: "Bezichtiging feedback loggen",   sub: "Na elke bezichtiging — 30 seconden",               cta: "Log feedback →",      color: "#0284c7", section: "bezichtigingen" },
    { nr: 2, title: "Weekrapport naar verkoper",      sub: "Houd verkoper op de hoogte",                       cta: "Genereer rapport →",  color: "#16a34a", section: "verkoper" },
    { nr: 3, title: "Move.nl voortgang checken",      sub: "Zijn vragenlijst en documenten ingevuld?",         cta: "Open Move.nl →",      color: "#f97316", href: "https://move.nl" },
  ];
  if (s === "bod") return [
    { nr: 1, title: "Biedingen bekijken",             sub: "Biedlogboek via Move.nl",                          cta: "Open Move.nl →",      color: "#0284c7", href: "https://move.nl" },
    { nr: 2, title: "Verkoper informeren over bod",   sub: "AI bericht klaar voor goedkeuring",                cta: "Stuur WhatsApp →",    color: "#16a34a", section: "whatsapp" },
    { nr: 3, title: "Koopakte voorbereiden in RW",    sub: "Zodra overeenstemming bereikt",                    cta: "Open Realworks →",    color: "#7c3aed", href: "https://crm.realworks.nl" },
  ];
  if (s === "koopakte") return [
    { nr: 1, title: "Koopakte opstellen in Realworks", sub: "NVM template gebruiken",                          cta: "Open Realworks →",    color: "#0284c7", href: "https://crm.realworks.nl" },
    { nr: 2, title: "Wwft verificatie starten",       sub: "Verplicht voor koopakte fase",                     cta: "Start Wwft →",        color: "#ef4444", section: "wwft" },
    { nr: 3, title: "Tekenafspraak plannen",           sub: "Koper en verkoper uitnodigen",                    cta: "Open Realworks →",    color: "#16a34a", href: "https://crm.realworks.nl" },
  ];
  if (s === "voorwaarden") return [
    { nr: 1, title: "Financieringsdeadline bewaken",  sub: "Follow-up bij hypotheekadviseur",                  cta: "Bekijk deadlines →",  color: "#ef4444", section: "voorwaarden" },
    { nr: 2, title: "Bouwkundige keuring plannen",    sub: "Indien van toepassing",                            cta: "Open Realworks →",    color: "#f97316", href: "https://crm.realworks.nl" },
    { nr: 3, title: "Verkoper informeren voortgang",  sub: "Wekelijkse update",                                cta: "Stuur WhatsApp →",    color: "#16a34a", section: "whatsapp" },
  ];
  if (s === "financiering") return [
    { nr: 1, title: "Hypotheek akkoord bevestigen",   sub: "Bank bevestiging ontvangen?",                      cta: "Markeer akkoord →",   color: "#0284c7", section: "voorwaarden" },
    { nr: 2, title: "Notaris informeren",             sub: "Stuur dossier via Move.nl",                        cta: "Open Move.nl →",      color: "#16a34a", href: "https://move.nl" },
    { nr: 3, title: "Transportdatum bevestigen",      sub: "Afstemmen met notaris",                            cta: "Bekijk overdracht →", color: "#7c3aed", section: "overdracht" },
  ];
  if (s === "overdracht") return [
    { nr: 1, title: "Courtage factuur in Move.nl",    sub: "Notaris heeft factuur nodig voor transport",       cta: "Controleer →",        color: "#ef4444", section: "overdracht" },
    { nr: 2, title: "Eindopname inplannen in RW",     sub: "2 weken voor transport",                           cta: "Open Realworks →",    color: "#f97316", href: "https://crm.realworks.nl" },
    { nr: 3, title: "Koper informeren over transport", sub: "Datum, tijd en notarisadres sturen",              cta: "Stuur WhatsApp →",    color: "#16a34a", section: "whatsapp" },
  ];
  if (s === "gesloten") return [
    { nr: 1, title: "Review vragen aan koper",        sub: "Stuur verzoek via WhatsApp",                       cta: "Stuur verzoek →",     color: "#0284c7", section: "whatsapp" },
    { nr: 2, title: "Jubileum inplannen",             sub: "Automatisch over 1 jaar",                          cta: "Bekijk relaties →",   color: "#7c3aed", href: "/dashboard/relaties" },
    { nr: 3, title: "Dossier archiveren in RW",       sub: "Zet status op overgedragen",                       cta: "Open Realworks →",    color: "#16a34a", href: "https://crm.realworks.nl" },
  ];
  return [];
}

function OverviewSection({
  deal,
  dealId,
  currentStage,
  days,
  setActiveNav,
}: {
  deal: DealWithContacts;
  dealId: string;
  currentStage: DealStage;
  days: number;
  setActiveNav: (nav: SubNav) => void;
}) {
  const [recentMessages, setRecentMessages] = useState<{ created_at: string }[] | null>(null);
  const [viewingCount, setViewingCount] = useState<number>(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const [msgRes, viewRes] = await Promise.all([
        supabase.from("messages").select("created_at").eq("deal_id", dealId).order("created_at", { ascending: false }).limit(1),
        supabase.from("viewings").select("*", { count: "exact", head: true }).eq("deal_id", dealId),
      ]);
      setRecentMessages(msgRes.data ?? []);
      setViewingCount(viewRes.count ?? 0);
    }
    load();
  }, [dealId]);

  const actions = getNextActions(currentStage);
  const price = deal.agreed_price ?? deal.asking_price;
  const isAgreed = ["bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"].includes(currentStage?.toLowerCase());
  const invoiceInMove = (deal as unknown as Record<string, unknown>).invoice_in_move as boolean | null;
  const lastMsg = recentMessages?.[0];
  const contactDays = lastMsg ? daysSince(lastMsg.created_at) : daysSince(deal.created_at);

  function contactBadge(d: number) {
    if (d < 3) return <span style={{ fontSize: "11px", color: "#16a34a" }}>Laatste contact: recent ✓</span>;
    if (d < 7) return <span style={{ fontSize: "11px", color: "#f97316" }}>Laatste contact: {d} dagen geleden</span>;
    return <span style={{ fontSize: "11px", color: "#ef4444" }}>Laatste contact: {d} dagen geleden ⚠️</span>;
  }

  return (
    <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "12px" }}>

      {/* Compact stat pills */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "4px" }}>
        {[
          { label: "Koopsom",  value: price != null ? formatEuro(price) : "—" },
          { label: "Looptijd", value: `${days} dagen` },
          { label: "Status",   value: STAGES.find((s) => s.id === currentStage)?.label ?? "—" },
        ].map((stat) => (
          <div key={stat.label} style={{ background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px", padding: "6px 14px" }}>
            <div style={{ fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.6px" }}>{stat.label}</div>
            <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Section 1: Wat moet nu gebeuren */}
      {actions.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "16px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "14px" }}>Wat moet nu gebeuren?</div>
          {actions.map((action, i) => (
            <div
              key={action.nr}
              style={{ display: "flex", alignItems: "center", gap: "14px", padding: "12px 0", borderBottom: i < actions.length - 1 ? "1px solid #f8fafc" : "none", cursor: "pointer" }}
              onClick={() => { if (action.href) window.open(action.href, "_blank"); else if (action.section) setActiveNav(action.section as SubNav); }}
            >
              <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: action.color + "15", color: action.color, fontSize: "12px", fontWeight: "700", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {action.nr}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{action.title}</div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>{action.sub}</div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); if (action.href) window.open(action.href, "_blank"); else if (action.section) setActiveNav(action.section as SubNav); }}
                style={{ background: action.color + "10", border: "1px solid " + action.color + "25", color: action.color, fontSize: "11px", fontWeight: "600", padding: "5px 12px", borderRadius: "6px", whiteSpace: "nowrap", cursor: "pointer", flexShrink: 0 }}
              >
                {action.cta}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Section 2: 3 cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>

        {/* Verkoper card */}
        <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px", display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" }}>Verkoper</div>
          {deal.seller ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "50%", background: "#7c3aed", color: "#fff", fontWeight: "700", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {deal.seller.name.charAt(0).toUpperCase()}
                </div>
                <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{deal.seller.name}</div>
              </div>
              {deal.seller.phone && <a href={`tel:${deal.seller.phone}`} style={{ fontSize: "12px", color: "#64748b", textDecoration: "none", marginBottom: "4px" }}>{deal.seller.phone}</a>}
              {deal.seller.email && <a href={`mailto:${deal.seller.email}`} style={{ fontSize: "12px", color: "#64748b", textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: "4px" }}>{deal.seller.email}</a>}
              <div style={{ marginTop: "10px" }}>{contactBadge(contactDays)}</div>
              <div style={{ fontSize: "10px", color: "#94a3b8", marginTop: "4px" }}>Move.nl: voortgang gesynchroniseerd</div>
              <button onClick={() => setActiveNav("whatsapp")} style={{ marginTop: "12px", background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "8px 0", fontSize: "12px", fontWeight: "600", cursor: "pointer", width: "100%", textAlign: "center" }}>
                WhatsApp
              </button>
            </>
          ) : (
            <div style={{ fontSize: "11px", color: "#94a3b8", fontStyle: "italic" }}>Nog geen verkoper gekoppeld</div>
          )}
        </div>

        {/* Object card */}
        {(() => {
          const td = deal.transfer_date ? daysUntil(deal.transfer_date) : null;
          return (
            <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px", display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" }}>Object</div>
              {deal.property_type && <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a", textTransform: "capitalize", marginBottom: "4px" }}>{deal.property_type}</div>}
              {(deal.city || deal.postcode) && <div style={{ fontSize: "12px", color: "#64748b", marginBottom: "4px" }}>{[deal.postcode, deal.city].filter(Boolean).join(" ")}</div>}
              {price != null && (
                <div style={{ marginTop: "10px" }}>
                  <div style={{ fontSize: "9px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "2px" }}>{isAgreed ? "Koopsom" : "Vraagprijs"}</div>
                  <div style={{ fontSize: "18px", fontWeight: "700", color: "#0284c7", letterSpacing: "-0.4px" }}>{formatEuro(price)}</div>
                </div>
              )}
              {deal.transfer_date && td !== null && (
                <div style={{ marginTop: "10px" }}>
                  <div style={{ fontSize: "9px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>Overdracht</div>
                  <div style={{ fontSize: "12px", fontWeight: "600", color: "#0f172a", marginBottom: "4px" }}>{formatDate(deal.transfer_date)}</div>
                  <span style={{ display: "inline-block", fontSize: "10px", fontWeight: "600", padding: "2px 8px", borderRadius: "20px", background: td <= 14 ? "#fef2f2" : td <= 30 ? "#fff7ed" : "#f1f5f9", color: td <= 14 ? "#ef4444" : td <= 30 ? "#f97316" : "#64748b" }}>
                    Over {td} dagen
                  </span>
                </div>
              )}
              <div style={{ marginTop: "10px", fontSize: "11px", color: "#94a3b8" }}>
                {viewingCount === 0 ? "Nog geen bezichtigingen" : `${viewingCount} bezichtiging(en) geweest`}
              </div>
            </div>
          );
        })()}

        {/* Notaris card */}
        {(() => {
          const td = deal.transfer_date ? daysUntil(deal.transfer_date) : null;
          return (
            <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px", display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" }}>Notaris</div>
              {deal.notary_name ? (
                <>
                  <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a", marginBottom: "6px" }}>{deal.notary_name}</div>
                  {deal.transfer_date && td !== null && (
                    <div style={{ fontSize: "12px", color: td <= 14 ? "#ef4444" : td <= 30 ? "#f97316" : "#64748b", marginBottom: "8px" }}>
                      Transport over {td} dagen
                    </div>
                  )}
                  <div style={{ marginTop: "10px" }}>
                    <span style={{ display: "inline-block", fontSize: "11px", fontWeight: "600", padding: "4px 10px", borderRadius: "6px", background: invoiceInMove ? "#f0fdf4" : "#fef2f2", color: invoiceInMove ? "#16a34a" : "#ef4444", border: `1px solid ${invoiceInMove ? "#bbf7d0" : "#fecaca"}` }}>
                      {invoiceInMove ? "Factuur in Move.nl ✓" : "Factuur ontbreekt ✗"}
                    </span>
                  </div>
                  <button onClick={() => window.open("https://move.nl")} style={{ marginTop: "12px", background: "#f0f9ff", color: "#0284c7", border: "1px solid #bae6fd", borderRadius: "8px", padding: "8px 0", fontSize: "12px", fontWeight: "600", cursor: "pointer", width: "100%", textAlign: "center" }}>
                    Open Move.nl →
                  </button>
                </>
              ) : (
                <>
                  <div style={{ fontSize: "11px", color: "#94a3b8", fontStyle: "italic" }}>Nog geen notaris gekoppeld</div>
                  <div style={{ fontSize: "10px", color: "#94a3b8", marginTop: "6px" }}>Koper selecteert notaris via Move.nl</div>
                </>
              )}
            </div>
          );
        })()}
      </div>

      {/* Section 3: Koper */}
      {(() => {
        const isEarly = ["lead", "bezichtiging"].includes(currentStage?.toLowerCase());
        if (isEarly && !deal.buyer) {
          return (
            <div style={{ background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px", display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ fontSize: "24px" }}>👤</div>
              <div>
                <div style={{ fontSize: "13px", fontWeight: "600", color: "#64748b" }}>Nog geen koper in beeld</div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "4px" }}>In de {STAGES.find((s) => s.id === currentStage)?.label} fase worden potentiële kopers gevonden via bezichtigingen</div>
              </div>
            </div>
          );
        }
        if (!deal.buyer) return null;
        return (
          <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "14px", display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" }}>Koper</div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "50%", background: "#0284c7", color: "#fff", fontWeight: "700", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {deal.buyer.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{deal.buyer.name}</div>
                {deal.buyer.partner_name && <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>& {deal.buyer.partner_name}</div>}
              </div>
            </div>
            {deal.buyer.phone && <a href={`tel:${deal.buyer.phone}`} style={{ fontSize: "12px", color: "#64748b", textDecoration: "none", marginBottom: "4px" }}>{deal.buyer.phone}</a>}
            {deal.buyer.email && <a href={`mailto:${deal.buyer.email}`} style={{ fontSize: "12px", color: "#64748b", textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: "4px" }}>{deal.buyer.email}</a>}
            <div style={{ marginTop: "10px" }}>{contactBadge(contactDays)}</div>
            <button onClick={() => setActiveNav("whatsapp")} style={{ marginTop: "12px", background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "8px 0", fontSize: "12px", fontWeight: "600", cursor: "pointer", width: "100%", textAlign: "center" }}>
              WhatsApp
            </button>
          </div>
        );
      })()}
    </div>
  );
}

export default function DealDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const dealId = params.dealId as string;

  const [deal, setDeal] = useState<DealWithContacts | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeNav, setActiveNav] = useState<SubNav>("overzicht");

  useEffect(() => {
    const section = searchParams.get("section") as SubNav | null;
    if (section) setActiveNav(section);
  }, [searchParams]);
  const [currentStage, setCurrentStage] = useState<DealStage>("lead");
  const [stageDropdownOpen, setStageDropdownOpen] = useState(false);
  const [stageToast, setStageToast] = useState("");
  const [clientDrafts, setClientDrafts] = useState<DraftTarget[] | null>(null);
  const [closingModal, setClosingModal] = useState(false);
  const [closingLoading, setClosingLoading] = useState(false);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: dealData } = await supabase
        .from("deals")
        .select("*")
        .eq("id", dealId)
        .single();
      if (!dealData) { setLoading(false); return; }
      const [buyerRes, sellerRes] = await Promise.all([
        dealData.buyer_id
          ? supabase.from("contacts").select("name,email,phone").eq("id", dealData.buyer_id).single()
          : Promise.resolve({ data: null }),
        dealData.seller_id
          ? supabase.from("contacts").select("name,email,phone").eq("id", dealData.seller_id).single()
          : Promise.resolve({ data: null }),
      ]);
      setDeal({ ...dealData, buyer: buyerRes.data, seller: sellerRes.data } as DealWithContacts);
      setCurrentStage(dealData.stage as DealStage);
      setLoading(false);
    }
    load();
  }, [dealId]);

  async function handleCloseDeal() {
    if (!deal) return;
    setClosingLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("deals").update({ stage: "gesloten" }).eq("id", dealId);
    if (user) {
      await supabase.from("messages").insert({
        owner_id: user.id,
        deal_id: dealId,
        channel: "whatsapp",
        content: "Gefeliciteerd met jullie nieuwe woning! 🏠 Het was een plezier om jullie te begeleiden. Mocht u nog vragen hebben, staan wij altijd voor u klaar.",
        trigger_event: "Deal gesloten",
        status: "concept",
      });
    }
    if (user?.email) {
      const agentName = user.email.split("@")[0];
      const address = deal.address ?? deal.title;
      const price = deal.agreed_price ?? deal.value ?? 0;
      fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: user.email, subject: `🎉 Deal gesloten: ${address}`, html: dealClosedEmail(agentName, address, price) }),
      }).catch(() => {});
    }
    setClosingModal(false);
    setCurrentStage("gesloten");
    setStageToast("Deal gesloten 🎉");
    setClosingLoading(false);
    setTimeout(() => router.push("/dashboard"), 2000);
  }

  /** After a stage change: create default conditions at Koopakte and offer update drafts for buyer and seller (never sent automatically). */
  async function afterStageChange(newStage: DealStage) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await onStageEntered(supabase, dealId, user.id, newStage).catch(() => {});
    if (!deal) return;
    const address = [deal.address ?? deal.title, deal.city].filter(Boolean).join(", ");
    const agentName = (user?.email ?? "uw makelaar").split("@")[0] ?? "uw makelaar";
    const drafts: DraftTarget[] = [];
    for (const [who, c] of [["buyer", deal.buyer], ["seller", deal.seller]] as const) {
      if (!c) continue;
      const d = stageUpdateDraft(newStage, { recipient: who, recipientName: c.name, address, agentName, transferDate: deal.transfer_date });
      if (d) drafts.push({ ...d, dealId, email: c.email, phone: c.phone });
    }
    setClientDrafts(drafts.length ? drafts : null);
  }

  async function advanceStage(newStage: DealStage, msg: string) {
    const supabase = createClient();
    await supabase.from("deals").update({ stage: newStage }).eq("id", dealId);
    setCurrentStage(newStage);
    void afterStageChange(newStage);
    setStageToast(msg);
    setTimeout(() => setStageToast(""), 3000);
  }

  async function handleStageChange(newStage: DealStage) {
    setCurrentStage(newStage);
    setStageDropdownOpen(false);
    const supabase = createClient();
    await supabase.from("deals").update({ stage: newStage }).eq("id", dealId);
    void afterStageChange(newStage);
    if (newStage === "gesloten" && deal) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user?.email) {
        const agentName = user.email.split("@")[0];
        const address = deal.address ?? deal.title;
        const price = deal.agreed_price ?? deal.value ?? 0;
        fetch("/api/send-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to: user.email, subject: `🎉 Deal gesloten: ${address}`, html: dealClosedEmail(agentName, address, price) }),
        }).catch(() => {});
      }
    }
    const label = STAGES.find((s) => s.id === newStage)?.label ?? newStage;
    setStageToast(`Fase bijgewerkt naar ${label}`);
    setTimeout(() => setStageToast(""), 2500);
  }

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc" }}>
        <span style={{ fontSize: "13px", color: "#94a3b8" }}>Laden…</span>
      </div>
    );
  }

  if (!deal) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc" }}>
        <span style={{ fontSize: "13px", color: "#94a3b8" }}>Deal niet gevonden.</span>
      </div>
    );
  }

  const stageIdx = STAGES.findIndex((s) => s.id === currentStage);
  const badge = STAGE_BADGE[currentStage] ?? STAGE_BADGE.lead;
  const days = daysSince(deal.created_at);


  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Stage toast */}
      {clientDrafts && <DraftReview drafts={clientDrafts} title="Update naar koper en verkoper (concept)" onClose={() => setClientDrafts(null)} />}
      {stageToast && (
        <div style={{ position: "fixed", bottom: "24px", right: "24px", background: "#0f172a", color: "#fff", padding: "12px 18px", borderRadius: "10px", fontSize: "13px", fontWeight: "600", zIndex: 999, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
          {stageToast}
        </div>
      )}

      {/* Top bar */}
      <div style={{ height: "56px", background: "#fff", borderBottom: "1px solid #e8ecf0", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <button onClick={() => router.push("/dashboard")} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8", display: "flex", alignItems: "center", padding: 0 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="15,18 9,12 15,6" /></svg>
          </button>
          <span style={{ fontSize: "18px", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.4px" }}>{deal.address ?? deal.title}</span>
          {deal.city && <span style={{ fontSize: "14px", color: "#94a3b8" }}>{deal.city}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ position: "relative" }}>
            <button
              onClick={() => setStageDropdownOpen((o) => !o)}
              style={{ display: "inline-flex", alignItems: "center", gap: "5px", padding: "4px 10px", borderRadius: "20px", fontSize: "11px", fontWeight: "600", background: badge.bg, color: badge.text, border: "none", cursor: "pointer" }}
            >
              <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: badge.dot }} />
              {STAGES.find((s) => s.id === currentStage)?.label}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: "2px" }}><polyline points="6,9 12,15 18,9" /></svg>
            </button>
            {stageDropdownOpen && (
              <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, background: "#fff", border: "1px solid #e8ecf0", borderRadius: "10px", boxShadow: "0 8px 24px rgba(0,0,0,0.10)", zIndex: 200, minWidth: "180px", padding: "4px" }}>
                {STAGES.map((s) => {
                  const b = STAGE_BADGE[s.id];
                  const active = s.id === currentStage;
                  return (
                    <button
                      key={s.id}
                      onClick={() => handleStageChange(s.id)}
                      style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", padding: "8px 10px", border: "none", borderRadius: "7px", cursor: "pointer", background: active ? "#f8fafc" : "transparent", fontSize: "13px", color: "#0f172a", textAlign: "left" }}
                      onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "#f8fafc"; }}
                      onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                    >
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: b.dot, flexShrink: 0 }} />
                      <span style={{ flex: 1 }}>{s.label}</span>
                      {active && <span style={{ color: "#0284c7", fontSize: "12px" }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {(deal.agreed_price ?? deal.value) != null && (
            <span style={{ fontSize: "16px", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.4px" }}>
              {formatEuro(deal.agreed_price ?? deal.value ?? 0)}
            </span>
          )}
        </div>
      </div>

      {/* Stage progress strip */}
      <div style={{ background: "#fff", borderBottom: "1px solid #e8ecf0", padding: "12px 24px 8px", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {STAGES.map((s, i) => {
            const completed = i < stageIdx;
            const current = i === stageIdx;
            const future = i > stageIdx;
            return (
              <div key={s.id} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", position: "relative" }}>
                {i > 0 && (
                  <div style={{ position: "absolute", left: 0, top: "4px", width: "50%", height: "1px", background: completed || current ? "#0284c7" : "#e2e8f0" }} />
                )}
                {i < STAGES.length - 1 && (
                  <div style={{ position: "absolute", right: 0, top: "4px", width: "50%", height: "1px", background: completed ? "#0284c7" : "#e2e8f0" }} />
                )}
                <div style={{ width: "9px", height: "9px", borderRadius: "50%", zIndex: 1, background: future ? "#e2e8f0" : "#0284c7", boxShadow: current ? "0 0 0 3px rgba(2,132,199,0.15)" : "none", marginBottom: "6px" }} />
                <span style={{ fontSize: "9px", fontWeight: current ? "600" : "400", color: current ? "#0284c7" : completed ? "#64748b" : "#cbd5e1", textAlign: "center" }}>
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>
        <div style={{ textAlign: "right", marginTop: "6px" }}>
          <span style={{ fontSize: "10px", color: "#94a3b8", fontStyle: "italic" }}>Fase wordt automatisch bijgewerkt op basis van acties in de deal</span>
        </div>
      </div>

      {/* Overdracht → close deal banner */}
      {currentStage === "overdracht" && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "14px 20px", margin: "12px 24px 0", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontSize: "13px", color: "#15803d", fontWeight: "500" }}>🎉 Bijna klaar — markeer deze deal als gesloten</span>
          <button
            onClick={() => setClosingModal(true)}
            style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: "8px", padding: "8px 18px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}
          >
            Deal sluiten
          </button>
        </div>
      )}

      {/* Confirmation modal */}
      {closingModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: "14px", padding: "28px", maxWidth: "400px", width: "calc(100% - 48px)", boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", color: "#0f172a", margin: "0 0 12px" }}>Deal afsluiten</h2>
            <p style={{ fontSize: "14px", color: "#64748b", lineHeight: 1.6, margin: "0 0 24px" }}>
              Weet je zeker dat je deze deal wilt markeren als gesloten? Dit start de post-sale automations.
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button
                onClick={() => setClosingModal(false)}
                disabled={closingLoading}
                style={{ padding: "9px 18px", borderRadius: "8px", border: "1px solid #e8ecf0", background: "#fff", color: "#64748b", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}
              >
                Annuleren
              </button>
              <button
                onClick={handleCloseDeal}
                disabled={closingLoading}
                style={{ padding: "9px 18px", borderRadius: "8px", border: "none", background: "#16a34a", color: "#fff", fontSize: "13px", fontWeight: "600", cursor: "pointer", opacity: closingLoading ? 0.6 : 1 }}
              >
                {closingLoading ? "Bezig…" : "Ja, deal sluiten"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {/* Left sub-nav */}
        <div style={{ width: "200px", flexShrink: 0, background: "#fff", borderRight: "1px solid #e8ecf0", padding: "16px 10px", display: "flex", flexDirection: "column", gap: "2px" }}>
          {SUB_NAV.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                style={{
                  display: "flex", alignItems: "center", gap: "8px",
                  padding: "8px 10px", borderRadius: "8px", border: "none", cursor: "pointer",
                  background: active ? "#f0f9ff" : "transparent",
                  color: active ? "#0284c7" : "#64748b",
                  fontSize: "13px", fontWeight: active ? "600" : "400",
                  textAlign: "left", width: "100%",
                }}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Right content */}
        <div style={{ flex: 1, overflowY: "auto", background: "#f8fafc" }}>
          {activeNav === "overzicht" && <OverviewSection deal={deal} dealId={dealId} currentStage={currentStage} days={days} setActiveNav={setActiveNav} />}

          {activeNav === "bezichtigingen" && <BezichtigingenSection dealId={dealId} currentStage={currentStage} onAdvanceStage={advanceStage} />}
          {activeNav === "gastenlijst" && <GastenlijstSection deal={deal} dealId={dealId} />}
          {activeNav === "verkoper" && <VerkoperSection deal={deal} />}
          {activeNav === "documenten" && <DocumentenSection dealId={dealId} currentStage={currentStage} onAdvanceStage={advanceStage} />}
          {activeNav === "marketing" && <MarketingSection deal={deal} dealId={dealId} />}
          {activeNav === "voorwaarden" && <VoorwaardenSection dealId={dealId} currentStage={currentStage} onAdvanceStage={advanceStage} />}
          {activeNav === "wwft" && <WwftSection deal={deal} dealId={dealId} />}
          {activeNav === "whatsapp" && <WhatsAppSection deal={deal} dealId={dealId} />}
          {activeNav === "gesprekken" && <GesprekkenSection dealId={dealId} />}
          {activeNav === "overdracht" && <OverdrachtSection deal={deal} dealId={dealId} currentStage={currentStage} onAdvanceStage={advanceStage} />}
        </div>
      </div>
    </div>
  );
}
