"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui";
import { loadPlanData, planOf, type PlanData } from "@/lib/agenda-store";
import { todayISO } from "@/lib/dates";
import type { PlanItem } from "@/lib/agenda-plan";
import NewAppointment from "./NewAppointment";

/** "Nieuwe afspraak" on a deal: the deal is preselected; the overlap check uses the agent's whole agenda. */
export default function DealNewAppointment({ dealId, address, agentId, contacts }: { dealId: string; address: string; agentId: string | null; contacts: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ items: PlanItem[]; data: PlanData } | null>(null);
  const [saved, setSaved] = useState(false);
  const start = async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const data = await loadPlanData(supabase, user.id);
    setState({ data, items: planOf(data, todayISO()) });
    setOpen(true); setSaved(false);
  };
  return (
    <>
      <Button size="sm" onClick={start}>Nieuwe afspraak</Button>
      {saved && <span role="status" className="ml-2 text-[12px] text-done">Afspraak opgeslagen, zie Agenda.</span>}
      {open && state && (
        <NewAppointment deals={[{ id: dealId, label: address, agent_id: agentId }]} defaultDealId={dealId} contacts={contacts.length ? contacts : state.data.contacts} agents={state.data.agents}
          items={state.items} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); setSaved(true); }} />
      )}
    </>
  );
}
