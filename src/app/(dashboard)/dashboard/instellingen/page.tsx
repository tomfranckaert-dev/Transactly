"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const inp: React.CSSProperties = {
  width: "100%", padding: "9px 12px", border: "1px solid var(--line)", borderRadius: "8px",
  fontSize: "13px", color: "var(--ink)", background: "var(--surface)", outline: "none",
  boxSizing: "border-box", fontFamily: "inherit",
};
const lbl: React.CSSProperties = {
  display: "block", fontSize: "10px", fontWeight: "600", color: "var(--ink-muted)",
  textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: "6px",
};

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

function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between py-[12px] px-0 border-b border-line">
      <div>
        <div className="text-[13px] font-medium text-ink">{label}</div>
        {sub && <div className="text-[11px] text-ink-muted mt-[2px]">{sub}</div>}
      </div>
      <button
        onClick={() => onChange(!checked)}
        className="w-[40px] h-[22px] rounded-lg border-0 cursor-pointer relative transition-colors shrink-0" style={{ background: checked ? "var(--petrol)" : "var(--line)" }}
      >
        <span className="absolute top-[3px] w-[16px] h-[16px] rounded-full bg-surface transition-colors" style={{ left: checked ? "21px" : "3px" }} />
      </button>
    </div>
  );
}

export default function InstellingenPage() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const [notifNewDeal,     setNotifNewDeal]     = useState(true);
  const [notifDealClosed,  setNotifDealClosed]  = useState(true);
  const [notifWhatsApp,    setNotifWhatsApp]     = useState(false);
  const [notifWwft,        setNotifWwft]         = useState(true);
  const [notifAgenda,      setNotifAgenda]       = useState(true);

  const [realworksKey, setRealworksKey] = useState("rw_••••••••••••••••");
  const [anthropicKey, setAnthropicKey] = useState("sk-ant-••••••••••••");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setEmail(user.email ?? "");
      const { data: agent } = await supabase
        .from("agents")
        .select("name, phone, office_name")
        .eq("id", user.id)
        .single();
      if (agent) {
        if (agent.name) setName(agent.name);
        if (agent.phone) setPhone(agent.phone);
        if (agent.office_name) setCompany(agent.office_name);
      }
    }
    load();
  }, []);

  async function handleSaveProfile() {
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("agents").update({
        name: name || null,
        phone: phone || null,
        office_name: company || null,
      }).eq("id", user.id);
    }
    setSaving(false);
    setToast("Profiel opgeslagen");
    setTimeout(() => setToast(""), 2500);
  }

  async function handleChangePassword() {
    const supabase = createClient();
    await supabase.auth.resetPasswordForEmail(email);
    setToast("Wachtwoord reset e-mail verstuurd");
    setTimeout(() => setToast(""), 3000);
  }

  async function handleTestDigest() {
    const res = await fetch("/api/digest", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.NEXT_PUBLIC_CRON_SECRET ?? ""}` },
    });
    if (res.ok) {
      setToast(`E-mail verstuurd naar ${email}`);
    } else {
      setToast("Versturen mislukt — controleer CRON_SECRET");
    }
    setTimeout(() => setToast(""), 3000);
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {toast && (
        <div className="fixed bottom-[24px] right-[24px] bg-ink text-on-petrol py-[12px] px-[18px] rounded-lg text-[13px] font-semibold z-[999]">
          {toast}
        </div>
      )}

      {/* Top bar */}
      <div className="h-[56px] bg-surface border-b border-line flex items-center py-0 px-[24px] shrink-0">
        <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Instellingen</span>
        <span className="text-[13px] text-ink-muted ml-[12px]">Beheer je account en voorkeuren</span>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px]">
        <div className="max-w-[640px]">

          {/* Profile */}
          <Section title="Profiel" subtitle="Je persoonlijke gegevens als makelaar">
            <div className="grid grid-cols-[1fr_1fr] gap-[12px] mb-[12px]">
              <div><label style={lbl}>Volledige naam</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bijv. Jan de Vries" style={inp} /></div>
              <div><label style={lbl}>Telefoonnummer</label><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+31 6 12 34 56 78" style={inp} /></div>
              <div><label style={lbl}>E-mailadres</label><input value={email} onChange={(e) => setEmail(e.target.value)} style={inp} /></div>
              <div><label style={lbl}>Kantoor / Bedrijfsnaam</label><input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Bijv. Havenstad Makelaars" style={inp} /></div>
            </div>
            <div className="flex gap-[8px]">
              <button onClick={handleSaveProfile} disabled={saving} className="bg-petrol border-0 rounded-lg py-[9px] px-[18px] text-[13px] font-semibold text-on-petrol cursor-pointer" style={{ opacity: saving ? 0.6 : 1 }}>
                {saving ? "Opslaan…" : "Wijzigingen opslaan"}
              </button>
              <button onClick={handleChangePassword} className="bg-surface border border-line rounded-lg py-[9px] px-[18px] text-[13px] font-semibold text-ink-muted cursor-pointer">
                Wachtwoord wijzigen
              </button>
            </div>
          </Section>

          {/* Notifications */}
          <Section title="E-mailmeldingen" subtitle="Kies wanneer je een melding wilt ontvangen">
            <Toggle checked={notifNewDeal}    onChange={setNotifNewDeal}    label="Nieuwe deal aangemaakt"      sub="E-mail bij elke nieuwe transactie" />
            <Toggle checked={notifDealClosed} onChange={setNotifDealClosed} label="Deal gesloten"               sub="Bevestiging bij afsluiten van een deal" />
            <Toggle checked={notifWhatsApp}   onChange={setNotifWhatsApp}   label="WhatsApp bericht verzonden"  sub="Melding bij versturen van automatisch bericht" />
            <Toggle checked={notifWwft}       onChange={setNotifWwft}       label="Wwft herinnering"            sub="Waarschuwing als dossier incompleet is" />
            <Toggle checked={notifAgenda}     onChange={setNotifAgenda}     label="Agenda herinneringen"        sub="24 uur voor bezichtiging of overdracht" />
          </Section>

          {/* Integrations */}
          <Section title="Integraties" subtitle="Verbonden externe systemen">
            {[
              { label: "Realworks API Key", value: realworksKey, set: setRealworksKey, status: "Verbonden", statusColor: "var(--done)", statusBg: "var(--done-tint)", statusBorder: "var(--line)" },
              { label: "Anthropic API Key (AI berichten)", value: anthropicKey, set: setAnthropicKey, status: "Verbonden", statusColor: "var(--done)", statusBg: "var(--done-tint)", statusBorder: "var(--line)" },
            ].map((item) => (
              <div key={item.label} className="mb-[14px]">
                <div className="flex justify-between items-center mb-[6px]">
                  <label style={lbl}>{item.label}</label>
                  <span className="text-[10px] font-semibold py-[2px] px-[8px] rounded-lg" style={{ background: item.statusBg, color: item.statusColor, border: `1px solid ${item.statusBorder}` }}>{item.status}</span>
                </div>
                <input type="password" value={item.value} onChange={(e) => item.set(e.target.value)} style={inp} />
              </div>
            ))}
            <div className="bg-petrol-tint border border-line rounded-lg py-[10px] px-[14px] text-[12px] text-petrol-strong">
              API sleutels worden versleuteld opgeslagen en nooit gedeeld.
            </div>
          </Section>

          {/* Daily digest */}
          <Section title="Dag e-mail digest" subtitle="Ontvang elke ochtend om 07:00 een overzicht van je dag">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13px] font-medium text-ink">Ochtend digest</div>
                <div className="text-[11px] text-ink-muted mt-[2px]">Urgente acties, agenda, courtage en openstaande berichten</div>
              </div>
              <button
                onClick={handleTestDigest}
                className="py-[8px] px-[16px] bg-surface border border-line rounded-lg text-[12px] font-semibold text-ink-muted cursor-pointer whitespace-nowrap"
              >
                Test dag email versturen
              </button>
            </div>
          </Section>

          {/* Danger zone */}
          <Section title="Account" subtitle="Accountbeheer en gegevensverwijdering">
            <div className="flex flex-col gap-[10px]">
              <div className="flex justify-between items-center py-[12px] px-[16px] bg-surface-sunken border border-line rounded-lg">
                <div>
                  <div className="text-[13px] font-medium text-ink">Gegevens exporteren</div>
                  <div className="text-[11px] text-ink-muted">Download al je deals en contacten als CSV</div>
                </div>
                <button onClick={() => { setToast("Export wordt voorbereid…"); setTimeout(() => setToast(""), 2500); }} className="py-[7px] px-[14px] bg-surface border border-line rounded-lg text-[12px] font-semibold text-ink-muted cursor-pointer">
                  Exporteren
                </button>
              </div>
              <div className="flex justify-between items-center py-[12px] px-[16px] bg-risk-tint border border-risk-tint rounded-lg">
                <div>
                  <div className="text-[13px] font-medium text-risk">Account verwijderen</div>
                  <div className="text-[11px] text-ink-muted">Verwijder je account en alle gegevens permanent</div>
                </div>
                <button className="py-[7px] px-[14px] bg-surface border border-risk-tint rounded-lg text-[12px] font-semibold text-risk cursor-pointer">
                  Verwijderen
                </button>
              </div>
            </div>
          </Section>

        </div>
      </div>
    </div>
  );
}
