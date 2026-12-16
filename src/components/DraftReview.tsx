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
    <div role="dialog" aria-label={title} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto", padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#64748b" }} aria-label="Sluiten">×</button>
        </div>
        <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 16px" }}>Concepten: er wordt niets verstuurd totdat u het zelf kiest.</p>
        {drafts.map((d, i) => (
          <div key={i} data-testid="draft" style={{ border: "1px solid #e8ecf0", borderRadius: 10, padding: 14, marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 6 }}>{d.recipient === "buyer" ? "Koper" : "Verkoper"}: {d.recipientName} <span style={{ fontWeight: 400, color: "#94a3b8" }}>· {d.trigger}</span></div>
            <textarea value={texts[i]} onChange={(e) => setTexts((t) => t.map((x, k) => (k === i ? e.target.value : x)))} rows={7} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e8ecf0", borderRadius: 8, padding: 10, fontSize: 13, fontFamily: "inherit", lineHeight: 1.5 }} />
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button onClick={() => { void navigator.clipboard?.writeText(texts[i]!); void save(i, "concept"); setS(i, "Gekopieerd en bewaard als concept."); }} style={btn}>Kopiëren</button>
              {d.phone && <a href={`https://wa.me/${d.phone.replace(/\D/g, "")}?text=${encodeURIComponent(texts[i]!)}`} target="_blank" rel="noopener noreferrer" onClick={() => void save(i, "concept")} style={{ ...btn, textDecoration: "none", display: "inline-block" }}>Open in WhatsApp</a>}
              <button onClick={() => void sendEmail(i)} style={{ ...btn, background: "#0284c7", color: "#fff", border: "none" }}>Goedkeuren en e-mailen</button>
              <span style={{ fontSize: 12, color: "#64748b" }}>{status[i]}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const btn: React.CSSProperties = { padding: "7px 12px", background: "#fff", border: "1px solid #e8ecf0", borderRadius: 8, fontSize: 12, fontWeight: 600, color: "#0f172a", cursor: "pointer" };
