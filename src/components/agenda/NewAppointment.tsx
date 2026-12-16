"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui";
import { APPOINTMENT_LABEL, APPOINTMENT_TYPES, localToUtc, overlapWarning, type AppointmentType, type PlanItem } from "@/lib/agenda-plan";
import { todayISO } from "@/lib/dates";

const field = "h-9 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink";

export interface DealOption { id: string; label: string; agent_id: string | null }
export interface ContactOption { id: string; name: string }
export interface AgentOption { id: string; name: string }

/** B5: a new appointment (type, date, time, deal or contact). Warns when it overlaps another appointment of the same agent. */
export default function NewAppointment({ deals, contacts, agents, items, defaultDealId, onSaved, onClose }: {
  deals: DealOption[]; contacts: ContactOption[]; agents: AgentOption[]; items: PlanItem[]; defaultDealId?: string | null;
  onSaved: () => void; onClose: () => void;
}) {
  const [type, setType] = useState<AppointmentType>("waardebepaling");
  const [date, setDate] = useState(todayISO());
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("11:00");
  const [dealId, setDealId] = useState(defaultDealId ?? "");
  const [contactId, setContactId] = useState("");
  const [agentId, setAgentId] = useState(deals.find((d) => d.id === defaultDealId)?.agent_id ?? "");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const warning = useMemo(() => overlapWarning({ agentId: agentId || null, date, start, end }, items), [agentId, date, start, end, items]);
  const needsTarget = !dealId && !contactId;

  const save = async () => {
    setError(null);
    if (needsTarget) { setError("Kies een dossier of een contact."); return; }
    if (end <= start) { setError("Het einde ligt voor het begin."); return; }
    setBusy(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBusy(false); setError("Niet ingelogd."); return; }
    const { error: e } = await supabase.from("appointments").insert({
      owner_id: user.id, deal_id: dealId || null, contact_id: contactId || null, agent_id: agentId || null, type,
      starts_at: localToUtc(date, start), ends_at: localToUtc(date, end), location: location || null, status: "gepland", note: note || null,
    });
    setBusy(false);
    if (e) { setError(`Opslaan mislukt: ${e.message}`); return; }
    onSaved();
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="na-titel" className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 md:items-center md:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-[520px] overflow-y-auto rounded-t-xl bg-surface p-4 md:rounded-xl md:p-5" onClick={(e) => e.stopPropagation()}>
        <h2 id="na-titel" className="m-0 text-[16px] font-semibold text-ink">Nieuwe afspraak</h2>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Soort
            <select className={field} value={type} onChange={(e) => setType(e.target.value as AppointmentType)}>
              {APPOINTMENT_TYPES.map((t) => <option key={t} value={t}>{APPOINTMENT_LABEL[t]}</option>)}
            </select></label>
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-3 flex flex-col gap-1 text-[12px] text-ink-muted sm:col-span-1">Datum<input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Van<input type="time" className={field} value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Tot<input type="time" className={field} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Dossier
            <select className={field} value={dealId} onChange={(e) => { setDealId(e.target.value); const d = deals.find((x) => x.id === e.target.value); if (d?.agent_id) setAgentId(d.agent_id); }}>
              <option value="">Geen dossier</option>{deals.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Contact (zonder dossier)
            <select className={field} value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">Geen contact</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          {agents.length > 0 && (
            <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Makelaar
              <select className={field} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                <option value="">Niet toegewezen</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select></label>
          )}
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Locatie (optioneel)<input className={field} value={location} onChange={(e) => setLocation(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Notitie (optioneel)<input className={field} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {warning && <p role="alert" className="m-0 mt-3 rounded-md bg-deadline-tint px-3 py-2 text-[13px] text-deadline">{warning} Je kunt de afspraak toch opslaan.</p>}
        {error && <p role="alert" className="m-0 mt-3 rounded-md bg-risk-tint px-3 py-2 text-[13px] text-risk">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Annuleren</Button>
          <Button variant="primary" disabled={busy} onClick={save}>Afspraak opslaan</Button>
        </div>
      </div>
    </div>
  );
}
