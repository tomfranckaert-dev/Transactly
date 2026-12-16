"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui";
import { useIsDemo } from "@/components/DemoProvider";

const toHex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, "0")).join("");

/** B7: creates a private link for Outlook or Google Agenda. The token is shown once; only its hash is stored. */
export default function IcalLink() {
  const isDemo = useIsDemo();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const hash = toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    const { error: e } = await supabase.from("agents").update({ ical_token_hash: hash }).eq("id", user.id);
    if (e) { setError(`Link maken mislukt: ${e.message}`); return; }
    setUrl(`${window.location.origin}/api/agenda.ics?token=${token}`);
  };
  if (isDemo) return <p className="m-0 text-[12px] text-ink-muted">De agenda-link is niet beschikbaar in de demo.</p>;
  return (
    <details className="text-[12px] text-ink-muted">
      <summary className="cursor-pointer font-medium text-petrol">Agenda in Outlook of Google Agenda</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p className="m-0">Een persoonlijke link waarmee je datums kunt volgen in je eigen agenda (alleen lezen). Je ziet het soort afspraak, het adres van de woning en de tijd; geen namen of telefoonnummers. Een nieuwe link maakt de oude ongeldig.</p>
        {url ? (
          <>
            <input readOnly value={url} aria-label="Agenda-link" className="h-9 w-full rounded-md border border-line bg-surface px-2.5 text-[12px] text-ink" onFocus={(e) => e.currentTarget.select()} />
            <p className="m-0">Kopieer de link nu: hij wordt niet opnieuw getoond.</p>
          </>
        ) : <div><Button size="sm" onClick={create}>Link maken</Button></div>}
        {error && <p role="alert" className="m-0 text-risk">{error}</p>}
      </div>
    </details>
  );
}
