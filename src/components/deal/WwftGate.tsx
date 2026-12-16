"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { logOverride } from "@/lib/wwft-store";
import { dealParties, koopakteGate, overrideReasonValid, OVERRIDE_MIN_REASON, PARTY_LABEL, ROLE_LABEL, type Gate, type WwftDeal, type WwftRecord } from "@/lib/wwft";
import type { DealStage } from "@/types/database";
import { STAGE_LABEL } from "@/lib/deals";

interface Pending { deal: WwftDeal; target: DealStage; gate: Gate; resolve: (ok: boolean) => void }

/**
 * W4: before a deal enters koopakte or a later stage, check its Wwft file. When it is incomplete a
 * blocking dialog lists what is missing; going on anyway needs a reason, which is logged first.
 * Usage: `const { guard, dialog } = useWwftGate(); if (!(await guard(deal, "koopakte"))) return;`
 */
export function useWwftGate() {
  const [pending, setPending] = useState<Pending | null>(null);
  const resolver = useRef<Pending | null>(null);

  const guard = useCallback(async (deal: WwftDeal, target: DealStage): Promise<boolean> => {
    const { data } = await createClient().from("wwft_entries").select("*").eq("deal_id", deal.id);
    const gate = koopakteGate(target, deal, dealParties(deal, (data ?? []) as WwftRecord[]));
    if (!gate.blocked) return true;
    return new Promise<boolean>((resolve) => {
      const p = { deal, target, gate, resolve };
      resolver.current = p;
      setPending(p);
    });
  }, []);

  const close = (ok: boolean) => { resolver.current?.resolve(ok); resolver.current = null; setPending(null); };
  const dialog = pending ? <GateDialog pending={pending} onClose={close} /> : null;
  return { guard, dialog };
}

function GateDialog({ pending, onClose }: { pending: Pending; onClose: (ok: boolean) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = overrideReasonValid(reason);

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-[rgba(0,0,0,0.4)] p-4" role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="wwft-gate-title" className="flex max-h-[90dvh] w-full max-w-[460px] flex-col gap-3 overflow-y-auto rounded-lg border border-line bg-surface p-5">
        <h2 id="wwft-gate-title" className="m-0 text-[16px] font-semibold text-ink">Wwft is nog niet compleet</h2>
        <p className="m-0 text-[13px] text-ink">
          Deze deal kan niet naar <strong className="font-semibold">{STAGE_LABEL[pending.target]}</strong> zolang het cliëntenonderzoek open staat.
        </p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {pending.gate.missing.map((m) => (
            <li key={m.party} className="rounded-md border border-line px-3 py-2 text-[13px]">
              <div className="font-semibold text-ink">{PARTY_LABEL[m.party]} <span className="font-normal text-ink-muted">· {ROLE_LABEL[m.role].toLowerCase()}</span></div>
              <div className="text-[12px] text-ink-muted">Ontbreekt: {m.items.join(", ")}</div>
            </li>
          ))}
        </ul>
        <Link href={`/dashboard/${pending.deal.id}?section=wwft`} onClick={() => onClose(false)} className="self-start text-[13px] font-semibold text-petrol hover:underline">Wwft-dossier afronden</Link>

        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <label htmlFor="wwft-gate-reason" className="text-[12px] text-ink-muted">Toch doorzetten? Geef de reden. Die wordt met je naam en het tijdstip in het logboek vastgelegd.</label>
          <textarea id="wwft-gate-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Bijvoorbeeld: koper legitimeert zich bij de notaris, verificatie volgt voor het passeren"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-[13px] text-ink placeholder:italic placeholder:text-ink-muted" />
          {!valid && reason.length > 0 && <span className="text-[12px] text-ink-muted">Minimaal {OVERRIDE_MIN_REASON} tekens.</span>}
          {error && <span role="alert" className="text-[12px] text-risk">{error}</span>}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => onClose(false)} className="rounded-md border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink hover:border-line-strong">Annuleren</button>
          <button disabled={!valid || busy}
            onClick={async () => {
              setBusy(true);
              const err = await logOverride(createClient(), pending.deal.id, reason, pending.gate.missing);
              setBusy(false);
              if (err) { setError(err); return; } // no log, no override
              onClose(true);
            }}
            className="rounded-md border-0 bg-risk px-3 py-2 text-[13px] font-semibold text-on-petrol disabled:cursor-default disabled:opacity-50">
            {busy ? "Vastleggen…" : "Toch doorzetten en vastleggen"}
          </button>
        </div>
      </div>
    </div>
  );
}
