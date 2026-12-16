"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Chip, Button } from "@/components/ui";
import type { ChipKind } from "@/components/ui";
import { useIsDemo } from "@/components/DemoProvider";
import { localParts } from "@/lib/agenda";
import { messageDay } from "@/lib/bedenktijd";
import { addDays, todayISO } from "@/lib/dates";
import { dayDate } from "@/lib/format";
import {
  COURTAGE_LABEL, COURTAGE_STAGES, DEFAULT_TEMPLATES, bedenktijdAction, bedenktijdMessages, bedenktijdState, buildTimeline, inspectionMissing, aftercareMissing,
  rescheduleForTransfer, reminderDates, sameHomeAgain, templateProblems,
  type AftercareChecklist, type InspectionChecklist, type TimelineMilestone, type TimelineStep, type Templates,
} from "@/lib/afwikkeling";
import {
  addEvent, changeMilestone, dissolveDeal, ensureAfwikkelingMilestones, loadAfwikkeling, loadDissolvedHistory, loadOffice, moveTransferDate, saveOffice,
  type AfwikkelingData, type OfficeSettings,
} from "@/lib/afwikkeling-store";
import { ensureDefaultConditions } from "@/lib/deal-actions";
import type { BidLite } from "@/lib/afwikkeling";
import type { DealWithContacts, EvidenceKind, Milestone } from "@/types/database";

const STATE_CHIP: Record<TimelineStep["state"], { kind: ChipKind; label: string }> = {
  klaar: { kind: "done", label: "Klaar" }, open: { kind: "info", label: "Open" }, te_laat: { kind: "risk", label: "Te laat" }, ontbonden: { kind: "risk", label: "Ontbonden" },
};
const URGENCY_CHIP: Record<string, ChipKind> = { red: "risk", te_laat: "risk", amber: "deadline", green: "neutral" };
const field = "h-9 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink";

/** Afwikkeling (A1-A4): the road from deed to aftercare as one timeline, with evidence and one action per step. */
export default function AfwikkelingSection({ deal, reloadDeal }: { deal: DealWithContacts; reloadDeal?: () => void }) {
  const isDemo = useIsDemo();
  const today = todayISO();
  const [data, setData] = useState<AfwikkelingData | null>(null);
  const [office, setOffice] = useState<OfficeSettings | null>(null);
  const [bids, setBids] = useState<BidLite[]>([]);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof loadDissolvedHistory>>>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<{ contactId: string; amount: number }[]>([]);

  const reload = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUserId(user.id);
    const [d, o, b, h] = await Promise.all([
      loadAfwikkeling(supabase, deal.id), loadOffice(supabase, user.id),
      supabase.from("bids").select("id, bidder_contact_id, amount, status, created_at").eq("deal_id", deal.id),
      loadDissolvedHistory(supabase),
    ]);
    setData(d); setOffice(o); setHistory(h);
    setBids(((b.data ?? []) as { id: string; bidder_contact_id: string | null; amount: number; status: string; created_at: string }[]).map((x) => ({ id: x.id, contact_id: x.bidder_contact_id, amount: x.amount, status: x.status, created_at: x.created_at })));
  }, [deal.id]);
  useEffect(() => { void reload(); }, [reload]);

  const timelineDeal = useMemo(() => ({ id: deal.id, address: deal.address ?? deal.title ?? null, stage: deal.stage, koopakte_date: deal.koopakte_date ?? null, transfer_date: deal.transfer_date ?? null, notary_name: deal.notary_name ?? null, buyer_is_consumer: deal.buyer_is_consumer }), [deal]);
  const steps = useMemo(() => (data ? buildTimeline(timelineDeal, data.milestones as TimelineMilestone[], today) : []), [data, timelineDeal, today]);

  if (!data || !office) return <div className="p-6 text-[13px] text-ink-muted">Laden...</div>;
  const supabase = createClient();
  const actor = office.agentName;
  const run = async (fn: () => Promise<string | null | void>, ok?: string, dealChanged = false) => {
    setError(null); setNotice(null);
    const err = await fn();
    if (err) { setError(err); return; }
    if (ok) setNotice(ok);
    await reload();
    if (dealChanged) reloadDeal?.();
  };
  const address = deal.address ?? deal.title ?? "de woning";

  // ---- Not started ----
  if (data.milestones.length === 0) {
    return (
      <div className="flex max-w-[760px] flex-col gap-3 p-4 md:p-6">
        <h2 className="m-0 text-[16px] font-semibold text-ink">Afwikkeling</h2>
        <p className="m-0 text-[13px] text-ink-muted">
          {deal.koopakte_date ? "De afwikkeling is nog niet aangemaakt voor deze deal." : "De afwikkeling begint bij de koopakte. Zet de deal op Koopakte, dan worden de stappen met de data uit de akte aangemaakt."}
        </p>
        {deal.koopakte_date && userId && <div><Button variant="primary" onClick={() => run(async () => { await ensureDefaultConditions(supabase, deal.id, userId); await ensureAfwikkelingMilestones(supabase, deal.id, userId); }, "Afwikkeling aangemaakt.")}>Afwikkeling aanmaken</Button></div>}
        {error && <p role="alert" className="m-0 text-[13px] text-risk">{error}</p>}
      </div>
    );
  }

  // ---- A4: bedenktijd verstreken ----
  const btMilestone = data.milestones.find((m) => m.type === "bedenktijd");
  const consumer = deal.buyer_is_consumer !== false;
  const events = data.events.map((e) => ({ kind: e.kind, at: e.created_at }));
  const bState = bedenktijdState(events);
  const now = localParts(new Date().toISOString());
  const btEnd = btMilestone?.due_date ?? null;
  const btAction = btEnd && consumer ? bedenktijdAction({ end: btEnd, localDate: now.date, localTime: now.time, state: bState, autoSend: office.autoSend }) : "niets";
  const openForMessage = data.milestones.filter((m) => (m.type.startsWith("voorwaarde_") || m.type === "waarborgsom" || m.type === "bankgarantie") && (m.status === "open" || m.status === "verlengd") && (m.extended_until ?? m.due_date))
    .map((m) => ({
      type: m.type, date: (m.extended_until ?? m.due_date)!,
      label: m.type === "voorwaarde_financiering" ? "Financieringsvoorbehoud" : m.type === "voorwaarde_bouwkundige_keuring" ? "Bouwkundige keuring" : m.type === "voorwaarde_nhg" ? "NHG-voorbehoud"
        : m.type === "voorwaarde_overig" ? (m.label ?? "Overige voorwaarde") : `Waarborgsom of bankgarantie${deal.notary_name ? ` bij ${deal.notary_name}` : ""}`,
    }));
  const drafts = btEnd ? bedenktijdMessages({
    buyerName: deal.buyer?.name ?? "", sellerName: deal.seller?.name ?? "", address, agentName: office.agentName, notary: deal.notary_name ?? null,
    transferDate: deal.transfer_date ?? null, end: btEnd, sendDate: messageDay(btEnd), open: openForMessage,
  }, office.templates ?? {}) : null;
  const showBedenktijd = consumer && !!btEnd && btMilestone?.status === "open" && deal.stage !== "gesloten" && bState !== "ontbonden" && (btAction !== "wacht" || bState !== "geen" || btEnd <= today) && bState !== "verzonden";

  const decide = (answer: "ja" | "nee") => run(async () => {
    if (!userId) return "Niet ingelogd.";
    if (answer === "nee") return addEvent(supabase, deal.id, userId, "bedenktijd_geen_ontbinding", {}, actor);
    const res = await dissolveDeal(supabase, { id: deal.id, buyer_id: deal.buyer_id ?? null, agreed_price: deal.agreed_price ?? null, koopakte_date: deal.koopakte_date ?? null, transfer_date: deal.transfer_date ?? null, seller_id: deal.seller_id ?? null, address: deal.address ?? null }, userId, "bedenktijd", data.milestones, bids, actor);
    setSuggestions(res.suggestions);
    return res.error;
  }, answer === "ja" ? "Ontbinding vastgelegd. De deal staat weer te koop; er is niets verstuurd." : "Genoteerd: geen ontbinding. De berichten gaan om 09:00 de deur uit.", answer === "ja");

  const warn = sameHomeAgain({ address: deal.address ?? null, sellerId: deal.seller_id ?? null, buyerId: deal.buyer_id ?? null }, history);
  const transferShift = (to: string) => rescheduleForTransfer(data.milestones, to);

  return (
    <div className="flex max-w-[820px] flex-col gap-4 p-4 md:p-6">
      <div>
        <h2 className="m-0 text-[16px] font-semibold text-ink">Afwikkeling</h2>
        <p className="m-0 mt-1 text-[12px] text-ink-muted">Van koopakte tot nazorg. Afvinken kan alleen met bewijs: een document, een mail of een datum.</p>
      </div>

      {warn && <p role="alert" className="m-0 rounded-md bg-risk-tint px-3 py-2 text-[13px] text-risk">{warn}</p>}
      {error && <p role="alert" className="m-0 rounded-md bg-risk-tint px-3 py-2 text-[13px] text-risk">{error}</p>}
      {notice && <p role="status" className="m-0 rounded-md bg-done-tint px-3 py-2 text-[13px] text-done">{notice}</p>}

      {showBedenktijd && drafts && (
        <section aria-labelledby="bt-titel" className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5" data-testid="bedenktijd-panel">
          <h3 id="bt-titel" className="m-0 text-[14px] font-semibold text-ink">Bedenktijd verstreken?</h3>
          {bState === "geen" && btAction === "wacht"
            ? <p className="m-0 mt-1 text-[13px] text-ink-muted">De bedenktijd loopt tot en met {dayDate(btEnd)}. Op {dayDate(messageDay(btEnd!))} om 08:30 vraag ik of er een ontbinding is binnengekomen.</p>
            : bState === "nee"
              ? <p className="m-0 mt-1 text-[13px] text-ink">Geen ontbinding gemeld. {isDemo ? "In de demo wordt niets verstuurd; de concepten staan hieronder." : "Beide berichten gaan om 09:00 de deur uit."}</p>
              : <>
                <p className="m-0 mt-1 text-[13px] text-ink">Is er een ontbinding binnengekomen voor {address}?</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => decide("nee")}>Nee, geen ontbinding</Button>
                  <Button size="sm" variant="danger" onClick={() => decide("ja")}>Ja, ontbinding registreren</Button>
                </div>
                <p className="m-0 mt-2 text-[12px] text-ink-muted">
                  {office.autoSend ? "Zonder antwoord gaan de berichten om 09:00 automatisch uit (kantoorinstelling)." : "Zonder antwoord blijven de berichten concepten."}
                  {isDemo && " In de demo wordt nooit iets verstuurd."}
                </p>
              </>}
          <details className="mt-3">
            <summary className="cursor-pointer text-[13px] font-medium text-petrol">Concepten bekijken</summary>
            <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
              {(["buyer", "seller"] as const).map((k) => (
                <div key={k} className="rounded-md border border-line bg-surface-sunken p-3">
                  <div className="text-[12px] font-semibold text-ink-muted">{k === "buyer" ? `Aan koper: ${deal.buyer?.name ?? "niet gekoppeld"}` : `Aan verkoper: ${deal.seller?.name ?? "niet gekoppeld"}`}</div>
                  <div className="mt-1 text-[13px] font-medium text-ink">{drafts[k].subject}</div>
                  <pre className="m-0 mt-1 whitespace-pre-wrap font-sans text-[13px] text-ink">{drafts[k].body}</pre>
                </div>
              ))}
            </div>
          </details>
        </section>
      )}

      {suggestions.length > 0 && (
        <section className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
          <h3 className="m-0 text-[14px] font-semibold text-ink">Eerdere bieders bellen</h3>
          <ul className="m-0 mt-1 list-none p-0">
            {suggestions.map((s) => (
              <li key={s.contactId}><Link className="block py-1.5 text-[13px] text-petrol hover:underline" href={`/dashboard/${deal.id}?section=biedingen`}>Bod van € {s.amount.toLocaleString("nl-NL")}, bekijk in Biedingen</Link></li>
            ))}
          </ul>
        </section>
      )}

      <ol className="m-0 list-none p-0" aria-label="Tijdlijn afwikkeling">
        {steps.map((s, i) => {
          const m = data.milestones.find((x) => x.id === s.milestoneId) ?? null;
          const chip = STATE_CHIP[s.state];
          const expanded = openKey === s.key;
          return (
            <li key={s.key} data-testid="timeline-step" data-state={s.state} className="relative flex gap-3 pb-4 last:pb-0">
              <div className="flex w-5 shrink-0 flex-col items-center" aria-hidden>
                <span className={`mt-1 h-3 w-3 rounded-full border-2 ${s.state === "klaar" ? "border-done bg-done" : s.state === "te_laat" || s.state === "ontbonden" ? "border-risk bg-risk" : "border-line-strong bg-surface"}`} />
                {i < steps.length - 1 && <span className="mt-1 w-px flex-1 bg-line" />}
              </div>
              <div className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2.5 md:px-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[14px] font-medium text-ink">{s.title}</span>
                  <Chip kind={chip.kind}>{chip.label}</Chip>
                  {s.urgency && s.urgency !== "green" && s.state !== "te_laat" && <Chip kind={URGENCY_CHIP[s.urgency]!}>{s.urgency === "red" ? "Binnen 1 werkdag" : "Binnen 5 werkdagen"}</Chip>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-ink-muted">
                  <span className="num">{s.date ? dayDate(s.date) : "Datum nog niet bekend"}</span>
                  <span>{s.who}</span>
                  {m?.extended_until && m.due_date && <span>Verlengd, was {dayDate(m.due_date)}</span>}
                </div>
                {s.evidence && <div className="mt-1 text-[12px] text-ink">Bewijs: {s.evidence}</div>}
                {s.type === "na_transport" && deal.transfer_date && <div className="mt-1 text-[12px] text-ink-muted">Nazorgcontact over 1 jaar: {dayDate(addDays(deal.transfer_date, 365))}</div>}
                {s.action && m && s.state !== "klaar" && (
                  <div className="mt-2">
                    <Button size="sm" variant={expanded ? "ghost" : "secondary"} aria-expanded={expanded} onClick={() => setOpenKey(expanded ? null : s.key)}>{s.action.label}</Button>
                    {s.date && s.state === "open" && <span className="ml-2 text-[11px] text-ink-muted">Herinneringen: {reminderDates(s.date).map(dayDate).join(", ")}</span>}
                  </div>
                )}
                {expanded && m && s.action && (
                  <StepForm step={s} milestone={m} data={data} isDemo={isDemo}
                    onChange={(change, ok) => run(async () => { const e = await changeMilestone(supabase, m, change); if (!e) setOpenKey(null); return e; }, ok)}
                    onInvoke={(ok) => run(async () => {
                      if (!userId) return "Niet ingelogd.";
                      const res = await dissolveDeal(supabase, { id: deal.id, buyer_id: deal.buyer_id ?? null, agreed_price: deal.agreed_price ?? null, koopakte_date: deal.koopakte_date ?? null, transfer_date: deal.transfer_date ?? null, seller_id: deal.seller_id ?? null, address: deal.address ?? null }, userId, m.type === "bedenktijd" ? "bedenktijd" : "voorwaarde", data.milestones, bids, actor, m.id);
                      setSuggestions(res.suggestions); setOpenKey(null);
                      return res.error;
                    }, ok, m.type === "bedenktijd" || m.type.startsWith("voorwaarde_"))} />
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <TransferMover current={deal.transfer_date ?? null} preview={transferShift}
        onMove={(to) => run(async () => { if (!userId) return "Niet ingelogd."; const r = await moveTransferDate(supabase, deal.id, userId, to, data.milestones, actor); return r.error; }, "Overdracht verplaatst; inspectie, courtagefactuur en herinneringen schuiven mee.", true)} />

      <OfficeSettingsPanel office={office} onSave={(p) => run(async () => (userId ? saveOffice(supabase, userId, p) : "Niet ingelogd."), "Instelling opgeslagen.")} />

      {data.events.length > 0 && (
        <section aria-labelledby="log-titel" className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
          <h3 id="log-titel" className="m-0 mb-1 text-[14px] font-semibold text-ink">Verloop van deze deal</h3>
          <ol className="m-0 list-none p-0">
            {[...data.events].reverse().map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3 border-b border-line py-1.5 text-[13px] last:border-b-0">
                <span className="num w-[120px] shrink-0 text-ink-muted">{dayDate(e.created_at)}, {localParts(e.created_at).time}</span>
                <span className="min-w-0 flex-1 text-ink">{EVENT_LABEL[e.kind] ?? e.kind}</span>
                <span className="text-[12px] text-ink-muted">{e.actor_name}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = {
  bedenktijd_gevraagd: "Vraag gesteld: is er een ontbinding binnengekomen?",
  bedenktijd_geen_ontbinding: "Geen ontbinding gemeld",
  ontbonden_bedenktijd: "Ontbonden binnen de bedenktijd; deal weer te koop",
  ontbonden_voorwaarde: "Ontbindende voorwaarde ingeroepen; deal weer te koop",
  bedenktijd_concept: "Berichten bedenktijd klaargezet als concept",
  bedenktijd_verzonden: "Berichten bedenktijd verstuurd",
  overdracht_verplaatst: "Overdrachtsdatum verplaatst",
  weer_te_koop: "Weer te koop gezet",
};

function StepForm({ step, milestone, data, isDemo, onChange, onInvoke }: {
  step: TimelineStep; milestone: Milestone; data: AfwikkelingData; isDemo: boolean;
  onChange: (c: Parameters<typeof changeMilestone>[2], ok?: string) => void; onInvoke: (ok?: string) => void;
}) {
  const kind = step.action!.kind;
  const [ek, setEk] = useState<EvidenceKind>("mail");
  const [ref, setRef] = useState("");
  const [date, setDate] = useState(todayISO());
  const [docId, setDocId] = useState("");
  const [until, setUntil] = useState(milestone.extended_until ?? "");
  const [confirm, setConfirm] = useState(false);
  const [insp, setInsp] = useState<InspectionChecklist>(milestone.detail?.inspectie ?? {});
  const [after, setAfter] = useState<AftercareChecklist>(milestone.detail?.nazorg ?? {});
  const evidence = { kind: ek, documentId: docId || null, ref: ref || null, date: ek === "datum" ? date : null };
  const box = "mt-3 flex flex-col gap-3 rounded-md border border-line bg-surface-sunken p-3";

  if (kind === "courtage") {
    const cur = milestone.detail?.courtage ?? "concept";
    const next = COURTAGE_STAGES[COURTAGE_STAGES.indexOf(cur) + 1];
    return (
      <div className={box}>
        <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
          {COURTAGE_STAGES.map((st) => <li key={st}><Chip kind={st === cur ? "info" : COURTAGE_STAGES.indexOf(st) < COURTAGE_STAGES.indexOf(cur) ? "done" : "neutral"}>{COURTAGE_LABEL[st]}</Chip></li>)}
        </ol>
        {next && <div><Button size="sm" variant="primary" onClick={() => next === "betaald"
          ? onChange({ detail: { courtage: next }, status: "vervuld", evidence: { kind: "datum", date: todayISO(), ref: "Courtage betaald" } }, "Courtage betaald.")
          : onChange({ detail: { courtage: next } })}>Zet op: {COURTAGE_LABEL[next].toLowerCase()}</Button></div>}
      </div>
    );
  }

  if (kind === "inspectie") {
    const missing = inspectionMissing(insp);
    const set = (p: Partial<InspectionChecklist>) => setInsp((c) => ({ ...c, ...p }));
    const meter = (k: "gas" | "stroom" | "water", label: string) => (
      <label className="flex flex-col gap-1 text-[12px] text-ink-muted">{label}
        <input className={field} inputMode="decimal" value={insp.meters?.[k] ?? ""} onChange={(e) => set({ meters: { ...insp.meters, [k]: e.target.value } })} />
      </label>
    );
    return (
      <div className={box} data-testid="inspectie-form">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{meter("gas", "Meterstand gas (m3)")}{meter("stroom", "Meterstand stroom (kWh)")}{meter("water", "Meterstand water (m3)")}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Aantal sleutels
            <input type="number" min={0} className={field} value={insp.keys ?? ""} onChange={(e) => set({ keys: e.target.value ? Number(e.target.value) : null })} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Aantal foto&apos;s
            <input type="number" min={0} className={field} value={insp.photos ?? ""} onChange={(e) => set({ photos: e.target.value ? Number(e.target.value) : 0 })} /></label>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-ink"><input type="checkbox" className="h-4 w-4" checked={!!insp.lijst_van_zaken} onChange={(e) => set({ lijst_van_zaken: e.target.checked })} />Lijst van zaken doorgelopen</label>
        <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Handtekening (naam koper)
          <input className={field} value={insp.signed_by ?? ""} onChange={(e) => set({ signed_by: e.target.value, signed_at: e.target.value ? new Date().toISOString() : null })} /></label>
        {missing.length > 0 && <p className="m-0 text-[12px] text-ink-muted">Nog nodig: {missing.join(", ")}.</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onChange({ detail: { inspectie: insp } }, "Checklist opgeslagen.")}>Checklist opslaan</Button>
          <Button size="sm" variant="primary" disabled={missing.length > 0}
            onClick={() => onChange({ detail: { inspectie: insp }, status: "vervuld", evidence: { kind: "datum", date: todayISO(), ref: `Inspectie afgerond, getekend door ${insp.signed_by}` } }, "Inspectie afgerond.")}>Inspectie afronden</Button>
        </div>
      </div>
    );
  }

  if (kind === "nazorg") {
    const missing = aftercareMissing(after);
    const box2 = (k: keyof AftercareChecklist, label: string) => (
      <label key={k} className="flex items-center gap-2 text-[13px] text-ink"><input type="checkbox" className="h-4 w-4" checked={!!after[k]} onChange={(e) => setAfter((c) => ({ ...c, [k]: e.target.checked }))} />{label}</label>
    );
    return (
      <div className={box}>
        {box2("courtage_betaald", "Courtage betaald")}{box2("bord_opgehaald", "Bord opgehaald")}{box2("review_gevraagd", "Reviewverzoek verstuurd")}
        {isDemo && <p className="m-0 text-[12px] text-ink-muted">In de demo wordt het reviewverzoek niet echt verstuurd.</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onChange({ detail: { nazorg: after } }, "Opgeslagen.")}>Opslaan</Button>
          <Button size="sm" variant="primary" disabled={missing.length > 0} onClick={() => onChange({ detail: { nazorg: after }, status: "vervuld", evidence: { kind: "datum", date: todayISO(), ref: "Nazorg na transport afgerond" } }, "Nazorg afgerond.")}>Afronden</Button>
        </div>
        {missing.length > 0 && <p className="m-0 text-[12px] text-ink-muted">Nog nodig: {missing.join(", ")}.</p>}
      </div>
    );
  }

  // Evidence form: conditions can be fulfilled, extended with written proof, or invoked.
  const isCondition = step.isCondition;
  const isBedenktijd = step.type === "bedenktijd";
  return (
    <div className={box} data-testid="bewijs-form">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Soort bewijs
          <select className={field} value={ek} onChange={(e) => setEk(e.target.value as EvidenceKind)}>
            <option value="mail">Mail</option><option value="document">Document</option><option value="datum">Datum</option>
          </select></label>
        {ek === "document" ? (
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Document
            <select className={field} value={docId} onChange={(e) => setDocId(e.target.value)}>
              <option value="">Kies een document</option>{data.documents.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select></label>
        ) : ek === "datum" ? (
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Datum
            <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        ) : (
          <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Onderwerp of datum van de mail
            <input className={field} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Bijv. Mail notaris 14 dec" /></label>
        )}
      </div>
      {ek === "datum" && <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Toelichting (optioneel)<input className={field} value={ref} onChange={(e) => setRef(e.target.value)} /></label>}
      {isCondition && (
        <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Nieuwe datum (alleen bij verlengen, met mail of document)
          <input type="date" className={field} value={until} onChange={(e) => setUntil(e.target.value)} /></label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => onChange({ status: "vervuld", evidence }, "Afgevinkt.")}>{isBedenktijd ? "Verstreken" : "Vervuld"}</Button>
        {isCondition && <Button size="sm" onClick={() => onChange({ status: "verlengd", evidence, extendedUntil: until || null }, "Verlengd.")}>Verlengd</Button>}
        {(isCondition || isBedenktijd) && (confirm
          ? <Button size="sm" variant="danger" onClick={() => onInvoke("Ontbinding vastgelegd. De deal staat weer te koop.")}>Zeker? Zet deal weer te koop</Button>
          : <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>{isBedenktijd ? "Ontbonden" : "Ingeroepen"}</Button>)}
      </div>
    </div>
  );
}

function TransferMover({ current, preview, onMove }: { current: string | null; preview: (to: string) => ReturnType<typeof rescheduleForTransfer>; onMove: (to: string) => void }) {
  const [to, setTo] = useState("");
  const shift = to && to !== current ? preview(to) : [];
  const NAME: Record<string, string> = { inspectie: "Inspectie", courtage_factuur: "Courtagefactuur", transport: "Transport", na_transport: "Nazorg" };
  return (
    <section aria-labelledby="mv-titel" className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
      <h3 id="mv-titel" className="m-0 text-[14px] font-semibold text-ink">Overdracht verplaatsen</h3>
      <p className="m-0 mt-1 text-[12px] text-ink-muted">{current ? `Nu gepland op ${dayDate(current)}.` : "Nog geen overdrachtsdatum."} Inspectie (1 werkdag ervoor) en courtagefactuur (7 dagen ervoor) schuiven mee.</p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Nieuwe datum<input type="date" className={`${field} w-auto`} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Button size="sm" disabled={!to || to === current} onClick={() => { onMove(to); setTo(""); }}>Verplaats</Button>
      </div>
      {shift.length > 0 && <ul className="m-0 mt-2 list-none p-0 text-[12px] text-ink-muted">{shift.map((p) => <li key={p.id}>{NAME[p.type] ?? p.type}: {p.from ? dayDate(p.from) : "geen datum"} wordt {dayDate(p.to)}</li>)}</ul>}
    </section>
  );
}

function OfficeSettingsPanel({ office, onSave }: { office: OfficeSettings; onSave: (p: { autoSend?: boolean; templates?: Partial<Templates> | null }) => void }) {
  const [buyer, setBuyer] = useState(office.templates?.buyer ?? DEFAULT_TEMPLATES.buyer);
  const [seller, setSeller] = useState(office.templates?.seller ?? DEFAULT_TEMPLATES.seller);
  const problems = [...templateProblems(buyer), ...templateProblems(seller)];
  const custom = buyer !== DEFAULT_TEMPLATES.buyer || seller !== DEFAULT_TEMPLATES.seller;
  return (
    <details className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
      <summary className="cursor-pointer text-[14px] font-semibold text-ink">Instellingen bedenktijdbericht (kantoor)</summary>
      <label className="mt-3 flex items-start gap-2 text-[13px] text-ink">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={office.autoSend} onChange={(e) => onSave({ autoSend: e.target.checked })} />
        <span>Altijd automatisch versturen om 09:00, tenzij ik een ontbinding registreer</span>
      </label>
      {(["buyer", "seller"] as const).map((k) => (
        <label key={k} className="mt-3 flex flex-col gap-1 text-[12px] text-ink-muted">{k === "buyer" ? "Tekst aan koper" : "Tekst aan verkoper"}
          <textarea className="min-h-[160px] w-full rounded-md border border-line bg-surface p-2.5 font-sans text-[13px] text-ink" value={k === "buyer" ? buyer : seller} onChange={(e) => (k === "buyer" ? setBuyer : setSeller)(e.target.value)} />
        </label>
      ))}
      <p className="m-0 mt-1 text-[12px] text-ink-muted">Plaatshouders: {"{naam} {adres} {gisteren} {stappen} {laatste_voorwaarde} {overdracht} {notaris} {makelaar}"}. Tekst tussen {"{#voorwaarden}...{/voorwaarden}"} verdwijnt als er geen open voorwaarden zijn.</p>
      {problems.length > 0 && <p role="alert" className="m-0 mt-1 text-[12px] text-risk">{problems.join(". ")}.</p>}
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="primary" disabled={problems.length > 0} onClick={() => onSave({ templates: custom ? { buyer, seller } : null })}>Teksten opslaan</Button>
        <Button size="sm" variant="ghost" onClick={() => { setBuyer(DEFAULT_TEMPLATES.buyer); setSeller(DEFAULT_TEMPLATES.seller); }}>Standaardtekst herstellen</Button>
      </div>
    </details>
  );
}
