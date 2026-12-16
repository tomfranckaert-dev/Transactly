"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Draft } from "@/lib/drafts";

export interface DraftTarget extends Draft {
  email?: string | null;
  phone?: string | null;
  dealId: string;
  contactId?: string | null;
}

/**
 * Review screen for message drafts. Nothing is sent automatically: the agent edits a draft and then chooses
 * to copy it, open WhatsApp (the agent presses send there) or send it by e-mail. In demo mode the e-mail
 * route sends nothing and says so.
 */
export default function DraftReview({ drafts, title, onClose }: { drafts: DraftTarget[]; title: string; onClose: () => void }) {
  const [texts, setTexts] = useState(drafts.map((d) => d.body));
  const [status, setStatus] = useState<string[]>(drafts.map(() => ""));
  const setS = (i: number, v: string) => setStatus((s) => s.map((x, k) => (k === i ? v : x)));

  async function save(i: number, state: "concept" | "verzonden") {
    const d = drafts[i]!;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("messages").insert({ owner_id: user.id, deal_id: d.dealId, contact_id: d.contactId ?? null, channel: d.email ? "email" : "whatsapp", content: texts[i], status: state, trigger_event: d.trigger, scheduled_at: null });
  }

  async function sendEmail(i: number) {
    const d = drafts[i]!;
    if (!d.email) { setS(i, "Geen e-mailadres bekend."); return; }
    setS(i, "Versturen…");
    const res = await fetch("/api/send-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: d.email, subject: d.subject, html: `<p>${texts[i]!.replace(/\n/g, "<br/>")}</p>` }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setS(i, "Versturen mislukt."); return; }
    await save(i, "verzonden");
    setS(i, json.demo ? "Demo-modus: er is niets verzonden." : "Verzonden.");
  }

  return (
    <div role="dialog" aria-label={title} className="fixed inset-0 bg-[rgba(15,23,42,0.45)] z-[80] flex items-center justify-center p-[16px]">
      <div className="bg-surface rounded-lg w-full max-w-[640px] max-h-[90vh] overflow-y-auto p-[24px]">
        <div className="flex justify-between items-center mb-[4px]">
          <h2 className="m-0 text-[17px]">{title}</h2>
          <button onClick={onClose} className="bg-transparent border-0 text-[20px] cursor-pointer text-ink-muted" aria-label="Sluiten">×</button>
        </div>
        <p className="text-[12px] text-ink-muted mt-0 mx-0 mb-[16px]">Concepten: er wordt niets verstuurd totdat u het zelf kiest.</p>
        {drafts.map((d, i) => (
          <div key={i} data-testid="draft" className="border border-line rounded-lg p-[14px] mb-[12px]">
            <div className="text-[12px] font-bold text-ink mb-[6px]">{d.recipient === "buyer" ? "Koper" : "Verkoper"}: {d.recipientName} <span className="font-normal text-ink-muted">· {d.trigger}</span></div>
            <textarea value={texts[i]} onChange={(e) => setTexts((t) => t.map((x, k) => (k === i ? e.target.value : x)))} rows={7} className="w-full box-border border border-line rounded-lg p-[10px] text-[13px] leading-[1.5]" />
            <div className="flex gap-[8px] mt-[8px] flex-wrap items-center">
              <button onClick={() => { void navigator.clipboard?.writeText(texts[i]!); void save(i, "concept"); setS(i, "Gekopieerd en bewaard als concept."); }} style={btn}>Kopiëren</button>
              {d.phone && <a href={`https://wa.me/${d.phone.replace(/\D/g, "")}?text=${encodeURIComponent(texts[i]!)}`} target="_blank" rel="noopener noreferrer" onClick={() => void save(i, "concept")} className="no-underline inline-block" style={{ ...btn }}>Open in WhatsApp</a>}
              <button onClick={() => void sendEmail(i)} className="bg-petrol text-on-petrol border-0" style={{ ...btn }}>Goedkeuren en e-mailen</button>
              <span className="text-[12px] text-ink-muted">{status[i]}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const btn: React.CSSProperties = { padding: "7px 12px", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, fontWeight: 600, color: "var(--ink)", cursor: "pointer" };
