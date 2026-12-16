"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface MessageRow {
  id: string;
  created_at: string;
  sent_at: string | null;
  content: string;
  status: "concept" | "gepland" | "verzonden" | "mislukt";
  trigger_event: string | null;
  deal_id: string;
  contact_id: string | null;
  deals: { id: string; address: string | null; city: string | null; stage: string } | null;
  contacts: { id: string; name: string | null; phone: string | null; partner_name: string | null } | null;
}

type Tab = "pending" | "gepland" | "verzonden" | "alle";

// ── helpers ────────────────────────────────────────────────────────────────

function timeAgo(d: string) {
  const diff = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (diff < 60) return `${diff} seconden geleden`;
  if (diff < 3600) return `${Math.floor(diff / 60)} minuten geleden`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} uur geleden`;
  return `${Math.floor(diff / 86400)} dagen geleden`;
}

function formatDateTime(d: string) {
  return new Date(d).toLocaleString("nl-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function avatarBg(name: string) {
  const code = name.charCodeAt(0) || 0;
  return code % 2 === 0
    ? "var(--petrol)"
    : "var(--petrol)";
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const STAGE_BADGE: Record<string, { bg: string; color: string }> = {
  lead:         { bg: "var(--surface-sunken)", color: "var(--ink-muted)" },
  bezichtiging: { bg: "var(--deadline-tint)", color: "var(--deadline)" },
  bod:          { bg: "var(--petrol-tint)", color: "var(--petrol-strong)" },
  koopakte:     { bg: "var(--petrol-tint)", color: "var(--petrol-strong)" },
  voorwaarden:  { bg: "var(--risk-tint)", color: "var(--risk)" },
  financiering: { bg: "var(--deadline-tint)", color: "var(--deadline)" },
  overdracht:   { bg: "var(--done-tint)", color: "var(--done)" },
  gesloten:     { bg: "var(--surface-sunken)", color: "var(--ink)" },
};

// ── PendingCard ────────────────────────────────────────────────────────────

function PendingCard({ msg, onApproved, onDeleted }: {
  msg: MessageRow;
  onApproved: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(msg.content);
  const [approving, setApproving] = useState(false);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);

  const contactName = msg.contacts?.name ?? "Onbekend";
  const dealAddress = msg.deals?.address ?? "Onbekend adres";

  async function handleApprove() {
    setApproving(true);
    const supabase = createClient();
    await supabase.from("messages").update({ status: "verzonden", sent_at: new Date().toISOString() }).eq("id", msg.id);
    setApproving(false);
    setDone(true);
    setTimeout(() => {
      setRemoving(true);
      setTimeout(() => onApproved(msg.id), 320);
    }, 1500);
  }

  async function handleSaveEdit() {
    const supabase = createClient();
    await supabase.from("messages").update({ content: editText }).eq("id", msg.id);
    setEditing(false);
  }

  async function handleDelete() {
    const supabase = createClient();
    await supabase.from("messages").delete().eq("id", msg.id);
    setRemoving(true);
    setTimeout(() => onDeleted(msg.id), 320);
  }

  return (
    <div className="bg-surface border border-line rounded-lg p-[16px] mb-[10px] transition-colors overflow-hidden" style={{ opacity: removing ? 0 : 1 }}>
      {/* Top row */}
      <div className="flex items-start justify-between gap-[12px] mb-[10px]">
        {/* Left: avatar + contact info */}
        <div className="flex items-start gap-[10px]">
          <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-on-petrol text-[13px] font-bold shrink-0" style={{ background: avatarBg(contactName) }}>
            {initials(contactName)}
          </div>
          <div>
            <div className="text-[14px] font-semibold text-ink mb-[1px]">
              {contactName}
              {msg.contacts?.partner_name && (
                <span className="text-[11px] text-ink-muted font-normal ml-[6px]">
                  & {msg.contacts.partner_name}
                </span>
              )}
            </div>
            {msg.contacts?.phone && (
              <div className="text-[11px] text-ink-muted mb-[4px]">{msg.contacts.phone}</div>
            )}
            <div className="flex items-center gap-[6px] flex-wrap">
              <span
                onClick={() => router.push(`/dashboard/${msg.deal_id}`)}
                className="text-[11px] text-petrol bg-petrol-tint border border-line rounded-lg py-[2px] px-[10px] cursor-pointer"
              >
                {dealAddress}
              </span>
              {msg.deals?.stage && (() => {
                const s = STAGE_BADGE[msg.deals.stage] ?? { bg: "var(--surface-sunken)", color: "var(--ink-muted)" };
                return (
                  <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: s.bg, color: s.color }}>
                    {msg.deals.stage.charAt(0).toUpperCase() + msg.deals.stage.slice(1)}
                  </span>
                );
              })()}
            </div>
            <div className="mt-[6px]">
              <span className="text-[10px] bg-surface-sunken text-ink-muted rounded-lg py-[2px] px-[10px]">
                {msg.trigger_event ?? "Handmatig"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: trigger + time */}
        <div className="flex flex-col items-end gap-[4px] shrink-0">
          {msg.trigger_event && (
            <span className="text-[10px] bg-surface-sunken text-ink-muted rounded-lg py-[2px] px-[8px]">
              {msg.trigger_event}
            </span>
          )}
          <span className="text-[10px] text-ink-muted">{timeAgo(msg.created_at)}</span>
        </div>
      </div>

      {/* Message bubble / edit */}
      {editing ? (
        <div className="mb-[10px]">
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full py-[12px] px-[16px] border border-petrol rounded-lg text-[13px] text-ink resize-y min-h-[80px] box-border outline-none leading-[1.6]"
          />
          <button
            onClick={handleSaveEdit}
            className="mt-[6px] py-[5px] px-[12px] bg-petrol text-on-petrol border-0 rounded-md text-[11px] font-semibold cursor-pointer"
          >
            Opslaan
          </button>
        </div>
      ) : (
        <div className="bg-done-tint rounded-sm py-[12px] px-[16px] my-[10px] mx-0 text-[13px] text-ink leading-[1.6] max-w-[85%]">
          {editText}
        </div>
      )}

      {/* Delete confirmation */}
      {confirming ? (
        <div className="bg-risk-tint border border-line rounded-lg py-[10px] px-[14px] mb-[10px]">
          <div className="text-[12px] font-semibold text-risk mb-[8px]">
            Weet je zeker dat je dit bericht wilt verwijderen?
          </div>
          <div className="flex gap-[8px]">
            <button onClick={handleDelete} className="py-[5px] px-[12px] bg-risk text-on-petrol border-0 rounded-md text-[11px] font-semibold cursor-pointer">
              Ja, verwijderen
            </button>
            <button onClick={() => setConfirming(false)} className="py-[5px] px-[12px] bg-surface text-ink-muted border border-line rounded-md text-[11px] font-semibold cursor-pointer">
              Annuleren
            </button>
          </div>
        </div>
      ) : null}

      {/* Action buttons */}
      <div className="flex gap-[8px] mt-[12px]">
        <button
          onClick={handleApprove}
          disabled={approving || done}
          className="py-[9px] px-[18px] rounded-lg text-[13px] font-bold transition-colors" style={{ background: done ? "var(--done-tint)" : "var(--done)", color: done ? "var(--done)" : "var(--on-petrol)", border: done ? "1px solid var(--line)" : "none", cursor: approving || done ? "default" : "pointer" }}
        >
          {done ? "✓ Verstuurd!" : approving ? "Versturen…" : "✓ Goedkeuren"}
        </button>
        {!done && (
          <>
            <button
              onClick={() => { setEditing(!editing); setConfirming(false); }}
              className="py-[9px] px-[18px] rounded-lg text-[13px] font-semibold bg-surface text-ink-muted border border-line cursor-pointer"
            >
              Aanpassen
            </button>
            <button
              onClick={() => { setConfirming(true); setEditing(false); }}
              className="py-[9px] px-[18px] rounded-lg text-[13px] font-semibold bg-surface text-risk border border-line cursor-pointer"
            >
              ✗ Verwijderen
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── SentCard ───────────────────────────────────────────────────────────────

function SentCard({ msg }: { msg: MessageRow }) {
  const router = useRouter();
  const contactName = msg.contacts?.name ?? "Onbekend";
  const dealAddress = msg.deals?.address ?? "Onbekend adres";
  return (
    <div className="bg-surface border border-line rounded-lg p-[16px] mb-[10px]">
      <div className="flex items-start justify-between gap-[12px] mb-[10px]">
        <div className="flex items-start gap-[10px]">
          <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-on-petrol text-[13px] font-bold shrink-0" style={{ background: avatarBg(contactName) }}>
            {initials(contactName)}
          </div>
          <div>
            <div className="text-[14px] font-semibold text-ink mb-[1px]">{contactName}</div>
            {msg.contacts?.phone && (
              <div className="text-[11px] text-ink-muted mb-[4px]">{msg.contacts.phone}</div>
            )}
            <div className="flex items-center gap-[6px] flex-wrap">
              <span onClick={() => router.push(`/dashboard/${msg.deal_id}`)} className="text-[11px] text-petrol bg-petrol-tint border border-line rounded-lg py-[2px] px-[10px] cursor-pointer">
                {dealAddress}
              </span>
              {msg.deals?.stage && (() => {
                const s = STAGE_BADGE[msg.deals.stage] ?? { bg: "var(--surface-sunken)", color: "var(--ink-muted)" };
                return <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: s.bg, color: s.color }}>{msg.deals.stage.charAt(0).toUpperCase() + msg.deals.stage.slice(1)}</span>;
              })()}
            </div>
            <div className="mt-[6px]">
              <span className="text-[10px] bg-surface-sunken text-ink-muted rounded-lg py-[2px] px-[10px]">
                {msg.trigger_event ?? "Handmatig"}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-[4px] shrink-0">
          <span className="text-[10px] text-ink-muted">
            Verzonden op {msg.sent_at ? formatDateTime(msg.sent_at) : formatDateTime(msg.created_at)}
          </span>
        </div>
      </div>
      <div className="bg-done-tint rounded-sm py-[12px] px-[16px] text-[13px] text-ink leading-[1.6] max-w-[85%]">
        {msg.content}
      </div>
    </div>
  );
}

// ── GenericCard ────────────────────────────────────────────────────────────

function GenericCard({ msg }: { msg: MessageRow }) {
  const router = useRouter();
  const contactName = msg.contacts?.name ?? "Onbekend";
  const dealAddress = msg.deals?.address ?? "Onbekend adres";
  const statusBadge: Record<string, { bg: string; color: string; label: string }> = {
    concept:   { bg: "var(--deadline-tint)", color: "var(--deadline)", label: "Concept" },
    gepland:   { bg: "var(--petrol-tint)", color: "var(--petrol-strong)", label: "Gepland" },
    verzonden: { bg: "var(--done-tint)", color: "var(--done)", label: "Verzonden" },
    mislukt:   { bg: "var(--risk-tint)", color: "var(--risk)", label: "Mislukt" },
  };
  const badge = statusBadge[msg.status] ?? statusBadge.concept;
  return (
    <div className="bg-surface border border-line rounded-lg p-[16px] mb-[10px]">
      <div className="flex items-start justify-between gap-[12px] mb-[10px]">
        <div className="flex items-start gap-[10px]">
          <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-on-petrol text-[13px] font-bold shrink-0" style={{ background: avatarBg(contactName) }}>
            {initials(contactName)}
          </div>
          <div>
            <div className="text-[14px] font-semibold text-ink mb-[1px]">{contactName}</div>
            {msg.contacts?.phone && (
              <div className="text-[11px] text-ink-muted mb-[4px]">{msg.contacts.phone}</div>
            )}
            <div className="flex items-center gap-[6px] flex-wrap">
              <span onClick={() => router.push(`/dashboard/${msg.deal_id}`)} className="text-[11px] text-petrol bg-petrol-tint border border-line rounded-lg py-[2px] px-[10px] cursor-pointer">
                {dealAddress}
              </span>
              {msg.deals?.stage && (() => {
                const s = STAGE_BADGE[msg.deals.stage] ?? { bg: "var(--surface-sunken)", color: "var(--ink-muted)" };
                return <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: s.bg, color: s.color }}>{msg.deals.stage.charAt(0).toUpperCase() + msg.deals.stage.slice(1)}</span>;
              })()}
            </div>
            <div className="mt-[6px]">
              <span className="text-[10px] bg-surface-sunken text-ink-muted rounded-lg py-[2px] px-[10px]">
                {msg.trigger_event ?? "Handmatig"}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-[4px] shrink-0">
          <span className="text-[10px] font-semibold rounded-lg py-[2px] px-[8px]" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
          <span className="text-[10px] text-ink-muted">{timeAgo(msg.created_at)}</span>
        </div>
      </div>
      <div className="bg-done-tint rounded-sm py-[12px] px-[16px] text-[13px] text-ink leading-[1.6] max-w-[85%]">
        {msg.content}
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

export default function WhatsAppPage() {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("pending");

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const { data } = await supabase
      .from("messages")
      .select(`*, deals(id, address, city, stage), contacts(id, name, phone, partner_name)`)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });

    setMessages((data ?? []) as unknown as MessageRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function approveAll() {
    const supabase = createClient();
    const pendingIds = messages.filter((m) => m.status === "concept").map((m) => m.id);
    if (pendingIds.length === 0) return;
    await supabase.from("messages").update({ status: "verzonden", sent_at: new Date().toISOString() }).in("id", pendingIds);
    setMessages((prev) => prev.map((m) => pendingIds.includes(m.id) ? { ...m, status: "verzonden", sent_at: new Date().toISOString() } : m));
  }

  function removeMessage(id: string) {
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }

  const pending   = messages.filter((m) => m.status === "concept");
  const scheduled = messages.filter((m) => m.status === "gepland");
  const sent      = messages.filter((m) => m.status === "verzonden");

  const shown = tab === "pending" ? pending : tab === "gepland" ? scheduled : tab === "verzonden" ? sent : messages;

  const TABS: { id: Tab; label: string; count: number; urgent?: boolean }[] = [
    { id: "pending",   label: "Wacht op goedkeuring", count: pending.length,   urgent: pending.length > 0 },
    { id: "gepland",   label: "Gepland",               count: scheduled.length },
    { id: "verzonden", label: "Verzonden",              count: sent.length },
    { id: "alle",      label: "Alle",                  count: messages.length },
  ];

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-sunken">
        <span className="text-[13px] text-ink-muted">Laden…</span>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Topbar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">WhatsApp Inbox</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">
            {pending.length > 0 ? `${pending.length} ${pending.length === 1 ? "bericht wacht" : "berichten wachten"} op goedkeuring` : "Alles goedgekeurd"}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px]">
        {/* Info banner */}
        <div className="bg-deadline-tint border border-deadline rounded-lg py-[12px] px-[16px] mb-[16px] text-[12px] text-deadline">
          Koppel 360dialog om berichten echt te versturen. Nu worden berichten als verzonden gemarkeerd.
        </div>

        {/* Tabs */}
        <div className="flex border-b border-line mb-[16px] bg-surface rounded-lg py-0 px-[4px]">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className="py-[12px] px-[16px] bg-transparent border-0 text-[13px] cursor-pointer whitespace-nowrap" style={{ borderBottom: active ? "2px solid var(--petrol)" : "2px solid transparent", color: active ? "var(--petrol)" : t.urgent ? "var(--risk)" : "var(--ink-muted)", fontWeight: active ? 600 : 400 }}
              >
                {t.label} ({t.count})
              </button>
            );
          })}
        </div>

        {/* Bulk approve bar */}
        {tab === "pending" && pending.length > 1 && (
          <div className="bg-petrol-tint border border-line rounded-lg py-[10px] px-[16px] flex justify-between items-center mb-[12px]">
            <span className="text-[13px] font-semibold text-petrol">
              {pending.length} berichten wachten op goedkeuring
            </span>
            <button
              onClick={approveAll}
              className="py-[8px] px-[18px] bg-petrol text-on-petrol border-0 rounded-lg text-[12px] font-semibold cursor-pointer"
            >
              Alles goedkeuren
            </button>
          </div>
        )}

        {/* Content */}
        {shown.length === 0 ? (
          tab === "pending" ? (
            <div className="bg-done-tint border border-line rounded-lg p-[40px] text-center">
              <div className="text-[14px] font-semibold text-done mb-[4px]">Alle berichten goedgekeurd</div>
              <div className="text-[12px] text-ink-muted">Geen berichten wachten op goedkeuring</div>
            </div>
          ) : (
            <div className="bg-surface border border-line rounded-lg p-[48px] text-center">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0 mx-auto mb-[12px] block"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <div className="text-[14px] font-semibold text-ink mb-[4px]">Nog geen berichten</div>
              <div className="text-[12px] text-ink-muted">Berichten worden automatisch aangemaakt door Transactly</div>
            </div>
          )
        ) : (
          tab === "pending" ? (
            pending.map((msg) => (
              <PendingCard
                key={msg.id}
                msg={msg}
                onApproved={removeMessage}
                onDeleted={removeMessage}
              />
            ))
          ) : tab === "verzonden" ? (
            sent.map((msg) => <SentCard key={msg.id} msg={msg} />)
          ) : (
            shown.map((msg) => (
              msg.status === "concept" ? (
                <PendingCard key={msg.id} msg={msg} onApproved={removeMessage} onDeleted={removeMessage} />
              ) : msg.status === "verzonden" ? (
                <SentCard key={msg.id} msg={msg} />
              ) : (
                <GenericCard key={msg.id} msg={msg} />
              )
            ))
          )
        )}
      </div>
    </div>
  );
}
