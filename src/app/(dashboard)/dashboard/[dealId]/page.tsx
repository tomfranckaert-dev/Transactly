"use client";

import Link from "next/link";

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
import BiedingenSection from "@/components/deal/BiedingenSection";
import Breadcrumb from "@/components/Breadcrumb";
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
  lead:         { bg: "var(--surface-sunken)", text: "var(--ink-muted)", dot: "var(--ink-muted)" },
  bezichtiging: { bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)" },
  bod:          { bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)" },
  koopakte:     { bg: "var(--petrol-tint)", text: "var(--petrol-strong)", dot: "var(--petrol)" },
  voorwaarden:  { bg: "var(--risk-tint)", text: "var(--risk)", dot: "var(--risk)" },
  financiering: { bg: "var(--deadline-tint)", text: "var(--deadline)", dot: "var(--deadline)" },
  overdracht:   { bg: "var(--done-tint)", text: "var(--done)", dot: "var(--done)" },
  gesloten:     { bg: "var(--surface-sunken)", text: "var(--ink)", dot: "var(--ink-muted)" },
};

type SubNav = "overzicht" | "documenten" | "marketing" | "voorwaarden" | "wwft" | "whatsapp" | "gesprekken" | "overdracht" | "bezichtigingen" | "verkoper" | "gastenlijst" | "biedingen";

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
    id: "biedingen", label: "Biedingen",
    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>,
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
  width: "100%", padding: "9px 12px", border: "1px solid var(--line)", borderRadius: "8px",
  fontSize: "13px", color: "var(--ink)", background: "var(--surface)", outline: "none",
  boxSizing: "border-box", fontFamily: "inherit",
};
const lbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "500", color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

const RISK_EXPLANATION: Record<string, { bg: string; color: string; border: string; text: string }> = {
  laag:   { bg: "var(--done-tint)", color: "var(--done)", border: "var(--line)", text: "Standaard transactie — geen bijzonderheden" },
  middel: { bg: "var(--deadline-tint)", color: "var(--deadline)", border: "var(--deadline)", text: "Verhoogd risico — extra documentatie vereist" },
  hoog:   { bg: "var(--risk-tint)", color: "var(--risk)", border: "var(--line)", text: "Hoog risico — overweeg FIU melding via fiu.nl" },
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
    ? "var(--petrol)"
    : "var(--petrol)";
  const initial = currentContact?.name?.charAt(0)?.toUpperCase() ?? "?";
  const risk = RISK_EXPLANATION[currentForm.risk_score];

  return (
    <div className="py-[20px] px-[24px] max-w-[680px] relative">

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          Opgeslagen ✓
        </div>
      )}

      {/* Header row */}
      <div className="flex items-center justify-between mb-[14px]">
        <span className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">Wwft Dossier</span>
        <span className="py-[4px] px-[10px] rounded-lg text-[11px] font-semibold" style={{ background: compliant ? "var(--done-tint)" : "var(--deadline-tint)", color: compliant ? "var(--done)" : "var(--deadline)" }}>
          {compliant ? "✓ Compliant" : "In behandeling"}
        </span>
      </div>

      {/* Info banner */}
      <div className="bg-petrol-tint border border-line rounded-lg py-[12px] px-[16px] mb-[16px] flex justify-between items-center gap-[16px]">
        <span className="text-[12px] text-petrol-strong leading-[1.5]">
          ✓ Identiteitsverificatie verloopt via Move.nl — koper en verkoper ontvangen een verificatieverzoek via DigiD. Dealflow bewaakt de status en bewaartermijn.
        </span>
        <span className="text-[11px] text-ink-muted whitespace-nowrap">Bewaartermijn: 5 jaar na overdracht</span>
      </div>

      {/* Party tabs */}
      <div className="flex border border-line rounded-lg overflow-hidden mb-[16px]">
        {(["buyer", "seller"] as const).map((p) => {
          const active = activeParty === p;
          return (
            <button key={p} onClick={() => setActiveParty(p)} className="flex-1 p-[10px] text-center text-[13px] cursor-pointer border-0 transition-colors" style={{ fontWeight: active ? "600" : "400", background: active ? "var(--petrol)" : "var(--surface)", color: active ? "var(--on-petrol)" : "var(--ink-muted)" }}>
              {p === "buyer" ? "Koper" : "Verkoper"}
            </button>
          );
        })}
      </div>

      {/* Move.nl verification status card */}
      <div className="bg-surface border border-line rounded-lg p-[16px] mb-[14px]">
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[14px]">Move.nl Verificatiestatus</div>

        {/* Contact name row */}
        <div className="flex items-center gap-[10px] mb-[14px]">
          <div className="w-[40px] h-[40px] rounded-full flex items-center justify-center text-on-petrol text-[16px] font-bold shrink-0" style={{ background: avatarGradient }}>
            {initial}
          </div>
          <div>
            {currentContact?.name
              ? <Link href={`/dashboard/relaties?q=${encodeURIComponent(currentContact.name)}`} className="block text-[14px] font-semibold text-petrol no-underline hover:underline">{currentContact.name}</Link>
              : <div className="text-[14px] font-semibold text-ink">Onbekend</div>}
            <div className="text-[11px] text-ink-muted">{activeParty === "buyer" ? "Koper" : "Verkoper"}</div>
          </div>
        </div>

        {/* Reminder toast */}
        {reminderToast && (
          <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
            Herinnering aangemaakt in WhatsApp inbox ✓
          </div>
        )}

        {/* Verification status */}
        {!mockVerified ? (
          <div className="bg-deadline-tint border border-line rounded-lg py-[12px] px-[14px] mb-[10px]">
            <div className="text-[12px] text-deadline mb-[8px]">
              Verificatieverzoek verstuurd via Move.nl — wacht op DigiD verificatie van {currentContact?.name ?? "de partij"}
            </div>
            <button
              onClick={() => console.log("Resend Move.nl verification for", currentContactId)}
              className="py-[6px] px-[12px] bg-surface border border-line rounded-md text-[11px] text-ink-muted cursor-pointer"
            >
              Opnieuw versturen
            </button>
            <button
              onClick={handleReminder}
              disabled={currentContactId ? reminderSent.has(currentContactId) : false}
              className="block mt-[10px] py-[6px] px-[14px] bg-petrol-tint border border-line rounded-md text-[11px] text-petrol font-semibold" style={{ cursor: currentContactId && reminderSent.has(currentContactId) ? "default" : "pointer", opacity: currentContactId && reminderSent.has(currentContactId) ? 0.6 : 1 }}
            >
              {currentContactId && reminderSent.has(currentContactId) ? "✓ Herinnering aangemaakt" : "Herinnering sturen"}
            </button>
            <div className="mt-[6px] text-[10px] text-ink-muted italic">
              Automatische herinnering wordt verstuurd na 3 dagen geen actie
            </div>
          </div>
        ) : (
          <div className="bg-done-tint border border-line rounded-lg py-[12px] px-[14px] mb-[10px]">
            <div className="text-[12px] text-done mb-[10px]">✓ Geverifieerd via DigiD op {fmtDate(new Date().toISOString())}</div>
            <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[8px]">
              {[
                { label: "Naam",         value: currentContact?.name ?? "—" },
                { label: "Geboortedatum",value: "— (via Move.nl)" },
                { label: "ID type",      value: "Paspoort (via Move.nl)" },
                { label: "ID nummer",    value: "•••••• (via Move.nl)" },
              ].map((f) => (
                <div key={f.label}>
                  <div className="text-[9px] font-semibold text-ink-muted uppercase tracking-[0.5px] mb-[2px]">{f.label}</div>
                  <div className="text-[13px] text-ink">{f.value}</div>
                </div>
              ))}
            </div>
            <div className="text-[10px] text-ink-muted italic">(ontvangen via Move.nl)</div>
          </div>
        )}

        {/* Date timeline */}
        <div className="flex flex-col gap-[6px] mt-[10px] py-[10px] px-[12px] bg-surface-sunken rounded-lg text-[11px]">
          <div className="flex justify-between">
            <span className="text-ink-muted">Verificatieverzoek verstuurd</span>
            <span className="text-ink font-medium">
              {currentEntry?.created_at
                ? new Date(currentEntry.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })
                : deal.created_at
                ? new Date(deal.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })
                : "Onbekend"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">Deadline verificatie</span>
            <span className="font-semibold" style={{ color: (() => {
              const deadline = new Date(deal.created_at);
              deadline.setDate(deadline.getDate() + 14);
              const days = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
              return days <= 3 ? "var(--risk)" : days <= 7 ? "var(--deadline)" : "var(--ink)";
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
            <div className="flex justify-between">
              <span className="text-ink-muted">✓ Geverifieerd op</span>
              <span className="text-done font-semibold">
                {new Date(currentEntry.verified_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}
              </span>
            </div>
          )}
          {currentEntry?.retention_until && (
            <div className="flex justify-between">
              <span className="text-ink-muted">Bewaartermijn t/m</span>
              <span className="text-ink-muted">
                {new Date(currentEntry.retention_until).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}
              </span>
            </div>
          )}
        </div>

        {/* Demo toggle */}
        <button
          onClick={() => setMockVerified(!mockVerified)}
          className="text-[10px] text-ink-muted bg-transparent border-0 cursor-pointer p-0"
        >
          [Demo] Toggle verificatiestatus
        </button>
      </div>

      {/* Risk assessment card */}
      <div className="bg-surface border border-line rounded-lg p-[16px] mb-[14px]">
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[4px]">Risicobeoordeling Makelaar</div>
        <div className="text-[11px] text-ink-muted mb-[14px]">In te vullen door de makelaar — eigen professionele beoordeling</div>

        <div className="mb-[12px]">
          <label style={lbl}>Risicoscore</label>
          <select value={currentForm.risk_score} onChange={(e) => setCurrentForm((f) => ({ ...f, risk_score: e.target.value as WwftForm["risk_score"] }))} className="w-full" style={{ ...inp }}>
            <option value="laag">Laag</option>
            <option value="middel">Middel</option>
            <option value="hoog">Hoog</option>
          </select>
          <div className="rounded-lg py-[10px] px-[12px] text-[11px] mt-[8px]" style={{ background: risk.bg, border: `1px solid ${risk.border}`, color: risk.color }}>
            {risk.text}
          </div>
        </div>

        <div
          onClick={() => setCurrentForm((f) => ({ ...f, pep_check: !f.pep_check }))}
          className="flex items-start gap-[10px] py-[10px] px-[14px] bg-surface-sunken border border-line rounded-lg mb-[8px] cursor-pointer"
        >
          <input type="checkbox" checked={currentForm.pep_check} onChange={() => {}} className="w-[16px] h-[16px] [accent-color:var(--petrol)] cursor-pointer mt-[2px] shrink-0" />
          <div>
            <div className="text-[13px] font-medium text-ink">PEP — Politiek Prominent Persoon</div>
            <div className="text-[11px] text-ink-muted mt-[2px]">Vink aan indien {currentContact?.name ?? "deze partij"} een politiek prominente functie bekleedt of heeft bekleed</div>
          </div>
        </div>

        <div
          onClick={() => setCurrentForm((f) => ({ ...f, sanctions_check: !f.sanctions_check }))}
          className="flex items-start gap-[10px] py-[10px] px-[14px] bg-surface-sunken border border-line rounded-lg cursor-pointer"
        >
          <input type="checkbox" checked={currentForm.sanctions_check} onChange={() => {}} className="w-[16px] h-[16px] [accent-color:var(--petrol)] cursor-pointer mt-[2px] shrink-0" />
          <div>
            <div className="text-[13px] font-medium text-ink">Sanctielijst gecontroleerd en vrij</div>
            <div className="text-[11px] text-ink-muted mt-[2px]">Bevestig dat u de EU sanctielijst heeft geraadpleegd en geen treffer gevonden</div>
          </div>
        </div>
      </div>

      {/* Herkomst vermogen — buyer only */}
      {activeParty === "buyer" && (
        <div className="bg-surface border border-line rounded-lg p-[16px] mb-[14px]">
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[4px]">Herkomst Vermogen</div>
          <div className="text-[11px] text-ink-muted mb-[14px]">Wettelijk verplicht vast te leggen o.g.v. Wwft artikel 3</div>

          <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[10px]">
            <div className="[grid-column:1_/_-1]">
              <label style={lbl}>Financieringsvorm</label>
              <select value={currentForm.financing_type} onChange={(e) => setCurrentForm((f) => ({ ...f, financing_type: e.target.value }))} className="w-full" style={{ ...inp }}>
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
                <div className="relative">
                  <span className="absolute left-[12px] top-[50%] [transform:translateY(-50%)] text-[13px] text-ink-muted">€</span>
                  <input type="number" value={currentForm.mortgage_amount} onChange={(e) => setCurrentForm((f) => ({ ...f, mortgage_amount: e.target.value }))} placeholder="350000" className="pl-[26px]" style={{ ...inp }} />
                </div>
              </div>
            )}

            {showsEigenMiddelen && (
              <div style={{ gridColumn: showsHypotheek ? "1 / -1" : "auto" }}>
                <label style={lbl}>Eigen middelen</label>
                <div className="relative">
                  <span className="absolute left-[12px] top-[50%] [transform:translateY(-50%)] text-[13px] text-ink-muted">€</span>
                  <input type="number" value={currentForm.own_funds} onChange={(e) => setCurrentForm((f) => ({ ...f, own_funds: e.target.value }))} placeholder="50000" className="pl-[26px]" style={{ ...inp }} />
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
              className="resize-y leading-[1.5] w-full" style={{ ...inp }}
            />
          </div>
        </div>
      )}

      {/* FIU card */}
      <div className="bg-surface border border-line rounded-lg py-[14px] px-[16px] mb-[14px]">
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">FIU — Ongebruikelijke Transacties</div>
        {currentForm.risk_score === "laag" ? (
          <div className="text-[12px] text-done">✓ Geen aanleiding voor FIU melding</div>
        ) : (
          <div>
            <div className="bg-deadline-tint border border-deadline rounded-lg py-[10px] px-[12px] text-[12px] text-deadline mb-[6px]">
              Verhoogd risico — overweeg melding bij FIU-Nederland via fiu.nl
            </div>
            <a href="https://www.fiu.nl" target="_blank" rel="noopener noreferrer" className="text-[11px] text-petrol no-underline inline-block">
              FIU-Nederland →
            </a>
          </div>
        )}
      </div>

      {/* Save button */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="w-full bg-petrol border-0 rounded-lg p-[12px] text-[14px] font-bold text-on-petrol cursor-pointer mb-[8px]" style={{ opacity: saving ? 0.6 : 1 }}
      >
        {saving ? "Opslaan…" : "Risicobeoordeling opslaan"}
      </button>

      {/* Export button */}
      <button
        onClick={() => console.log("wwft export", { buyerEntry, sellerEntry, buyerForm, sellerForm })}
        className="w-full bg-surface border border-line rounded-lg p-[10px] text-[13px] text-ink-muted cursor-pointer"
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
  concept:   { bg: "var(--deadline-tint)", color: "var(--deadline)", label: "Concept" },
  gepland:   { bg: "var(--petrol-tint)", color: "var(--petrol-strong)", label: "Gepland" },
  verzonden: { bg: "var(--done-tint)", color: "var(--done)", label: "Verzonden" },
  mislukt:   { bg: "var(--risk-tint)", color: "var(--risk)", label: "Mislukt" },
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
    <div className="bg-surface rounded-lg py-[14px] px-[16px] mb-[8px]" style={{ border: `1px solid ${isPending ? "var(--line)" : "var(--line)"}`, borderLeft: `4px solid ${isPending ? "var(--deadline)" : "var(--done)"}` }}>
      <div className="flex items-start justify-between mb-[8px]">
        <div>
          <div className="text-[13px] font-semibold text-ink">{recipient?.name ?? "Onbekend"}</div>
          {msg.trigger_event && <div className="text-[11px] text-ink-muted mt-[2px]">{msg.trigger_event}</div>}
        </div>
        <span className="py-[3px] px-[8px] rounded-lg text-[11px] font-semibold shrink-0" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
      </div>

      {editing ? (
        <div className="mb-[8px]">
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full py-[10px] px-[14px] border border-petrol rounded-lg text-[12px] text-ink resize-y min-h-[70px] box-border outline-none leading-[1.5]"
          />
          <button onClick={handleSaveEdit} className="mt-[6px] py-[5px] px-[12px] bg-petrol text-on-petrol border-0 rounded-md text-[11px] font-semibold cursor-pointer">Opslaan</button>
        </div>
      ) : (
        <div className="bg-done-tint rounded-sm py-[10px] px-[14px] text-[12px] text-ink max-w-[85%] leading-[1.5]" style={{ marginBottom: isPending ? 10 : 0 }}>
          {editText}
        </div>
      )}

      {confirming && (
        <div className="bg-risk-tint border border-line rounded-lg py-[10px] px-[14px] my-[8px] mx-0">
          <div className="text-[12px] font-semibold text-risk mb-[8px]">Weet je zeker dat je dit bericht wilt verwijderen?</div>
          <div className="flex gap-[8px]">
            <button onClick={handleDelete} className="py-[4px] px-[10px] bg-risk text-on-petrol border-0 rounded-md text-[11px] font-semibold cursor-pointer">Ja, verwijderen</button>
            <button onClick={() => setConfirming(false)} className="py-[4px] px-[10px] bg-surface text-ink-muted border border-line rounded-md text-[11px] font-semibold cursor-pointer">Annuleren</button>
          </div>
        </div>
      )}

      {isPending && !done && (
        <div className="flex gap-[6px]">
          <button onClick={handleApprove} disabled={approving} className="py-[7px] px-[14px] bg-done text-on-petrol border-0 rounded-lg text-[12px] font-bold cursor-pointer" style={{ opacity: approving ? 0.7 : 1 }}>
            {approving ? "Versturen…" : "✓ Goedkeuren"}
          </button>
          <button onClick={() => { setEditing(!editing); setConfirming(false); }} className="py-[7px] px-[14px] bg-surface text-ink-muted border border-line rounded-lg text-[12px] font-semibold cursor-pointer">Aanpassen</button>
          <button onClick={() => { setConfirming(true); setEditing(false); }} className="py-[7px] px-[14px] bg-surface text-risk border border-line rounded-lg text-[12px] font-semibold cursor-pointer">✗ Verwijderen</button>
        </div>
      )}
      {done && (
        <div className="text-[12px] text-done font-semibold mt-[4px]">✓ Verstuurd!</div>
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
    width: "100%", padding: "9px 12px", border: "1px solid var(--line)", borderRadius: "8px",
    fontSize: "13px", color: "var(--ink)", background: "var(--surface)", outline: "none",
    boxSizing: "border-box", fontFamily: "inherit",
  };

  return (
    <div className="py-[20px] px-[24px] max-w-[640px]">
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          Opgeslagen ✓
        </div>
      )}

      {/* 1. Header */}
      <div className="flex items-center justify-between mb-[16px]">
        <div className="flex items-center gap-[12px]">
          <span className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">WhatsApp</span>
          <button onClick={() => router.push("/dashboard/whatsapp")} className="bg-transparent border-0 text-[12px] text-petrol font-semibold cursor-pointer p-0">
            Naar inbox →
          </button>
        </div>
        <button onClick={() => setShowCompose(!showCompose)} className="py-[7px] px-[14px] bg-petrol border-0 rounded-lg text-on-petrol text-[12px] font-semibold cursor-pointer">
          + Bericht opstellen
        </button>
      </div>

      {/* 2. Compose form */}
      {showCompose && (
        <div className="bg-petrol-tint border border-line rounded-lg p-[16px] mb-[16px]">
          <div className="text-[10px] font-bold text-petrol-strong uppercase tracking-[0.8px] mb-[12px]">Nieuw bericht</div>

          <div className="mb-[10px]">
            <label className="block text-[10px] font-medium text-petrol-strong uppercase tracking-[0.6px] mb-[6px]">Ontvanger</label>
            <select value={recipientId} onChange={(e) => setRecipientId(e.target.value)} style={inpStyle}>
              {recipients.map((r) => (
                <option key={r.id} value={r.id}>{r.label}: {r.name}</option>
              ))}
            </select>
          </div>

          <div className="mb-[8px]">
            <label className="block text-[10px] font-medium text-petrol-strong uppercase tracking-[0.6px] mb-[6px]">Bericht</label>
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Typ je bericht of maak een concept"
              rows={4}
              className="resize-y leading-[1.5]" style={{ ...inpStyle }}
            />
          </div>

          <div className="flex gap-[8px] items-center mb-[12px]">
            <button onClick={handleGenerateAI} disabled={generatingAI} className="py-[6px] px-[12px] bg-surface border border-line rounded-md text-[11px] text-petrol cursor-pointer font-medium" style={{ opacity: generatingAI ? 0.6 : 1 }}>
              {generatingAI ? "Concept maken…" : "Concept maken"}
            </button>
          </div>

          <button onClick={handleSave} disabled={saving || !messageText.trim()} className="w-full bg-petrol border-0 rounded-lg p-[10px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving || !messageText.trim() ? 0.5 : 1 }}>
            {saving ? "Opslaan…" : "Opslaan"}
          </button>
        </div>
      )}

      {/* 3/4. Message list or empty state */}
      {messages.length === 0 ? (
        <div className="bg-surface border border-line rounded-lg py-[48px] px-[24px] text-center">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0 mx-auto mb-[12px]"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          <div className="text-[14px] text-ink-muted mb-[16px]">Nog geen berichten voor deze deal</div>
          <button onClick={() => setShowCompose(true)} className="py-[8px] px-[16px] bg-petrol border-0 rounded-lg text-on-petrol text-[13px] font-semibold cursor-pointer">
            + Eerste bericht opstellen
          </button>
        </div>
      ) : (
        <div className="flex flex-col">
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
  width: "100%", padding: "9px 12px", border: "1px solid var(--line)", borderRadius: "8px",
  fontSize: "13px", color: "var(--ink)", background: "var(--surface)", outline: "none",
  boxSizing: "border-box", fontFamily: "inherit",
};
const sectionLbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "500", color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

function SectionWrap({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-[20px] px-[24px] max-w-[680px]">
      <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[16px]">{title}</div>
      {children}
    </div>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="bg-surface border border-line rounded-lg py-[16px] px-[20px] mb-[12px]" style={{ ...style }}>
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
      {toast && <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">Opgeslagen ✓</div>}
      {showBodBanner && (
        <div className="bg-deadline-tint border border-line rounded-lg py-[14px] px-[16px] mb-[12px] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-semibold text-deadline mb-[2px]">Goede match! Bod bespreken?</div>
            <div className="text-[12px] text-deadline">Een bezichtiging scoorde 4+ sterren. Wil je de fase naar Bod zetten?</div>
          </div>
          <div className="flex gap-[8px] shrink-0">
            <button onClick={() => setShowBodBanner(false)} className="py-[6px] px-[12px] border border-line bg-surface rounded-md text-[12px] text-deadline cursor-pointer">Later</button>
            <button onClick={async () => { await onAdvanceStage("bod", "Fase bijgewerkt naar Bod"); setShowBodBanner(false); }} className="py-[6px] px-[12px] bg-deadline border-0 rounded-md text-[12px] font-semibold text-on-petrol cursor-pointer">Ja, zet naar Bod →</button>
          </div>
        </div>
      )}
      {feedbackDrafts && (feedbackDrafts.length > 0
        ? <DraftReview drafts={feedbackDrafts} title="Feedbackverzoek na bezichtiging (concept)" onClose={() => setFeedbackDrafts(null)} />
        : <div className="bg-deadline-tint border border-line rounded-lg p-[12px] text-[12px] text-deadline mb-[12px]">Geen koper gekoppeld aan deze deal: er is geen ontvanger voor het feedbackverzoek. <button onClick={() => setFeedbackDrafts(null)} className="bg-transparent border-0 text-petrol cursor-pointer">Sluiten</button></div>)}
      <div className="flex flex-wrap justify-end gap-[8px] mb-[12px]">
        <Link href={`/dashboard/${dealId}/weekrapport`} className="py-[7px] px-[14px] bg-surface border border-line rounded-lg text-ink text-[12px] font-semibold no-underline">Weekrapport verkoper</Link>
        <button onClick={openFeedbackRequest} className="py-[7px] px-[14px] bg-surface border border-line rounded-lg text-petrol text-[12px] font-semibold cursor-pointer">Feedbackverzoek opstellen</button>
        <button onClick={() => setShowForm(!showForm)} className="py-[7px] px-[14px] bg-petrol border-0 rounded-lg text-on-petrol text-[12px] font-semibold cursor-pointer">+ Bezichtiging plannen</button>
      </div>
      {showForm && (
        <Card>
          <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[10px]">
            <div><label style={sectionLbl}>Datum</label><input type="date" value={date} onChange={e => setDate(e.target.value)} style={sectionInp} /></div>
            <div><label style={sectionLbl}>Tijd</label><input type="time" value={time} onChange={e => setTime(e.target.value)} style={sectionInp} /></div>
          </div>
          <div className="mb-[10px]"><label style={sectionLbl}>Feedback koper</label><textarea value={feedback} onChange={e => setFeedback(e.target.value)} placeholder="Bijv. interesse, opmerkingen..." rows={3} className="resize-y leading-[1.5]" style={{ ...sectionInp }} /></div>
          <div className="mb-[14px]">
            <label style={sectionLbl}>Beoordeling</label>
            <div className="flex gap-[6px]">
              {[1, 2, 3, 4, 5].map(s => (
                <button key={s} onClick={() => setRating(s === rating ? 0 : s)} className="w-[32px] h-[32px] rounded-md border border-line cursor-pointer text-[16px] leading-[1]" style={{ background: s <= rating ? "var(--deadline)" : "var(--surface-sunken)", color: s <= rating ? "var(--on-petrol)" : "var(--ink-muted)" }}></button>
              ))}
            </div>
          </div>
          <button onClick={handleSave} disabled={saving || !date} className="bg-petrol border-0 rounded-lg py-[9px] px-[16px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving || !date ? 0.5 : 1 }}>{saving ? "Opslaan…" : "Opslaan"}</button>
        </Card>
      )}
      {items.length === 0 && !showForm ? (
        <Card style={{ textAlign: "center", padding: "40px" }}><p className="text-[13px] text-ink-muted m-0">Nog geen bezichtigingen gepland</p></Card>
      ) : items.map(item => (
        <Card key={item.id}>
          <div className="flex justify-between items-start">
            <div>
              <div className="text-[14px] font-semibold text-ink mb-[4px]">
                {new Date(item.date).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}
                {item.time && <span className="text-[13px] text-ink-muted font-normal ml-[8px]">om {item.time}</span>}
              </div>
              {item.feedback && <div className="text-[12px] text-ink-muted leading-[1.5]">{item.feedback}</div>}
              {item.rating && <div className="text-[13px] text-deadline mt-[4px]">{"".repeat(item.rating)}{"".repeat(5 - item.rating)}</div>}
            </div>
            <span className="text-[10px] text-ink-muted whitespace-nowrap ml-[12px]">{new Date(item.created_at).toLocaleDateString("nl-NL")}</span>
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
        <p className="text-[13px] text-ink-muted m-0">Geen verkoper gekoppeld aan deze deal</p>
      </Card>
    </SectionWrap>
  );

  return (
    <SectionWrap title="Verkoper">
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          {toast}
        </div>
      )}

      {/* Seller contact */}
      <Card style={{ marginBottom: "12px" }}>
        <div className="flex items-center gap-[12px] mb-[16px]">
          <div className="w-[48px] h-[48px] rounded-full bg-petrol flex items-center justify-center text-on-petrol text-[20px] font-bold shrink-0">
            {seller.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="text-[16px] font-bold text-ink">{seller.name}</div>
            <div className="text-[11px] text-ink-muted">Verkoper</div>
          </div>
        </div>
        <div className="flex flex-col gap-[10px] mb-[16px]">
          {([
            { icon: "", label: "Telefoon", value: seller.phone },
            { icon: "", label: "E-mail",   value: seller.email },
            { icon: "", label: "Object",   value: deal.address },
          ] as { icon: string; label: string; value: string | null | undefined }[]).filter(r => r.value).map(row => (
            <div key={row.label} className="flex items-center gap-[12px] py-[10px] px-[14px] bg-surface-sunken border border-line rounded-lg">
              <span className="text-[16px]">{row.icon}</span>
              <div className="flex-1">
                <div className="text-[10px] text-ink-muted uppercase tracking-[0.3px]">{row.label}</div>
                <div className="text-[13px] text-ink font-medium">{row.value}</div>
              </div>
            </div>
          ))}
        </div>
        {seller.phone && (
          <a href={`https://wa.me/${seller.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-[6px] py-[7px] px-[14px] bg-done-tint border border-line rounded-lg text-done text-[12px] font-semibold no-underline">
            WhatsApp sturen
          </a>
        )}
      </Card>

      {/* Seller update message (concept, approved before sending) */}
      <Card>
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[4px]">
          Update aan verkoper
        </div>
        <div className="text-[11px] text-ink-muted mb-[14px]">
          Stuur wekelijks een update naar de verkoper over de voortgang van de verkoop
        </div>
        <button
          onClick={handleGenerateRapport}
          disabled={generating}
          className="w-full py-[10px] px-[16px] text-on-petrol border-0 rounded-lg text-[13px] font-bold flex items-center justify-center gap-[8px]" style={{ background: generating ? "var(--ink-muted)" : "var(--petrol)", cursor: generating ? "default" : "pointer" }}
        >
          {generating ? "Concept maken…" : "Concept update maken"}
        </button>

        {rapport && (
          <div className="mt-[14px]">
            <div className="bg-surface-sunken border border-line rounded-lg py-[14px] px-[16px] text-[13px] text-ink leading-[1.7] whitespace-pre-wrap mb-[10px]">
              {rapport}
            </div>
            <div className="flex gap-[8px]">
              <button
                onClick={handleSaveAsWhatsApp}
                disabled={saved}
                className="py-[7px] px-[14px] rounded-lg text-[12px] font-semibold" style={{ background: saved ? "var(--done-tint)" : "var(--petrol)", border: saved ? "1px solid var(--line)" : "none", color: saved ? "var(--done)" : "var(--on-petrol)", cursor: saved ? "default" : "pointer" }}
              >
                {saved ? "✓ Opgeslagen" : "WhatsApp naar verkoper"}
              </button>
              <button
                onClick={handleGenerateRapport}
                disabled={generating}
                className="py-[7px] px-[14px] bg-surface border border-line rounded-lg text-[12px] font-semibold text-ink-muted cursor-pointer"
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
    ontbreekt:  { bg: "var(--risk-tint)", color: "var(--risk)", border: "var(--line)" },
    ontvangen:  { bg: "var(--petrol-tint)", color: "var(--petrol)", border: "var(--line)" },
    ondertekend:{ bg: "var(--done-tint)", color: "var(--done)", border: "var(--line)" },
  };

  const SOURCE_STYLE: Record<string, { bg: string; color: string }> = {
    Realworks: { bg: "var(--petrol-tint)", color: "var(--petrol)" },
    "Zibber":  { bg: "var(--petrol-tint)", color: "var(--petrol)" },
    "Move.nl": { bg: "var(--deadline-tint)", color: "var(--deadline)" },
    Kadaster:  { bg: "var(--done-tint)", color: "var(--done)" },
    Notaris:   { bg: "var(--deadline-tint)", color: "var(--deadline)" },
    Handmatig: { bg: "var(--surface-sunken)", color: "var(--ink-muted)" },
  };

  return (
    <SectionWrap title="Documenten">
      {showVoorwaardenBanner && (
        <div className="bg-petrol-tint border border-line rounded-lg py-[14px] px-[16px] mb-[12px] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-semibold text-petrol mb-[2px]">Koopovereenkomst ondertekend!</div>
            <div className="text-[12px] text-petrol">Ga verder naar ontbindende voorwaarden. 3 standaardvoorwaarden worden aangemaakt.</div>
          </div>
          <div className="flex gap-[8px] shrink-0">
            <button onClick={() => setShowVoorwaardenBanner(false)} className="py-[6px] px-[12px] border border-line bg-surface rounded-md text-[12px] text-petrol cursor-pointer">Later</button>
            <button onClick={handleAdvanceToVoorwaarden} className="py-[6px] px-[12px] bg-petrol border-0 rounded-md text-[12px] font-semibold text-on-petrol cursor-pointer">Naar Voorwaarden →</button>
          </div>
        </div>
      )}

      {/* Progress bar */}
      <div className="mb-[16px]">
        <div className="flex justify-between items-center mb-[6px]">
          <span className="text-[11px] text-ink-muted">{completeCount} van {expected.length} documenten compleet</span>
          {missing.length > 0 && <button onClick={openReminder} className="ml-[10px] py-[3px] px-[9px] text-[11px] font-semibold text-petrol bg-petrol-tint border border-line rounded-md cursor-pointer">Herinnering opstellen (concept)</button>}
          {reminderDrafts && <DraftReview drafts={reminderDrafts} title="Documentherinnering (concept)" onClose={() => setReminderDrafts(null)} />}
          <span className="text-[11px] font-semibold text-petrol">{progressPct}%</span>
        </div>
        <div className="h-[6px] bg-surface-sunken rounded-sm overflow-hidden">
          <div className="h-full bg-petrol rounded-sm transition-colors" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="flex justify-end mb-[12px]">
        <button onClick={() => setShowForm(!showForm)} className="py-[7px] px-[14px] bg-petrol border-0 rounded-lg text-on-petrol text-[12px] font-semibold cursor-pointer">+ Document toevoegen</button>
      </div>

      {showForm && (
        <Card>
          <div className="mb-[10px]"><label style={sectionLbl}>Type</label><select value={docType} onChange={e => setDocType(e.target.value)} style={{ ...sectionInp }}>{DOCUMENT_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
          <div className="mb-[12px]"><label style={sectionLbl}>Naam (optioneel)</label><input value={docName} onChange={e => setDocName(e.target.value)} placeholder={docType} style={sectionInp} /></div>
          <button onClick={() => handleAdd()} disabled={saving} className="bg-petrol border-0 rounded-lg py-[9px] px-[16px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving ? 0.5 : 1 }}>{saving ? "Toevoegen…" : "Toevoegen"}</button>
        </Card>
      )}

      {/* Expected document checklist */}
      <div className="mb-[16px]">
        {expected.map((name) => {
          const status = docStatus(name);
          const ss = STATUS_STYLE[status];
          const source = DOC_SOURCE[name] ?? "Handmatig";
          const src = SOURCE_STYLE[source] ?? SOURCE_STYLE["Handmatig"];
          const uploadedDoc = docs.find(d => d.type === name);
          return (
            <div key={name} className="flex items-center justify-between py-[10px] px-[14px] bg-surface border border-line rounded-lg mb-[6px]">
              <div className="flex items-center gap-[10px] flex-1 min-w-0">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>
                <span className="text-[13px] text-ink font-medium">{name}</span>
              </div>
              <div className="flex items-center gap-[8px] shrink-0">
                <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: src.bg, color: src.color }}>{source}</span>
                <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: ss.bg, color: ss.color, border: `1px solid ${ss.border}` }}>{status}</span>
                {status === "ontbreekt" ? (
                  <button onClick={() => handleAdd(name)} className="text-[11px] font-semibold text-petrol bg-petrol-tint border border-line rounded-md py-[4px] px-[10px] cursor-pointer">Uploaden</button>
                ) : !uploadedDoc?.signed ? (
                  <button onClick={() => handleSign(uploadedDoc!)} className="text-[11px] font-semibold text-done bg-done-tint border border-line rounded-md py-[4px] px-[10px] cursor-pointer">Ondertekend</button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Additional uploaded docs not in checklist */}
      {docs.filter(d => !expected.includes(d.type)).map(doc => (
        <Card key={doc.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px" }}>
          <div className="flex items-center gap-[10px]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--petrol)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>
            <div>
              <div className="text-[13px] font-semibold text-ink">{doc.name}</div>
              <div className="text-[11px]" style={{ color: doc.signed ? "var(--done)" : "var(--ink-muted)" }}>{doc.signed ? "✓ Ondertekend" : doc.type}</div>
            </div>
          </div>
          <div className="flex items-center gap-[8px]">
            {!doc.signed && (
              <button onClick={() => handleSign(doc)} className="py-[5px] px-[10px] bg-done-tint border border-line rounded-md text-done text-[11px] font-semibold cursor-pointer">Ondertekend</button>
            )}
            <span className="text-[11px] text-ink-muted">{new Date(doc.created_at).toLocaleDateString("nl-NL")}</span>
          </div>
        </Card>
      ))}
    </SectionWrap>
  );
}

// ─── Voorwaarden ──────────────────────────────────────────────────────────────

const LEVEL_STYLE: Record<ReminderLevel, { bg: string; color: string; text: string }> = {
  overdue: { bg: "var(--risk-tint)", color: "var(--risk)", text: "Te laat" },
  "1d": { bg: "var(--risk-tint)", color: "var(--risk)", text: "≤ 1 werkdag" },
  "2d": { bg: "var(--deadline-tint)", color: "var(--deadline)", text: "≤ 2 werkdagen" },
  "5d": { bg: "var(--deadline-tint)", color: "#a16207", text: "≤ 5 werkdagen" },
  later: { bg: "var(--surface-sunken)", color: "var(--ink-muted)", text: "Later" },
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
        <div className="bg-done-tint border border-line rounded-lg py-[14px] px-[16px] mb-[12px] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-semibold text-done mb-[2px]">Alle voorwaarden zijn afgehandeld</div>
            <div className="text-[12px] text-done">De deal kan door naar de financiering fase.</div>
          </div>
          <div className="flex gap-[8px] shrink-0">
            <button onClick={() => setShowFinancieringBanner(false)} className="py-[6px] px-[12px] border border-line bg-surface rounded-md text-[12px] text-done cursor-pointer">Later</button>
            <button onClick={async () => { await onAdvanceStage("financiering", "Fase bijgewerkt naar Financiering"); setShowFinancieringBanner(false); }} className="py-[6px] px-[12px] bg-done border-0 rounded-md text-[12px] text-on-petrol cursor-pointer font-semibold">Naar financiering →</button>
          </div>
        </div>
      )}

      <Card>
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Deadlines (werkdagen: ma-vr, zonder feestdagen)</div>
        {items.length === 0 ? (
          <div className="text-[13px] text-ink-muted">Geen openstaande deadlines. Vul hieronder de datum van de koopakte in.</div>
        ) : items.map(i => {
          const st = LEVEL_STYLE[i.level];
          return (
            <div key={i.id} data-testid="deadline-row" className="flex items-center justify-between py-[8px] px-0 border-b border-line text-[13px]">
              <div>
                <span className="font-semibold text-ink">{i.label}</span>
                <span className="text-ink-muted ml-[8px]">{new Date(`${i.date}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" })}{i.derived ? " (afgeleid)" : ""}</span>
              </div>
              <span className="text-[11px] font-bold py-[3px] px-[9px] rounded-lg" style={{ background: st.bg, color: st.color }}>{i.workingDaysLeft < 0 ? st.text : `${st.text} · nog ${i.workingDaysLeft} werkd.`}</span>
            </div>
          );
        })}
        {dealDates && (
          <div className="grid grid-cols-[repeat(auto-fit,_minmax(160px,_1fr))] gap-[10px] mt-[14px]">
            <label style={sectionLbl}>Koopakte getekend<input type="date" value={dealDates.koopakte_date?.slice(0, 10) ?? ""} onChange={e => patchDeal({ koopakte_date: e.target.value || null })} style={dateInput} /></label>
            <label style={sectionLbl}>Waarborgsom uiterlijk<input type="date" value={dealDates.waarborgsom_deadline?.slice(0, 10) ?? ""} onChange={e => patchDeal({ waarborgsom_deadline: e.target.value || null })} style={dateInput} /></label>
            <label style={sectionLbl}>Afspraak notaris<input type="date" value={dealDates.notary_date?.slice(0, 10) ?? ""} onChange={e => patchDeal({ notary_date: e.target.value || null })} style={dateInput} /></label>
            <label className="flex items-center gap-[6px] mt-[18px]" style={{ ...sectionLbl }}><input type="checkbox" checked={!!dealDates.waarborgsom_received} onChange={e => patchDeal({ waarborgsom_received: e.target.checked })} />Waarborgsom ontvangen</label>
          </div>
        )}
        <div className="text-[11px] text-ink-muted mt-[10px]">Bedenktijd = 3 werkdagen na ondertekening. Waarborgsom zonder eigen datum = 10 werkdagen na ondertekening (standaardaanname).</div>
      </Card>

      <Card>
        <div className="flex justify-between items-center mb-[10px]">
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px]">Ontbindende voorwaarden</div>
          <button onClick={addCondition} className="py-[5px] px-[10px] text-[12px] font-semibold text-petrol bg-petrol-tint border border-line rounded-md cursor-pointer">+ Voorwaarde</button>
        </div>
        {loadingConds ? (
          <div className="text-center p-[20px] text-[13px] text-ink-muted">Laden…</div>
        ) : conditions.length === 0 ? (
          <div className="text-center p-[20px] text-[13px] text-ink-muted">Nog geen voorwaarden. Ze worden automatisch aangemaakt zodra de deal naar Koopakte gaat; u kunt ze ook hier toevoegen.</div>
        ) : (
          <div className="flex flex-col gap-[8px]">
            {conditions.map(c => {
              const now = conditionStatusNow(c, today);
              return (
                <div key={c.id} data-testid="condition-row" className="grid grid-cols-[minmax(150px,1.4fr)_130px_130px_150px_auto] gap-[8px] items-center py-[10px] px-[12px] border border-line rounded-lg" style={{ background: c.status === "vervuld" ? "var(--done-tint)" : now === "verlopen" ? "var(--risk-tint)" : "var(--surface-sunken)" }}>
                  <div>
                    <select value={c.type} onChange={e => patchCondition(c.id, { type: e.target.value as ConditionType })} className="text-[12px] py-[5px] px-[8px]" style={{ ...sectionInp }}>
                      {(Object.keys(CONDITION_LABEL) as ConditionType[]).map(t => <option key={t} value={t}>{CONDITION_LABEL[t]}</option>)}
                    </select>
                    {c.type === "overig" && <input value={c.note ?? ""} onChange={e => setConditions(prev => prev.map(x => x.id === c.id ? { ...x, note: e.target.value } : x))} onBlur={e => patchCondition(c.id, { note: e.target.value })} placeholder="Omschrijving" className="text-[11px] py-[4px] px-[8px] mt-[4px]" style={{ ...sectionInp }} />}
                  </div>
                  <label className="text-[10px] text-ink-muted">Deadline<input type="date" value={c.deadline?.slice(0, 10) ?? ""} onChange={e => patchCondition(c.id, { deadline: e.target.value || null })} style={dateInput} /></label>
                  <label className="text-[10px] text-ink-muted">Verlengd tot<input type="date" value={c.extended_until?.slice(0, 10) ?? ""} onChange={e => patchCondition(c.id, { extended_until: e.target.value || null })} style={dateInput} /></label>
                  <label className="text-[10px] text-ink-muted">Status{now !== c.status ? " (verlopen)" : ""}
                    <select value={c.status} onChange={e => changeStatus(c.id, e.target.value as ConditionStatus)} className="text-[12px] py-[5px] px-[8px]" style={{ ...sectionInp }}>
                      {CONDITION_STATUSES.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
                    </select>
                  </label>
                  <button onClick={() => removeCondition(c.id)} aria-label="Verwijderen" className="bg-transparent border-0 text-ink-muted cursor-pointer text-[16px]">×</button>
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
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Sla een gesprek of afspraak op..." rows={3} className="resize-y leading-[1.5] mb-[10px]" style={{ ...sectionInp }} />
        <button onClick={handleAdd} disabled={saving || !text.trim()} className="bg-petrol border-0 rounded-lg py-[9px] px-[16px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving || !text.trim() ? 0.5 : 1 }}>{saving ? "Opslaan…" : "Toevoegen"}</button>
      </Card>
      {notes.length === 0 ? (
        <Card style={{ textAlign: "center", padding: "32px" }}><p className="text-[13px] text-ink-muted m-0">Nog geen notities</p></Card>
      ) : notes.map(note => (
        <Card key={note.id} style={{ padding: "12px 16px" }}>
          <div className="flex justify-between items-start mb-[6px]">
            <span className="text-[11px] font-semibold text-ink-muted">{note.trigger_event ?? "Notitie"}</span>
            <span className="text-[11px] text-ink-muted">{new Date(note.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          </div>
          <p className="text-[13px] text-ink m-0 leading-[1.5]">{note.content}</p>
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
  const dotColor = completed ? "var(--done)" : pending ? "var(--deadline)" : "var(--ink-muted)";
  return (
    <div className="flex gap-[12px] relative" style={{ paddingBottom: last ? 0 : 20 }}>
      {!last && (
        <div className="absolute left-[5px] top-[14px] w-[2px] bottom-0" style={{ background: completed ? "var(--done)" : "var(--line)" }} />
      )}
      <div className="w-[12px] h-[12px] rounded-full shrink-0 mt-[3px]" style={{ background: dotColor }} />
      <div className="flex-1">
        <div className="text-[10px] font-bold text-ink-muted tracking-[0.5px] mb-[4px]" style={{ textTransform: "uppercase" as const }}>{label}</div>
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

  const btnPrimary: React.CSSProperties = { padding: "8px 16px", background: "var(--petrol)", color: "var(--on-petrol)", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
  const btnOrange: React.CSSProperties  = { ...btnPrimary, background: "var(--deadline)" };
  const btnGhost:  React.CSSProperties  = { ...btnPrimary, background: "var(--surface)", color: "var(--ink-muted)", border: "1px solid var(--line)" };

  return (
    <SectionWrap title="Overdracht">

      {/* ── COURTAGE FACTUUR ── */}
      <Card>
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[14px]">
          Courtage factuur
        </div>

        {/* Bedragen */}
        <div className="flex gap-[24px] mb-[20px] py-[12px] px-[14px] bg-surface-sunken rounded-lg border border-line">
          <div>
            <div className="text-[10px] text-ink-muted mb-[2px]">Excl. BTW</div>
            <div className="text-[14px] font-semibold text-ink">{fmt(courtageExcl)}</div>
          </div>
          <div>
            <div className="text-[10px] text-ink-muted mb-[2px]">Incl. BTW (21%)</div>
            <div className="text-[14px] font-semibold text-ink">{fmt(courtageIncl)}</div>
          </div>
        </div>

        {/* Timeline */}
        <TimelineStep label="Stap 1 — Factuur aangemaakt" completed={!!inv.invoice_created_at}>
          {inv.invoice_created_at ? (
            <div className="text-[12px] text-done font-medium">
              ✓ Aangemaakt door {inv.created_by_name ?? "makelaar"}<br />
              <span className="text-ink-muted font-normal">{fmtNl(inv.invoice_created_at)}</span>
            </div>
          ) : (
            <div>
              <div className="text-[12px] text-ink-muted mb-[8px]">Nog niet aangemaakt</div>
              <button onClick={markCreated} style={btnPrimary}>Factuur aanmaken (demo-koppeling WeFact) →</button>
            </div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 2 — In Move.nl geplaatst" completed={!!inv.invoice_in_move} pending={!!inv.invoice_created_at && !inv.invoice_in_move}>
          {inv.invoice_in_move ? (
            <div className="text-[12px] text-done font-medium">
              ✓ Geüpload door {inv.move_by_name ?? "makelaar"}<br />
              <span className="text-ink-muted font-normal">{fmtNl(inv.invoice_move_uploaded_at)}</span><br />
              <span className="text-ink-muted font-normal">Notaris kan factuur inzien</span>
            </div>
          ) : inv.invoice_created_at ? (
            <div>
              <div className="text-[12px] text-ink-muted mb-[8px]">Nog niet gedeeld met notaris</div>
              <button onClick={markInMove} style={btnOrange}>Markeer als geüpload →</button>
            </div>
          ) : (
            <div className="text-[12px] text-ink-muted">Volgt na aanmaken factuur</div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 3 — Notaris geïnformeerd" completed={!!inv.invoice_in_move}>
          {inv.invoice_in_move ? (
            <div className="text-[12px] text-done font-medium">
              ✓ Notaris ontvangt factuur automatisch via Move.nl
            </div>
          ) : (
            <div className="text-[12px] text-ink-muted">Volgt na upload naar Move.nl</div>
          )}
        </TimelineStep>

        <TimelineStep label="Stap 4 — Courtage ontvangen" completed={!!inv.invoice_paid} last>
          {inv.invoice_paid ? (
            <div className="text-[12px] text-done font-medium">
              ✓ Ontvangen op {fmtNl(inv.invoice_paid_at)}<br />
              <span className="text-ink-muted font-normal">Via: WeFact (demo-koppeling)</span>
            </div>
          ) : (
            <div>
              <div className="text-[12px] text-ink-muted mb-[8px]">Wordt geboekt bij transport</div>
              <button onClick={markPaid} style={btnGhost}>Markeer als ontvangen</button>
            </div>
          )}
        </TimelineStep>
      </Card>

      {/* ── NOTARIS ── */}
      <Card>
        <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[14px]">
          Notaris
        </div>

        {deal.notary_name ? (
          <div className="text-[14px] font-semibold text-ink mb-[12px]">{deal.notary_name}</div>
        ) : (
          <div className="text-[13px] text-ink-muted italic mb-[12px]">Nog geen notaris gekoppeld</div>
        )}

        {deal.transfer_date && (
          <div className="flex items-center gap-[10px] py-[10px] px-[14px] bg-surface-sunken border border-line rounded-lg mb-[12px]">
            <div>
              <div className="text-[10px] text-ink-muted mb-[2px]">Overdracht datum</div>
              <div className="text-[13px] font-semibold text-ink">
                {fmtNl(deal.transfer_date)}
              </div>
            </div>
            {daysUntilTransfer !== null && (
              <div className="ml-auto text-[12px] font-bold" style={{ color: daysUntilTransfer <= 7 ? "var(--risk)" : daysUntilTransfer <= 14 ? "var(--deadline)" : "var(--ink-muted)" }}>
                Over {daysUntilTransfer} dag{daysUntilTransfer === 1 ? "" : "en"}{daysUntilTransfer <= 7 ? " " : ""}
              </div>
            )}
          </div>
        )}

        {!deal.transfer_date && (
          <div className="py-[10px] px-[14px] bg-surface-sunken border border-line rounded-lg mb-[12px] text-[13px] text-ink-muted">
            Overdracht datum nog niet ingesteld
          </div>
        )}

        <div className="text-[10px] text-ink-muted italic leading-[1.6]">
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
  Fotografie:        { color: "var(--petrol)", bg: "var(--petrol-tint)" },
  Video:             { color: "var(--petrol)", bg: "var(--petrol-tint)" },
  Drone:             { color: "var(--petrol)", bg: "var(--petrol-tint)" },
  "Funda plaatsing": { color: "var(--petrol)", bg: "var(--petrol-tint)" },
  "Funda toppositie":{ color: "var(--petrol)", bg: "var(--petrol-tint)" },
  "Te Koop bord":    { color: "var(--deadline)", bg: "var(--deadline-tint)" },
  Brochure:          { color: "var(--deadline)", bg: "var(--deadline-tint)" },
  "Social media":    { color: "var(--done)", bg: "var(--done-tint)" },
  Stylist:           { color: "var(--done)", bg: "var(--done-tint)" },
  Overig:            { color: "var(--ink-muted)", bg: "var(--surface-sunken)" },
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
    <div className="py-[20px] px-[24px]">
      {/* Header */}
      <div className="flex justify-between items-center mb-[16px]">
        <div className="text-[10px] font-semibold text-ink-muted tracking-[0.15em]">MARKETING BUDGET</div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="bg-petrol text-on-petrol border-0 rounded-lg py-[7px] px-[14px] text-[13px] font-semibold cursor-pointer"
        >
          + Uitgave toevoegen
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-[repeat(3,1fr)] gap-[10px] mb-[16px]">
        {[
          {
            label: "UITGAVEN",
            value: fmt(totalCosts),
            color: totalCosts > courtage * 0.1 ? "var(--risk)" : "var(--ink)",
            bg: totalCosts > courtage * 0.1 ? "var(--risk-tint)" : "var(--surface-sunken)",
            border: totalCosts > courtage * 0.1 ? "var(--line)" : "var(--line)",
          },
          { label: "COURTAGE", value: fmt(courtage), color: "var(--petrol)", bg: "var(--petrol-tint)", border: "var(--line)" },
          {
            label: "NETTO MARGE",
            value: fmt(netto) + " (" + margin + "%)",
            color: netto >= 0 ? "var(--done)" : "var(--risk)",
            bg: netto >= 0 ? "var(--done-tint)" : "var(--risk-tint)",
            border: netto >= 0 ? "var(--line)" : "var(--line)",
          },
        ].map((c) => (
          <div key={c.label} className="rounded-lg p-[14px]" style={{ background: c.bg, border: `1px solid ${c.border}` }}>
            <div className="text-[9px] font-semibold tracking-[0.08em] mb-[6px] uppercase" style={{ color: c.color }}>{c.label}</div>
            <div className="text-[18px] font-bold" style={{ color: c.color }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* ROI alert */}
      {showRoiAlert && (
        <div className="bg-deadline-tint border border-deadline rounded-lg py-[12px] px-[14px] mb-[16px] text-[13px] text-deadline">
          Hoog marketingbudget ({fmt(totalCosts)}) — woning staat al {daysSinceCreated} dagen te koop zonder bod. Overweeg prijsaanpassing of nieuwe marketing aanpak.
        </div>
      )}

      {/* Add form */}
      {showForm && (
        <div className="bg-petrol-tint border border-line rounded-lg p-[16px] mb-[16px]">
          <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[10px]">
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
              <div className="flex items-center border border-line rounded-lg bg-surface overflow-hidden">
                <span className="py-[9px] px-[10px] text-[13px] text-ink-muted border-r border-line">€</span>
                <input type="number" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="border-0 rounded-none" style={{ ...inp }} />
              </div>
            </div>
            <div>
              <label style={lbl}>DATUM</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} style={inp} />
            </div>
          </div>
          <div className="mb-[12px]">
            <label style={lbl}>OMSCHRIJVING (optioneel)</label>
            <input placeholder="Toelichting" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={inp} />
          </div>
          <div className="flex gap-[8px]">
            <button onClick={handleAdd} disabled={saving} className="bg-petrol text-on-petrol border-0 rounded-lg py-[8px] px-[16px] text-[13px] font-semibold cursor-pointer">
              {saving ? "Opslaan..." : "Toevoegen"}
            </button>
            <button onClick={() => setShowForm(false)} className="bg-transparent text-ink-muted border border-line rounded-lg py-[8px] px-[16px] text-[13px] cursor-pointer">
              Annuleren
            </button>
          </div>
        </div>
      )}

      {/* Costs list */}
      {costs.length === 0 ? (
        <div className="text-center py-[32px] px-0 text-[13px] text-ink-muted">Nog geen marketinguitgaven geregistreerd</div>
      ) : (
        costs.map((c) => {
          const cat = CATEGORY_COLORS[c.category] ?? CATEGORY_COLORS["Overig"];
          return (
            <div key={c.id} className="bg-surface border border-line rounded-lg py-[12px] px-[16px] mb-[6px] flex justify-between items-center">
              <div>
                <span className="inline-block rounded-lg py-[2px] px-[10px] text-[11px] font-semibold mb-[4px]" style={{ background: cat.bg, color: cat.color }}>{c.category}</span>
                {c.supplier && <div className="text-[11px] text-ink-muted">{c.supplier}</div>}
              </div>
              <div className="text-right flex items-center gap-[12px]">
                <div>
                  <div className="text-[13px] font-semibold text-risk">{"€ " + Number(c.amount).toLocaleString("nl-NL", { maximumFractionDigits: 0 })}</div>
                  <div className="text-[10px] text-ink-muted">{new Date(c.date).toLocaleDateString("nl-NL")}</div>
                </div>
                <button onClick={() => handleDelete(c.id)} className="bg-transparent border-0 text-ink-muted text-[16px] cursor-pointer leading-[1]">×</button>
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
  zeer_geinteresseerd: { bg: "var(--done-tint)", color: "var(--done)", label: "Zeer geïnteresseerd" },
  geinteresseerd:      { bg: "var(--petrol-tint)", color: "var(--petrol-strong)", label: "Geïnteresseerd" },
  neutraal:            { bg: "var(--surface-sunken)", color: "var(--ink-muted)", label: "Neutraal" },
  niet_geinteresseerd: { bg: "var(--risk-tint)", color: "var(--risk)", label: "Niet geïnteresseerd" },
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
    <div className="py-[20px] px-[24px]">
      {/* Header */}
      <div className="flex justify-between items-center mb-[16px]">
        <div className="text-[10px] font-semibold text-ink-muted tracking-[0.15em]">GASTENLIJST</div>
        <div className="flex gap-[8px]">
          <button onClick={openQr} className="py-[7px] px-[14px] bg-transparent border border-petrol rounded-lg text-petrol text-[12px] font-semibold cursor-pointer">QR Code</button>
          <button onClick={() => setShowForm(v => !v)} className="py-[7px] px-[14px] bg-petrol border-0 rounded-lg text-on-petrol text-[12px] font-semibold cursor-pointer">+ Gast toevoegen</button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-[1fr_1fr_1fr] gap-[10px] mb-[16px]">
        {[
          { label: "TOTAAL GASTEN",    value: guests.length,      bg: "var(--surface-sunken)", color: "var(--ink)" },
          { label: "GEÏNTERESSEERD",   value: interested.length,  bg: "var(--done-tint)", color: "var(--done)" },
          { label: "HEBBEN MAKELAAR",  value: hasAgent.length,    bg: "var(--risk-tint)", color: "var(--risk)" },
        ].map(s => (
          <div key={s.label} className="border border-line rounded-lg p-[14px]" style={{ background: s.bg }}>
            <div className="text-[9px] font-semibold text-ink-muted tracking-[0.08em] mb-[6px] uppercase">{s.label}</div>
            <div className="text-[24px] font-bold" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Add form */}
      {showForm && (
        <div className="bg-petrol-tint border border-line rounded-lg p-[16px] mb-[14px]">
          <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[10px]">
            <div className="[grid-column:1/-1]">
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
          <div className="flex gap-[20px] mb-[10px]">
            <label className="flex items-center gap-[6px] text-[13px] text-ink cursor-pointer">
              <input type="checkbox" checked={form.has_agent} onChange={e => setForm({...form, has_agent: e.target.checked})} />
              Heeft al een makelaar
            </label>
            <label className="flex items-center gap-[6px] text-[13px] text-ink cursor-pointer">
              <input type="checkbox" checked={form.has_mortgage} onChange={e => setForm({...form, has_mortgage: e.target.checked})} />
              Hypotheek al geregeld
            </label>
          </div>
          <div className="mb-[12px]">
            <label style={lbl}>NOTITIE</label>
            <textarea rows={2} value={form.note} onChange={e => setForm({...form, note: e.target.value})} placeholder="Optionele notitie..." className="resize-y" style={{ ...inp }} />
          </div>
          <div className="flex gap-[8px]">
            <button onClick={handleAdd} disabled={saving || !form.name.trim()} className="bg-petrol text-on-petrol border-0 rounded-lg py-[8px] px-[16px] text-[13px] font-semibold cursor-pointer" style={{ opacity: saving || !form.name.trim() ? 0.5 : 1 }}>
              {saving ? "Opslaan..." : "Gast toevoegen"}
            </button>
            <button onClick={() => setShowForm(false)} className="bg-transparent border border-line text-ink-muted rounded-lg py-[8px] px-[16px] text-[13px] cursor-pointer">Annuleren</button>
          </div>
        </div>
      )}

      {/* Guest list */}
      {guests.length === 0 ? (
        <div className="text-center py-[32px] px-0 text-[13px] text-ink-muted">Nog geen gasten — deel de QR code bij de bezichtiging</div>
      ) : guests.map(g => {
        const ist = INTEREST_STYLE[g.interest_level ?? "neutraal"] ?? INTEREST_STYLE.neutraal;
        return (
          <div key={g.id} className="bg-surface border border-line rounded-lg py-[12px] px-[16px] mb-[6px]">
            <div className="flex items-center justify-between mb-[4px]">
              <span className="text-[14px] font-semibold text-ink">{g.name}</span>
              <span className="text-[11px] font-semibold rounded-lg py-[2px] px-[10px]" style={{ background: ist.bg, color: ist.color }}>{ist.label}</span>
            </div>
            <div className="text-[11px] text-ink-muted mb-[6px]">
              {[g.phone, g.email].filter(Boolean).join(" · ")}
            </div>
            <div className="flex gap-[6px] flex-wrap">
              {g.budget && g.budget !== "Onbekend" && (
                <span className="text-[11px] font-semibold bg-petrol-tint text-petrol rounded-lg py-[2px] px-[8px]">{g.budget}</span>
              )}
              {g.has_agent && (
                <span className="text-[11px] font-semibold bg-risk-tint text-risk rounded-lg py-[2px] px-[8px]">Heeft makelaar</span>
              )}
              {g.has_mortgage && (
                <span className="text-[11px] font-semibold bg-done-tint text-done rounded-lg py-[2px] px-[8px]">Hypotheek klaar</span>
              )}
            </div>
          </div>
        );
      })}

      {/* QR modal */}
      {showQr && (
        <>
          <div onClick={() => setShowQr(false)} className="fixed inset-0 bg-[rgba(0,0,0,0.5)] z-[200]" />
          <div className="fixed top-[50%] left-[50%] [transform:translate(-50%,-50%)] bg-surface rounded-lg p-[32px] max-w-[400px] w-[90%] z-[201] text-center">
            <div className="text-[17px] font-bold text-ink mb-[4px]">Check-in QR Code</div>
            <div className="text-[13px] text-ink-muted mb-[20px]">{deal.address}</div>
            {qrDataUrl && <img src={qrDataUrl} width={200} height={200} alt="QR code" className="block mt-0 mx-auto mb-[16px]" />}
            <div className="text-[11px] text-ink-muted mb-[20px]">Laat gasten scannen bij binnenkomst</div>
            <div className="flex gap-[8px] justify-center">
              <button onClick={() => window.print()} className="py-[8px] px-[16px] bg-petrol-tint border border-line text-petrol rounded-lg text-[13px] font-semibold cursor-pointer">Print QR code</button>
              <button onClick={() => setShowQr(false)} className="py-[8px] px-[16px] bg-transparent border border-line text-ink-muted rounded-lg text-[13px] cursor-pointer">Sluit</button>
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
    { nr: 1, title: "Bezichtiging inplannen",         sub: "Plan een tijdslot in Realworks",                   cta: "Open Realworks →",    color: "var(--petrol)", href: "https://crm.realworks.nl" },
    { nr: 2, title: "Welkomst WhatsApp verkoper",     sub: "Stel jezelf voor als makelaar",                    cta: "Naar WhatsApp →",     color: "var(--done)", section: "whatsapp" },
    { nr: 3, title: "Foto's bestellen bij Zibber",   sub: "Fotograaf inplannen voor publicatie",               cta: "Open Zibber →",       color: "var(--petrol)", href: "https://myzibber.nl" },
  ];
  if (s === "bezichtiging") return [
    { nr: 1, title: "Bezichtiging feedback loggen",   sub: "Na elke bezichtiging — 30 seconden",               cta: "Log feedback →",      color: "var(--petrol)", section: "bezichtigingen" },
    { nr: 2, title: "Weekrapport naar verkoper",      sub: "Houd verkoper op de hoogte",                       cta: "Update maken →",      color: "var(--done)", section: "verkoper" },
    { nr: 3, title: "Move.nl voortgang checken",      sub: "Zijn vragenlijst en documenten ingevuld?",         cta: "Open Move.nl →",      color: "var(--deadline)", href: "https://move.nl" },
  ];
  if (s === "bod") return [
    { nr: 1, title: "Biedingen bekijken",             sub: "Biedlogboek van deze woning",                      cta: "Naar biedingen →",    color: "var(--petrol)", section: "biedingen" },
    { nr: 2, title: "Verkoper informeren over bod",   sub: "Concept klaarzetten en laten goedkeuren",           cta: "Stuur WhatsApp →",    color: "var(--done)", section: "whatsapp" },
    { nr: 3, title: "Koopakte voorbereiden in RW",    sub: "Zodra overeenstemming bereikt",                    cta: "Open Realworks →",    color: "var(--petrol)", href: "https://crm.realworks.nl" },
  ];
  if (s === "koopakte") return [
    { nr: 1, title: "Koopakte opstellen in Realworks", sub: "NVM template gebruiken",                          cta: "Open Realworks →",    color: "var(--petrol)", href: "https://crm.realworks.nl" },
    { nr: 2, title: "Wwft verificatie starten",       sub: "Verplicht voor koopakte fase",                     cta: "Start Wwft →",        color: "var(--risk)", section: "wwft" },
    { nr: 3, title: "Tekenafspraak plannen",           sub: "Koper en verkoper uitnodigen",                    cta: "Open Realworks →",    color: "var(--done)", href: "https://crm.realworks.nl" },
  ];
  if (s === "voorwaarden") return [
    { nr: 1, title: "Financieringsdeadline bewaken",  sub: "Follow-up bij hypotheekadviseur",                  cta: "Bekijk deadlines →",  color: "var(--risk)", section: "voorwaarden" },
    { nr: 2, title: "Bouwkundige keuring plannen",    sub: "Indien van toepassing",                            cta: "Open Realworks →",    color: "var(--deadline)", href: "https://crm.realworks.nl" },
    { nr: 3, title: "Verkoper informeren voortgang",  sub: "Wekelijkse update",                                cta: "Stuur WhatsApp →",    color: "var(--done)", section: "whatsapp" },
  ];
  if (s === "financiering") return [
    { nr: 1, title: "Hypotheek akkoord bevestigen",   sub: "Bank bevestiging ontvangen?",                      cta: "Markeer akkoord →",   color: "var(--petrol)", section: "voorwaarden" },
    { nr: 2, title: "Notaris informeren",             sub: "Stuur dossier via Move.nl",                        cta: "Open Move.nl →",      color: "var(--done)", href: "https://move.nl" },
    { nr: 3, title: "Transportdatum bevestigen",      sub: "Afstemmen met notaris",                            cta: "Bekijk overdracht →", color: "var(--petrol)", section: "overdracht" },
  ];
  if (s === "overdracht") return [
    { nr: 1, title: "Courtage factuur in Move.nl",    sub: "Notaris heeft factuur nodig voor transport",       cta: "Controleer →",        color: "var(--risk)", section: "overdracht" },
    { nr: 2, title: "Eindopname inplannen in RW",     sub: "2 weken voor transport",                           cta: "Open Realworks →",    color: "var(--deadline)", href: "https://crm.realworks.nl" },
    { nr: 3, title: "Koper informeren over transport", sub: "Datum, tijd en notarisadres sturen",              cta: "Stuur WhatsApp →",    color: "var(--done)", section: "whatsapp" },
  ];
  if (s === "gesloten") return [
    { nr: 1, title: "Review vragen aan koper",        sub: "Stuur verzoek via WhatsApp",                       cta: "Stuur verzoek →",     color: "var(--petrol)", section: "whatsapp" },
    { nr: 2, title: "Jubileum inplannen",             sub: "Automatisch over 1 jaar",                          cta: "Bekijk relaties →",   color: "var(--petrol)", href: "/dashboard/relaties" },
    { nr: 3, title: "Dossier archiveren in RW",       sub: "Zet status op overgedragen",                       cta: "Open Realworks →",    color: "var(--done)", href: "https://crm.realworks.nl" },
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
    if (d < 3) return <span className="text-[11px] text-done">Laatste contact: recent ✓</span>;
    if (d < 7) return <span className="text-[11px] text-deadline">Laatste contact: {d} dagen geleden</span>;
    return <span className="text-[11px] text-risk">Laatste contact: {d} dagen geleden </span>;
  }

  return (
    <div className="py-[20px] px-[24px] flex flex-col gap-[12px]">

      {/* Compact stat pills */}
      <div className="flex gap-[8px] mb-[4px]">
        {[
          { label: "Koopsom",  value: price != null ? formatEuro(price) : "—" },
          { label: "Looptijd", value: `${days} dagen` },
          { label: "Status",   value: STAGES.find((s) => s.id === currentStage)?.label ?? "—" },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface-sunken border border-line rounded-lg py-[6px] px-[14px]">
            <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.6px]">{stat.label}</div>
            <div className="text-[13px] font-semibold text-ink">{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Section 1: Wat moet nu gebeuren */}
      {actions.length > 0 && (
        <div className="bg-surface border border-line rounded-lg p-[16px]">
          <div className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[14px]">Wat moet nu gebeuren?</div>
          {actions.map((action, i) => (
            <div
              key={action.nr}
              className="flex items-center gap-[14px] py-[12px] px-0 cursor-pointer" style={{ borderBottom: i < actions.length - 1 ? "1px solid var(--line)" : "none" }}
              onClick={() => { if (action.href) window.open(action.href, "_blank"); else if (action.section) setActiveNav(action.section as SubNav); }}
            >
              <div className="w-[28px] h-[28px] rounded-full text-[12px] font-bold flex items-center justify-center shrink-0" style={{ background: action.color + "15", color: action.color }}>
                {action.nr}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-ink">{action.title}</div>
                <div className="text-[11px] text-ink-muted mt-[2px]">{action.sub}</div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); if (action.href) window.open(action.href, "_blank"); else if (action.section) setActiveNav(action.section as SubNav); }}
                className="text-[11px] font-semibold py-[5px] px-[12px] rounded-md whitespace-nowrap cursor-pointer shrink-0" style={{ background: action.color + "10", border: "1px solid " + action.color + "25", color: action.color }}
              >
                {action.cta}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Section 2: 3 cards */}
      <div className="grid grid-cols-[repeat(3,_1fr)] gap-[12px]">

        {/* Verkoper card */}
        <div className="bg-surface border border-line rounded-lg p-[14px] flex flex-col">
          <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Verkoper</div>
          {deal.seller ? (
            <>
              <div className="flex items-center gap-[10px] mb-[8px]">
                <div className="w-[36px] h-[36px] rounded-full bg-petrol text-on-petrol font-bold text-[14px] flex items-center justify-center shrink-0">
                  {deal.seller.name.charAt(0).toUpperCase()}
                </div>
                <button onClick={() => setActiveNav("verkoper")} className="text-[13px] font-semibold text-petrol bg-transparent border-0 p-0 cursor-pointer text-left hover:underline">{deal.seller.name}</button>
              </div>
              {deal.seller.phone && <a href={`tel:${deal.seller.phone}`} className="text-[12px] text-ink-muted no-underline mb-[4px]">{deal.seller.phone}</a>}
              {deal.seller.email && <a href={`mailto:${deal.seller.email}`} className="text-[12px] text-ink-muted no-underline overflow-hidden text-ellipsis whitespace-nowrap mb-[4px]">{deal.seller.email}</a>}
              <div className="mt-[10px]">{contactBadge(contactDays)}</div>
              <div className="text-[10px] text-ink-muted mt-[4px]">Move.nl: voortgang gesynchroniseerd</div>
              <button onClick={() => setActiveNav("whatsapp")} className="mt-[12px] bg-done-tint text-done border border-line rounded-lg py-[8px] px-0 text-[12px] font-semibold cursor-pointer w-full text-center">
                WhatsApp
              </button>
            </>
          ) : (
            <div className="text-[11px] text-ink-muted italic">Nog geen verkoper gekoppeld</div>
          )}
        </div>

        {/* Object card */}
        {(() => {
          const td = deal.transfer_date ? daysUntil(deal.transfer_date) : null;
          return (
            <div className="bg-surface border border-line rounded-lg p-[14px] flex flex-col">
              <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Object</div>
              {deal.property_type && <div className="text-[13px] font-semibold text-ink capitalize mb-[4px]">{deal.property_type}</div>}
              {(deal.city || deal.postcode) && <div className="text-[12px] text-ink-muted mb-[4px]">{[deal.postcode, deal.city].filter(Boolean).join(" ")}</div>}
              {price != null && (
                <div className="mt-[10px]">
                  <div className="text-[9px] text-ink-muted uppercase tracking-[0.5px] mb-[2px]">{isAgreed ? "Koopsom" : "Vraagprijs"}</div>
                  <div className="text-[18px] font-bold text-petrol tracking-[-0.4px]">{formatEuro(price)}</div>
                </div>
              )}
              {deal.transfer_date && td !== null && (
                <div className="mt-[10px]">
                  <div className="text-[9px] text-ink-muted uppercase tracking-[0.5px] mb-[4px]">Overdracht</div>
                  <div className="text-[12px] font-semibold text-ink mb-[4px]">{formatDate(deal.transfer_date)}</div>
                  <span className="inline-block text-[10px] font-semibold py-[2px] px-[8px] rounded-lg" style={{ background: td <= 14 ? "var(--risk-tint)" : td <= 30 ? "var(--deadline-tint)" : "var(--surface-sunken)", color: td <= 14 ? "var(--risk)" : td <= 30 ? "var(--deadline)" : "var(--ink-muted)" }}>
                    Over {td} dagen
                  </span>
                </div>
              )}
              <div className="mt-[10px] text-[11px] text-ink-muted">
                {viewingCount === 0 ? "Nog geen bezichtigingen" : `${viewingCount} bezichtiging(en) geweest`}
              </div>
            </div>
          );
        })()}

        {/* Notaris card */}
        {(() => {
          const td = deal.transfer_date ? daysUntil(deal.transfer_date) : null;
          return (
            <div className="bg-surface border border-line rounded-lg p-[14px] flex flex-col">
              <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Notaris</div>
              {deal.notary_name ? (
                <>
                  <div className="text-[13px] font-semibold text-ink mb-[6px]">{deal.notary_name}</div>
                  {deal.transfer_date && td !== null && (
                    <div className="text-[12px] mb-[8px]" style={{ color: td <= 14 ? "var(--risk)" : td <= 30 ? "var(--deadline)" : "var(--ink-muted)" }}>
                      Transport over {td} dagen
                    </div>
                  )}
                  <div className="mt-[10px]">
                    <span className="inline-block text-[11px] font-semibold py-[4px] px-[10px] rounded-md" style={{ background: invoiceInMove ? "var(--done-tint)" : "var(--risk-tint)", color: invoiceInMove ? "var(--done)" : "var(--risk)", border: `1px solid ${invoiceInMove ? "var(--line)" : "var(--line)"}` }}>
                      {invoiceInMove ? "Factuur in Move.nl ✓" : "Factuur ontbreekt ✗"}
                    </span>
                  </div>
                  <button onClick={() => window.open("https://move.nl")} className="mt-[12px] bg-petrol-tint text-petrol border border-line rounded-lg py-[8px] px-0 text-[12px] font-semibold cursor-pointer w-full text-center">
                    Open Move.nl →
                  </button>
                </>
              ) : (
                <>
                  <div className="text-[11px] text-ink-muted italic">Nog geen notaris gekoppeld</div>
                  <div className="text-[10px] text-ink-muted mt-[6px]">Koper selecteert notaris via Move.nl</div>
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
            <div className="bg-surface-sunken border border-line rounded-lg p-[14px] flex items-center gap-[12px]">
              <div className="text-[24px]"></div>
              <div>
                <div className="text-[13px] font-semibold text-ink-muted">Nog geen koper in beeld</div>
                <div className="text-[11px] text-ink-muted mt-[4px]">In de {STAGES.find((s) => s.id === currentStage)?.label} fase worden potentiële kopers gevonden via bezichtigingen</div>
              </div>
            </div>
          );
        }
        if (!deal.buyer) return null;
        return (
          <div className="bg-surface border border-line rounded-lg p-[14px] flex flex-col">
            <div className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Koper</div>
            <div className="flex items-center gap-[10px] mb-[8px]">
              <div className="w-[36px] h-[36px] rounded-full bg-petrol text-on-petrol font-bold text-[14px] flex items-center justify-center shrink-0">
                {deal.buyer.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <Link href={`/dashboard/relaties?q=${encodeURIComponent(deal.buyer.name)}`} className="text-[13px] font-semibold text-petrol no-underline hover:underline">{deal.buyer.name}</Link>
                {deal.buyer.partner_name && <div className="text-[11px] text-ink-muted mt-[2px]">& {deal.buyer.partner_name}</div>}
              </div>
            </div>
            {deal.buyer.phone && <a href={`tel:${deal.buyer.phone}`} className="text-[12px] text-ink-muted no-underline mb-[4px]">{deal.buyer.phone}</a>}
            {deal.buyer.email && <a href={`mailto:${deal.buyer.email}`} className="text-[12px] text-ink-muted no-underline overflow-hidden text-ellipsis whitespace-nowrap mb-[4px]">{deal.buyer.email}</a>}
            <div className="mt-[10px]">{contactBadge(contactDays)}</div>
            <button onClick={() => setActiveNav("whatsapp")} className="mt-[12px] bg-done-tint text-done border border-line rounded-lg py-[8px] px-0 text-[12px] font-semibold cursor-pointer w-full text-center">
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
        content: "Gefeliciteerd met jullie nieuwe woning! Het was een plezier om jullie te begeleiden. Mocht u nog vragen hebben, staan wij altijd voor u klaar.",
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
        body: JSON.stringify({ to: user.email, subject: `Deal gesloten: ${address}`, html: dealClosedEmail(agentName, address, price) }),
      }).catch(() => {});
    }
    setClosingModal(false);
    setCurrentStage("gesloten");
    setStageToast("Deal gesloten ");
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
          body: JSON.stringify({ to: user.email, subject: `Deal gesloten: ${address}`, html: dealClosedEmail(agentName, address, price) }),
        }).catch(() => {});
      }
    }
    const label = STAGES.find((s) => s.id === newStage)?.label ?? newStage;
    setStageToast(`Fase bijgewerkt naar ${label}`);
    setTimeout(() => setStageToast(""), 2500);
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Laden…</span>
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Deal niet gevonden.</span>
      </div>
    );
  }

  const stageIdx = STAGES.findIndex((s) => s.id === currentStage);
  const badge = STAGE_BADGE[currentStage] ?? STAGE_BADGE.lead;
  const days = daysSince(deal.created_at);


  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Stage toast */}
      {clientDrafts && <DraftReview drafts={clientDrafts} title="Update naar koper en verkoper (concept)" onClose={() => setClientDrafts(null)} />}
      {stageToast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          {stageToast}
        </div>
      )}

      <div className="bg-surface px-[16px] md:px-[24px] pt-[8px]">
        <Breadcrumb items={[{ label: "Pipeline", href: "/dashboard" }, ...(deal.stage ? [{ label: STAGES.find((x) => x.id === currentStage)?.label ?? "", href: `/dashboard?fase=${currentStage}` }] : []), { label: deal.address ?? deal.title ?? "Dossier" }]} />
      </div>
      {/* Top bar */}
      <div className="min-h-[56px] bg-surface border-b border-line flex flex-wrap items-center justify-between gap-x-[12px] gap-y-[6px] py-[10px] md:py-0 px-[16px] md:px-[24px] shrink-0">
        <div className="flex items-center gap-[12px] min-w-0 basis-full md:basis-auto">
          <button aria-label="Terug" onClick={() => (window.history.length > 1 ? router.back() : router.push("/dashboard"))} className="bg-transparent border-0 cursor-pointer text-ink-muted flex items-center p-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="15,18 9,12 15,6" /></svg>
          </button>
          <span className="text-[17px] md:text-[18px] font-bold text-ink tracking-[-0.4px] truncate">{deal.address ?? deal.title}</span>
          {deal.city && <span className="text-[14px] text-ink-muted shrink-0">{deal.city}</span>}
        </div>
        <div className="flex items-center gap-[12px]">
          <div className="relative">
            <button
              onClick={() => setStageDropdownOpen((o) => !o)}
              className="inline-flex items-center gap-[5px] py-[4px] px-[10px] rounded-lg text-[11px] font-semibold border-0 cursor-pointer" style={{ background: badge.bg, color: badge.text }}
            >
              <span className="w-[5px] h-[5px] rounded-full" style={{ background: badge.dot }} />
              {STAGES.find((s) => s.id === currentStage)?.label}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="ml-[2px]"><polyline points="6,9 12,15 18,9" /></svg>
            </button>
            {stageDropdownOpen && (
              <div className="absolute top-[calc(100%_+_6px)] right-0 bg-surface border border-line rounded-lg z-[200] min-w-[180px] p-[4px]">
                {STAGES.map((s) => {
                  const b = STAGE_BADGE[s.id];
                  const active = s.id === currentStage;
                  return (
                    <button
                      key={s.id}
                      onClick={() => handleStageChange(s.id)}
                      className="flex items-center gap-[8px] w-full py-[8px] px-[10px] border-0 rounded-lg cursor-pointer text-[13px] text-ink text-left" style={{ background: active ? "var(--surface-sunken)" : "transparent" }}
                      onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "var(--surface-sunken)"; }}
                      onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                    >
                      <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: b.dot }} />
                      <span className="flex-1">{s.label}</span>
                      {active && <span className="text-petrol text-[12px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {(deal.agreed_price ?? deal.value) != null && (
            <span className="num text-[16px] font-bold text-ink tracking-[-0.4px] whitespace-nowrap">
              {formatEuro(deal.agreed_price ?? deal.value ?? 0)}
            </span>
          )}
        </div>
      </div>

      {/* Stage progress strip */}
      <div className="bg-surface border-b border-line pt-[12px] px-[16px] md:px-[24px] pb-[8px] shrink-0">
        <div className="md:hidden text-[12px] text-ink-muted mb-[8px]">
          <span className="font-semibold text-petrol">{STAGES[stageIdx]?.label}</span> · stap {stageIdx + 1} van {STAGES.length}
        </div>
        <div className="flex items-center">
          {STAGES.map((s, i) => {
            const completed = i < stageIdx;
            const current = i === stageIdx;
            const future = i > stageIdx;
            return (
              <div key={s.id} className="flex-1 flex flex-col items-center relative">
                {i > 0 && (
                  <div className="absolute left-0 top-[4px] w-[50%] h-[1px]" style={{ background: completed || current ? "var(--petrol)" : "var(--line)" }} />
                )}
                {i < STAGES.length - 1 && (
                  <div className="absolute right-0 top-[4px] w-[50%] h-[1px]" style={{ background: completed ? "var(--petrol)" : "var(--line)" }} />
                )}
                <div className="w-[9px] h-[9px] rounded-full z-[1] md:mb-[6px]" style={{ background: future ? "var(--line)" : "var(--petrol)" }} />
                <span className="hidden md:block text-[9px] text-center" style={{ fontWeight: current ? "600" : "400", color: current ? "var(--petrol)" : completed ? "var(--ink-muted)" : "var(--ink-muted)" }}>
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>
        <div className="hidden md:block text-right mt-[6px]">
          <span className="text-[10px] text-ink-muted italic">Fase wordt automatisch bijgewerkt op basis van acties in de deal</span>
        </div>
      </div>

      {/* Overdracht → close deal banner */}
      {currentStage === "overdracht" && (
        <div className="bg-done-tint border border-line rounded-lg py-[14px] px-[20px] mt-[12px] mx-[24px] mb-0 flex justify-between items-center shrink-0">
          <span className="text-[13px] text-done font-medium">Bijna klaar — markeer deze deal als gesloten</span>
          <button
            onClick={() => setClosingModal(true)}
            className="bg-done text-on-petrol border-0 rounded-lg py-[8px] px-[18px] text-[13px] font-semibold cursor-pointer"
          >
            Deal sluiten
          </button>
        </div>
      )}

      {/* Confirmation modal */}
      {closingModal && (
        <div className="fixed inset-0 bg-[rgba(0,0,0,0.4)] z-[500] flex items-center justify-center">
          <div className="bg-surface rounded-lg p-[28px] max-w-[400px] w-[calc(100%_-_48px)]">
            <h2 className="text-[18px] font-bold text-ink mt-0 mx-0 mb-[12px]">Deal afsluiten</h2>
            <p className="text-[14px] text-ink-muted leading-[1.6] mt-0 mx-0 mb-[24px]">
              Weet je zeker dat je deze deal wilt markeren als gesloten? Dit start de post-sale automations.
            </p>
            <div className="flex gap-[10px] justify-end">
              <button
                onClick={() => setClosingModal(false)}
                disabled={closingLoading}
                className="py-[9px] px-[18px] rounded-lg border border-line bg-surface text-ink-muted text-[13px] font-semibold cursor-pointer"
              >
                Annuleren
              </button>
              <button
                onClick={handleCloseDeal}
                disabled={closingLoading}
                className="py-[9px] px-[18px] rounded-lg border-0 bg-done text-on-petrol text-[13px] font-semibold cursor-pointer" style={{ opacity: closingLoading ? 0.6 : 1 }}
              >
                {closingLoading ? "Bezig…" : "Ja, deal sluiten"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Sub-nav: a scrollable tab row on mobile, a column on desktop */}
        <div className="w-full md:w-[200px] shrink-0 bg-surface border-b md:border-b-0 md:border-r border-line py-[8px] md:py-[16px] px-[8px] md:px-[10px] flex flex-row md:flex-col gap-[2px] overflow-x-auto md:overflow-visible">
          {SUB_NAV.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className="flex items-center gap-[8px] py-[8px] px-[10px] rounded-lg border-0 cursor-pointer text-[13px] text-left w-auto md:w-full whitespace-nowrap shrink-0" style={{ background: active ? "var(--petrol-tint)" : "transparent", color: active ? "var(--petrol)" : "var(--ink-muted)", fontWeight: active ? "600" : "400" }}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Right content */}
        <div className="deal-content flex-1 min-w-0 overflow-y-auto bg-surface-sunken">
          {activeNav === "overzicht" && <OverviewSection deal={deal} dealId={dealId} currentStage={currentStage} days={days} setActiveNav={setActiveNav} />}

          {activeNav === "bezichtigingen" && <BezichtigingenSection dealId={dealId} currentStage={currentStage} onAdvanceStage={advanceStage} />}
          {activeNav === "gastenlijst" && <GastenlijstSection deal={deal} dealId={dealId} />}
          {activeNav === "biedingen" && <BiedingenSection dealId={dealId} askingPrice={deal.asking_price ?? null} />}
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
