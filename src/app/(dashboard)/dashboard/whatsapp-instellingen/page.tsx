"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

// ─── Types ────────────────────────────────────────────────────────────────────

type ToneKey = "professioneel" | "vriendelijk" | "direct" | "luxe";

interface Sequence {
  id?: string;
  trigger_key: string;
  enabled: boolean;
  timing_value: number;
  timing_unit: string;
  recipient: string;
  template: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TONES: { key: ToneKey; icon: string; label: string; sub: string }[] = [
  { key: "professioneel", icon: "", label: "Professioneel & Formeel", sub: "Geachte heer/mevrouw, zakelijke toon" },
  { key: "vriendelijk",   icon: "", label: "Vriendelijk & Persoonlijk", sub: "Hi [naam], warme informele toon" },
  { key: "direct",        icon: "", label: "Direct & Kort",             sub: "Kort en bondig, geen poespas" },
  { key: "luxe",          icon: "", label: "Luxe & Exclusief",          sub: "Premium uitstraling, voor high-end kantoren" },
];

const VARIABLES = ["[naam]", "[adres]", "[datum]", "[prijs]", "[makelaar]", "[tijd]"];

const DEFAULTS: Omit<Sequence, "id">[] = [
  {
    trigger_key: "welkomst",
    enabled: true, timing_value: 0, timing_unit: "uur", recipient: "koper",
    template: "Hi [naam], welkom! Ik ben [makelaar] en begeleid je bij de aankoop van [adres]. Ik houd je op de hoogte van alle stappen. Vragen? Je kunt me altijd bereiken!",
  },
  {
    trigger_key: "bezichtiging_bevestiging",
    enabled: true, timing_value: 0, timing_unit: "uur", recipient: "koper",
    template: "Hi [naam], je bezichtiging voor [adres] is bevestigd op [datum]. Tot dan! — [makelaar]",
  },
  {
    trigger_key: "bezichtiging_herinnering",
    enabled: true, timing_value: 24, timing_unit: "uur", recipient: "koper",
    template: "Reminder: morgen bezichtiging [adres] om [tijd]. Tot morgen! — [makelaar]",
  },
  {
    trigger_key: "followup_bezichtiging",
    enabled: true, timing_value: 2, timing_unit: "uur", recipient: "koper",
    template: "Hi [naam], hopelijk was de bezichtiging naar wens! Heb je vragen of wil je een bod bespreken? — [makelaar]",
  },
  {
    trigger_key: "document_ondertekening",
    enabled: true, timing_value: 0, timing_unit: "uur", recipient: "beide",
    template: "Hi [naam], er staat een document klaar voor je handtekening voor [adres]. Check je e-mail! — [makelaar]",
  },
  {
    trigger_key: "herinnering_ondertekening",
    enabled: true, timing_value: 3, timing_unit: "dagen", recipient: "beide",
    template: "Friendly reminder: het document voor [adres] wacht nog op je handtekening. Lukt het? — [makelaar]",
  },
  {
    trigger_key: "overdracht_herinnering",
    enabled: true, timing_value: 3, timing_unit: "dagen", recipient: "koper",
    template: "Hi [naam], de overdracht van [adres] is over 3 dagen op [datum]. Vergeet je ID niet mee te nemen! — [makelaar]",
  },
  {
    trigger_key: "gefeliciteerd_overdracht",
    enabled: true, timing_value: 0, timing_unit: "uur", recipient: "koper",
    template: "Gefeliciteerd met jullie nieuwe woning op [adres]! Het was een plezier om jullie te begeleiden. — [makelaar]",
  },
];

const TRIGGER_META: Record<string, { name: string; timingLabel: string }> = {
  welkomst:                  { name: "Welkomstbericht",              timingLabel: "Bij aanmaken deal" },
  bezichtiging_bevestiging:  { name: "Bezichtiging bevestiging",     timingLabel: "Bij bezichtiging ingepland" },
  bezichtiging_herinnering:  { name: "Bezichtiging herinnering",     timingLabel: "Voor bezichtiging" },
  followup_bezichtiging:     { name: "Follow-up na bezichtiging",    timingLabel: "Na bezichtiging" },
  document_ondertekening:    { name: "Document ondertekening",       timingLabel: "Bij document verstuurd" },
  herinnering_ondertekening: { name: "Herinnering ondertekening",    timingLabel: "Document nog niet getekend" },
  overdracht_herinnering:    { name: "Overdracht herinnering",       timingLabel: "Voor overdracht" },
  gefeliciteerd_overdracht:  { name: "Gefeliciteerd na overdracht",  timingLabel: "Na overdracht" },
};

// ─── Styles ──────────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
  width: "100%", padding: "9px 12px", border: "1px solid var(--line)", borderRadius: "8px",
  fontSize: "13px", color: "var(--ink)", background: "var(--surface)", outline: "none",
  boxSizing: "border-box", fontFamily: "inherit",
};
const lbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "600", color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface border border-line rounded-lg overflow-hidden mb-[16px]">
      <div className="py-[16px] px-[20px] border-b border-line">
        <div className="text-[14px] font-semibold text-ink">{title}</div>
        {subtitle && <div className="text-[12px] text-ink-muted mt-[2px]">{subtitle}</div>}
      </div>
      <div className="p-[20px]">{children}</div>
    </div>
  );
}

// ─── Mini toggle ──────────────────────────────────────────────────────────────

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
      className="w-[36px] h-[20px] rounded-lg border-0 cursor-pointer relative transition-colors shrink-0" style={{ background: checked ? "var(--petrol)" : "var(--line)" }}
    >
      <span className="absolute top-[2px] w-[16px] h-[16px] rounded-full bg-surface transition-colors" style={{ left: checked ? "18px" : "2px" }} />
    </button>
  );
}

// ─── Sequence card ────────────────────────────────────────────────────────────

function SequenceCard({
  seq,
  onChange,
  onSave,
  saving,
}: {
  seq: Sequence;
  onChange: (updated: Sequence) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const meta = TRIGGER_META[seq.trigger_key] ?? { name: seq.trigger_key, timingLabel: "" };

  const timingDisplay = seq.timing_value === 0
    ? "Direct"
    : `${seq.timing_value} ${seq.timing_unit} na trigger`;

  function insertVariable(v: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const next = seq.template.slice(0, start) + v + seq.template.slice(end);
    onChange({ ...seq, template: next });
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + v.length, start + v.length);
    }, 0);
  }

  return (
    <div className="border border-line rounded-lg mb-[8px] overflow-hidden">
      {/* Collapsed header */}
      <div
        onClick={() => setExpanded((p) => !p)}
        className="flex items-center gap-[12px] py-[12px] px-[14px] cursor-pointer" style={{ background: expanded ? "var(--surface-sunken)" : "var(--surface)" }}
      >
        <Toggle checked={seq.enabled} onChange={(v) => onChange({ ...seq, enabled: v })} />
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold" style={{ color: seq.enabled ? "var(--ink)" : "var(--ink-muted)" }}>{meta.name}</div>
          <div className="text-[11px] text-ink-muted mt-[1px]">
            {meta.timingLabel} · {timingDisplay}
          </div>
        </div>
        <span
          onClick={(e) => { e.stopPropagation(); setExpanded((p) => !p); }}
          className="text-[12px] font-medium text-petrol cursor-pointer shrink-0"
        >
          {expanded ? "Sluiten" : "Bewerken"}
        </span>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="py-[16px] px-[14px] border-t border-line bg-surface">
          {/* Timing row */}
          <div className="mb-[14px]">
            <label style={lbl}>Timing</label>
            <div className="flex items-center gap-[8px]">
              <span className="text-[13px] text-ink-muted">Verstuur</span>
              <input
                type="number"
                min={0}
                value={seq.timing_value}
                onChange={(e) => onChange({ ...seq, timing_value: parseInt(e.target.value) || 0 })}
                className="w-[64px]" style={{ ...inp }}
              />
              <select
                value={seq.timing_unit}
                onChange={(e) => onChange({ ...seq, timing_unit: e.target.value })}
                className="w-[90px]" style={{ ...inp }}
              >
                <option value="uur">uur</option>
                <option value="dagen">dagen</option>
              </select>
              <span className="text-[13px] text-ink-muted">na trigger</span>
            </div>
          </div>

          {/* Recipient */}
          <div className="mb-[14px]">
            <label style={lbl}>Ontvanger</label>
            <select
              value={seq.recipient}
              onChange={(e) => onChange({ ...seq, recipient: e.target.value })}
              style={inp}
            >
              <option value="koper">Koper</option>
              <option value="verkoper">Verkoper</option>
              <option value="beide">Koper & Verkoper</option>
              <option value="notaris">Notaris</option>
            </select>
          </div>

          {/* Template */}
          <div className="mb-[10px]">
            <label style={lbl}>Berichttemplate</label>
            <textarea
              ref={textareaRef}
              value={seq.template}
              onChange={(e) => onChange({ ...seq, template: e.target.value })}
              rows={4}
              className="resize-y leading-[1.5]" style={{ ...inp }}
            />
          </div>

          {/* Variable pills */}
          <div className="flex flex-wrap gap-[6px] mb-[14px]">
            {VARIABLES.map((v) => (
              <button
                key={v}
                onClick={() => insertVariable(v)}
                className="py-[3px] px-[10px] bg-petrol-tint border border-line rounded-lg text-[11px] font-semibold text-petrol cursor-pointer"
              >
                {v}
              </button>
            ))}
          </div>

          <button
            onClick={onSave}
            disabled={saving}
            className="bg-petrol border-0 rounded-lg py-[8px] px-[16px] text-[12px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving ? 0.6 : 1 }}
          >
            {saving ? "Opslaan…" : "Opslaan"}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Preview helpers ──────────────────────────────────────────────────────────

function fillPreview(template: string, officeName: string) {
  const today = new Date();
  const datum = today.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
  return template
    .replace(/\[naam\]/g, "Thomas")
    .replace(/\[adres\]/g, "Keizersgracht 412")
    .replace(/\[makelaar\]/g, officeName || "De Boer Makelaardij")
    .replace(/\[datum\]/g, datum)
    .replace(/\[prijs\]/g, "€ 475.000")
    .replace(/\[tijd\]/g, "14:00");
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function WhatsAppInstellingenPage() {
  const [tone, setTone]             = useState<ToneKey>("vriendelijk");
  const [officeName, setOfficeName] = useState("");
  const [signature, setSignature]   = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [sequences, setSequences]   = useState<Sequence[]>([]);
  const [savingSeq, setSavingSeq]   = useState<string | null>(null);
  const [userId, setUserId]         = useState<string | null>(null);

  const [toast, setToast]           = useState("");

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  // ── Load ────────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    setUserId(user.id);

    // Load agent profile
    const { data: agent } = await supabase
      .from("agents")
      .select("whatsapp_tone, whatsapp_office_name, whatsapp_signature")
      .eq("id", user.id)
      .single();

    if (agent) {
      if (agent.whatsapp_tone) setTone(agent.whatsapp_tone as ToneKey);
      if (agent.whatsapp_office_name) setOfficeName(agent.whatsapp_office_name);
      if (agent.whatsapp_signature) setSignature(agent.whatsapp_signature);
    }

    // Load sequences
    const { data: seqs } = await supabase
      .from("whatsapp_sequences")
      .select("*")
      .eq("agent_id", user.id)
      .order("created_at", { ascending: true });

    if (seqs && seqs.length > 0) {
      setSequences(seqs as Sequence[]);
    } else {
      // Insert defaults
      const inserts = DEFAULTS.map((d) => ({ ...d, agent_id: user.id }));
      const { data: inserted } = await supabase
        .from("whatsapp_sequences")
        .insert(inserts)
        .select("*");
      if (inserted) setSequences(inserted as Sequence[]);
      else setSequences(DEFAULTS.map((d) => ({ ...d })));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Save profile ─────────────────────────────────────────────────────────────

  async function handleSaveProfile() {
    setSavingProfile(true);
    const supabase = createClient();
    if (userId) {
      await supabase.from("agents").update({
        whatsapp_tone: tone,
        whatsapp_office_name: officeName,
        whatsapp_signature: signature,
      }).eq("id", userId);
    }
    setSavingProfile(false);
    showToast("Instellingen opgeslagen");
  }

  // ── Save sequence ─────────────────────────────────────────────────────────────

  async function handleSaveSequence(seq: Sequence) {
    setSavingSeq(seq.trigger_key);
    const supabase = createClient();
    if (seq.id) {
      await supabase.from("whatsapp_sequences").update({
        enabled: seq.enabled,
        timing_value: seq.timing_value,
        timing_unit: seq.timing_unit,
        recipient: seq.recipient,
        template: seq.template,
        updated_at: new Date().toISOString(),
      }).eq("id", seq.id);
    } else if (userId) {
      const { data } = await supabase.from("whatsapp_sequences").insert({
        agent_id: userId,
        trigger_key: seq.trigger_key,
        enabled: seq.enabled,
        timing_value: seq.timing_value,
        timing_unit: seq.timing_unit,
        recipient: seq.recipient,
        template: seq.template,
      }).select().single();
      if (data) {
        setSequences((prev) => prev.map((s) => s.trigger_key === seq.trigger_key ? { ...s, id: data.id } : s));
      }
    }
    setSavingSeq(null);
    showToast("Sequentie opgeslagen");
  }

  function updateSequence(triggerKey: string, updated: Sequence) {
    setSequences((prev) => prev.map((s) => s.trigger_key === triggerKey ? updated : s));
  }

  // ── Preview ──────────────────────────────────────────────────────────────────

  const previewTemplate = sequences.find((s) => s.trigger_key === "welkomst")?.template ?? DEFAULTS[0].template;
  const previewText = fillPreview(previewTemplate, officeName);
  const now = new Date();
  const previewTime = `${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          {toast}
        </div>
      )}

      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] shrink-0">
        <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">WhatsApp Instellingen</span>
        <span className="text-[13px] text-ink-muted ml-[12px]">Stel in welke berichten automatisch worden verstuurd en in welke tone of voice</span>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px]">
        <div className="max-w-[680px]">

          {/* ── Section 1: Tone of Voice ── */}
          <Section title="Tone of Voice" subtitle="Hoe communiceert jouw kantoor?">
            <div className="grid grid-cols-[1fr_1fr] gap-[10px] mb-[20px]">
              {TONES.map((t) => {
                const selected = tone === t.key;
                return (
                  <button
                    key={t.key}
                    onClick={() => setTone(t.key)}
                    className="rounded-lg py-[14px] px-[16px] cursor-pointer text-left transition-colors" style={{ border: `1px solid ${selected ? "var(--petrol)" : "var(--line)"}`, background: selected ? "var(--petrol-tint)" : "var(--surface)" }}
                  >
                    <div className="text-[20px] mb-[6px]">{t.icon}</div>
                    <div className="text-[13px] font-semibold mb-[3px]" style={{ color: selected ? "var(--petrol)" : "var(--ink)" }}>{t.label}</div>
                    <div className="text-[11px] text-ink-muted leading-[1.4]">{t.sub}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-[1fr_1fr] gap-[12px] mb-[16px]">
              <div>
                <label style={lbl}>Kantoor naam in berichten</label>
                <input value={officeName} onChange={(e) => setOfficeName(e.target.value)} placeholder="Bijv. Havenstad Makelaars" style={inp} />
              </div>
              <div>
                <label style={lbl}>Handtekening</label>
                <input value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="Bijv. Met vriendelijke groet, Sanne" style={inp} />
              </div>
            </div>

            <button
              onClick={handleSaveProfile}
              disabled={savingProfile}
              className="bg-petrol border-0 rounded-lg py-[9px] px-[18px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: savingProfile ? 0.6 : 1 }}
            >
              {savingProfile ? "Opslaan…" : "Opslaan"}
            </button>
          </Section>

          {/* ── Section 2: Sequences ── */}
          <Section title="Automatische berichten" subtitle="Pas aan welke berichten automatisch worden verstuurd en wanneer">
            {sequences.length === 0
              ? DEFAULTS.map((d) => (
                  <SequenceCard
                    key={d.trigger_key}
                    seq={d}
                    onChange={(u) => updateSequence(d.trigger_key, u)}
                    onSave={() => handleSaveSequence(d)}
                    saving={savingSeq === d.trigger_key}
                  />
                ))
              : sequences.map((seq) => (
                  <SequenceCard
                    key={seq.trigger_key}
                    seq={seq}
                    onChange={(u) => updateSequence(seq.trigger_key, u)}
                    onSave={() => handleSaveSequence(seq)}
                    saving={savingSeq === seq.trigger_key}
                  />
                ))
            }
          </Section>

          {/* ── Section 3: Preview ── */}
          <Section title="Voorbeeld bericht" subtitle="Zo ziet een bericht eruit met jouw tone of voice instellingen">
            <div className="bg-done-tint p-[20px] rounded-lg">
              <div className="flex items-end gap-[10px]">
                {/* Avatar */}
                <div className="w-[32px] h-[32px] rounded-full bg-done flex items-center justify-center text-on-petrol text-[13px] font-bold shrink-0 mb-[20px]">
                  T
                </div>
                <div>
                  {/* Bubble */}
                  <div className="bg-surface rounded-sm py-[14px] px-[18px] max-w-[320px] text-[13px] text-ink leading-[1.5] whitespace-pre-wrap">
                    {previewText}
                  </div>
                  {/* Timestamp */}
                  <div className="text-[11px] text-ink-muted mt-[4px] pl-[4px]">
                    {previewTime}                   </div>
                </div>
              </div>
            </div>
            <div className="mt-[12px] text-[12px] text-ink-muted">
              Gebaseerd op het welkomstbericht · variabelen ingevuld met voorbeelddata
            </div>
          </Section>

        </div>
      </div>
    </div>
  );
}
