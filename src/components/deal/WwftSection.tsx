"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Chip } from "@/components/ui";
import { useIsDemo } from "@/components/DemoProvider";
import { actorName, loadWwft, saveParty, type AuditEntry } from "@/lib/wwft-store";
import {
  AUDIT_LABEL, FIU_LABEL, PARTY_LABEL, RISK_LABEL, ROLE_LABEL, STEP_CHIP, STEP_LABEL, WWFT_STEPS,
  dealParties, fundingText, isRisk, relationshipEnd, retentionEnd, riskAssessed, riskPatch,
  type FiuDecision, type Party, type PartyStatus, type RiskForm, type WwftRecord,
} from "@/lib/wwft";
import { localParts } from "@/lib/agenda";
import { todayISO } from "@/lib/dates";
import { dayDate } from "@/lib/format";
import type { DealStage } from "@/types/database";

export interface WwftDealProps {
  id: string;
  stage: DealStage;
  transfer_date: string | null;
  transaction_type?: string | null;
  seller_id: string | null;
  buyer_id: string | null;
  seller?: { name: string | null } | null;
  buyer?: { name: string | null } | null;
}

const stamp = (iso: string | null | undefined) => {
  if (!iso) return null;
  const p = localParts(iso);
  return `${dayDate(p.date)}, ${p.time}`;
};

/** Wwft file of one deal (W1-W7). Every status comes from src/lib/wwft.ts, the same as the Wwft list. */
export default function WwftSection({ deal }: { deal: WwftDealProps }) {
  const isDemo = useIsDemo();
  const [records, setRecords] = useState<WwftRecord[] | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [active, setActive] = useState<Party>("verkoper");

  const reload = useCallback(async () => {
    const { records, audit } = await loadWwft(createClient(), deal.id);
    setRecords(records);
    setAudit(audit);
  }, [deal.id]);
  useEffect(() => { void reload(); }, [reload]);

  const parties = useMemo(() => dealParties(deal, records ?? []), [deal, records]);
  if (!records) return <div className="p-6 text-[13px] text-ink-muted">Laden…</div>;

  const today = todayISO();
  const end = relationshipEnd(deal, today);
  const retention = retentionEnd(end);
  const current = parties.find((p) => p.party === active)!;
  const name = (p: Party) => (p === "verkoper" ? deal.seller?.name : deal.buyer?.name) ?? null;

  return (
    <div className="flex max-w-[760px] flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-ink">Wwft-dossier</h2>
          <p className="m-0 mt-1 text-[12px] text-ink-muted">Cliëntenonderzoek voor opdrachtgever en wederpartij.</p>
        </div>
        <Link href={`/dashboard/${deal.id}/wwft-export`} className="rounded-md border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:border-line-strong">Exporteren als PDF</Link>
      </div>

      <div role="tablist" aria-label="Partijen" className="grid grid-cols-2 gap-2">
        {parties.map((p) => (
          <button key={p.party} role="tab" aria-selected={active === p.party} onClick={() => setActive(p.party)}
            className={`flex flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left ${active === p.party ? "border-petrol bg-petrol-tint" : "border-line bg-surface hover:border-line-strong"}`}>
            <span className="text-[13px] font-semibold text-ink">{PARTY_LABEL[p.party]} <span className="font-normal text-ink-muted">· {ROLE_LABEL[p.role].toLowerCase()}</span></span>
            <span className="truncate text-[12px] text-ink-muted">{name(p.party) ?? "Nog niet gekoppeld"}</span>
            <Chip kind={STEP_CHIP[p.step]}>{STEP_LABEL[p.step]}</Chip>
          </button>
        ))}
      </div>

      <PartyFile key={current.party} deal={deal} status={current} contactName={name(current.party)} isDemo={isDemo} onSaved={reload} />

      <section className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
        <h3 className="m-0 mb-1 text-[14px] font-semibold text-ink">Bewaartermijn</h3>
        <p className="m-0 text-[13px] text-ink">
          {retention
            ? <>Bewaren tot en met <strong className="font-semibold">{dayDate(retention)}</strong> (5 jaar na einde relatie op {dayDate(end!)}).</>
            : <>Loopt nog. Bewaren tot 5 jaar na het einde van de relatie (de overdracht{deal.transfer_date ? `, gepland op ${dayDate(deal.transfer_date)}` : ""}).</>}
        </p>
      </section>

      <section className="rounded-lg border border-line bg-surface px-4 py-3 md:px-5">
        <h3 className="m-0 mb-2 text-[14px] font-semibold text-ink">Logboek</h3>
        <p className="m-0 mb-2 text-[12px] text-ink-muted">Alleen toevoegen: regels kunnen niet worden gewijzigd of verwijderd.</p>
        {audit.length === 0 ? <p className="m-0 text-[13px] text-ink-muted">Nog geen handelingen vastgelegd.</p> : (
          <ol className="m-0 list-none p-0">
            {audit.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3 gap-y-0.5 border-b border-line py-2 text-[13px] last:border-b-0">
                <span className="num w-[132px] shrink-0 text-ink-muted">{stamp(a.created_at)}</span>
                <span className="min-w-0 flex-1 text-ink">
                  {AUDIT_LABEL[a.action] ?? a.action}
                  {typeof a.detail?.partij === "string" && <span className="text-ink-muted"> · {PARTY_LABEL[a.detail.partij as Party] ?? a.detail.partij}</span>}
                  {typeof a.detail?.reden === "string" && <span className="block text-[12px] text-ink-muted">Reden: {a.detail.reden}</span>}
                  {isRisk(a.detail?.risico) && <span className="block text-[12px] text-ink-muted">Risico {RISK_LABEL[a.detail.risico].toLowerCase()}, {a.detail.fiu ? FIU_LABEL[a.detail.fiu as FiuDecision].toLowerCase() : "geen FIU-besluit"}</span>}
                </span>
                <span className="text-[12px] text-ink-muted">{a.actor_name}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function PartyFile({ deal, status, contactName, isDemo, onSaved }: { deal: WwftDealProps; status: PartyStatus; contactName: string | null; isDemo: boolean; onSaved: () => Promise<void> }) {
  const r = status.record;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCompany, setIsCompany] = useState<boolean>(!!r?.is_company);
  const [ubo, setUbo] = useState(r?.ubo_names ?? "");
  const [checks, setChecks] = useState({ pep: r?.pep_check === true, eu: r?.sanctions_eu === true, nl: r?.sanctions_nl === true });
  const [funding, setFunding] = useState(fundingText(r?.funding_source));
  const [risk, setRisk] = useState<RiskForm>({ risk_score: "", fiu_decision: "" });
  const [reassess, setReassess] = useState(false);

  if (!status.contactId) {
    return <section className="rounded-lg border border-line bg-surface px-4 py-4 text-[13px] text-ink-muted md:px-5">Nog geen {status.party} gekoppeld aan deze deal. Koppel eerst de partij in het overzicht.</section>;
  }

  const save = async (key: string, patch: Partial<WwftRecord>, action: Parameters<typeof saveParty>[3]["action"], detail?: Record<string, unknown>) => {
    setBusy(key); setError(null);
    const err = await saveParty(createClient(), { deal_id: deal.id, contact_id: status.contactId!, party: status.party, role: status.role, existingId: r?.id }, patch, { action, detail });
    setBusy(null);
    if (err) setError(err); else await onSaved();
  };
  const now = () => new Date().toISOString();
  const idMethodLabel = isDemo ? "Demo-koppeling" : "ID-verificatie (handmatig)";
  const assessed = riskAssessed(r);

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
      <div className="flex flex-wrap items-center gap-2">
        {contactName
          ? <Link href={`/dashboard/relaties?q=${encodeURIComponent(contactName)}`} className="text-[15px] font-semibold text-petrol hover:underline">{contactName}</Link>
          : <span className="text-[15px] font-semibold text-ink">Onbekend</span>}
        <Chip kind="neutral">{ROLE_LABEL[status.role]}</Chip>
        <Chip kind={STEP_CHIP[status.step]}>{STEP_LABEL[status.step]}</Chip>
      </div>

      <ol aria-label="Voortgang" className="m-0 grid list-none grid-cols-5 gap-1 p-0">
        {WWFT_STEPS.map((s, i) => (
          <li key={s} className="flex flex-col gap-1">
            <span className={`h-[4px] rounded-sm ${i <= status.stepIndex && status.stepIndex > 0 ? "bg-petrol" : "bg-surface-sunken"}`} />
            <span className={`text-[11px] leading-tight ${i === status.stepIndex ? "font-semibold text-ink" : "text-ink-muted"}`}>{STEP_LABEL[s]}</span>
          </li>
        ))}
      </ol>

      {status.missing.length > 0 && (
        <p className="m-0 text-[12px] text-ink-muted">Nog open: {status.missing.join(", ")}.</p>
      )}
      {error && <p role="alert" className="m-0 rounded-md bg-risk-tint px-3 py-2 text-[12px] text-risk">{error}</p>}

      <Step title="1. Verzoek" done={!!(r?.request_sent_at || r?.id_verified_at || r?.verified_at)} when={stamp(r?.request_sent_at)}>
        {!r?.request_sent_at && <button className={btn} disabled={busy !== null} onClick={() => save("verzoek", { request_sent_at: now() }, "verzoek_verstuurd")}>Verzoek om ID-gegevens verstuurd</button>}
      </Step>

      <Step title={`2. ${idMethodLabel}`} done={!!(r?.id_verified_at || r?.verified_at)} when={stamp(r?.id_verified_at ?? r?.verified_at)}>
        <p className="m-0 text-[12px] text-ink-muted">Controleer een geldig paspoort, ID-kaart of rijbewijs in persoon of via een beveiligde kopie. Leg geen BSN vast.</p>
        <div className="flex flex-wrap gap-2">
          {!(r?.id_verified_at || r?.verified_at) && <button className={btn} disabled={busy !== null} onClick={() => save("id", { id_verified_at: now(), id_method: isDemo ? "demo" : "handmatig", request_sent_at: r?.request_sent_at ?? now() }, "id_geverifieerd", { methode: idMethodLabel })}>Identiteit geverifieerd</button>}
          {(r?.id_verified_at || r?.verified_at) && !r?.id_copy_recorded_at && <button className={btn} disabled={busy !== null} onClick={() => save("kopie", { id_copy_recorded_at: now() }, "id_kopie")}>ID-kopie vastgelegd</button>}
          {r?.id_copy_recorded_at && <span className="text-[12px] text-ink-muted">ID-kopie vastgelegd op {stamp(r.id_copy_recorded_at)}</span>}
        </div>
      </Step>

      <Step title="3. Rechtspersoon en UBO" done={!isCompany || !!r?.ubo_checked_at} when={stamp(r?.ubo_checked_at)}>
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={isCompany} onChange={(e) => setIsCompany(e.target.checked)} /> Deze partij is een rechtspersoon (bv, stichting, vof)
        </label>
        {isCompany && (
          <div className="flex flex-col gap-2">
            <label className="text-[12px] text-ink-muted" htmlFor={`ubo-${status.party}`}>Uiteindelijk belanghebbenden (naam en belang), uit het UBO-register</label>
            <textarea id={`ubo-${status.party}`} value={ubo} onChange={(e) => setUbo(e.target.value)} rows={2} placeholder="Bijvoorbeeld: naam (60%), naam (40%)" className={field} />
            <button className={btn} disabled={busy !== null || !ubo.trim()} onClick={() => save("ubo", { is_company: true, ubo_names: ubo.trim(), ubo_checked_at: now() }, "ubo", { ubo: ubo.trim() })}>UBO vastgesteld</button>
          </div>
        )}
        {!isCompany && r?.is_company && <button className={btn} disabled={busy !== null} onClick={() => save("ubo", { is_company: false, ubo_names: null, ubo_checked_at: null }, "ubo", { rechtspersoon: false })}>Opslaan: geen rechtspersoon</button>}
      </Step>

      <Step title="4. PEP- en sanctiecontrole" done={r?.pep_check === true && r?.sanctions_eu === true && r?.sanctions_nl === true}>
        <div className="flex flex-col gap-1.5 text-[13px] text-ink">
          <label className="flex items-center gap-2"><input type="checkbox" checked={checks.pep} onChange={(e) => setChecks({ ...checks, pep: e.target.checked })} /> PEP-controle uitgevoerd</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={checks.eu} onChange={(e) => setChecks({ ...checks, eu: e.target.checked })} /> Sanctielijst EU gecontroleerd</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={checks.nl} onChange={(e) => setChecks({ ...checks, nl: e.target.checked })} /> Nationale sanctielijst gecontroleerd</label>
        </div>
        <button className={btn} disabled={busy !== null || (checks.pep === (r?.pep_check === true) && checks.eu === (r?.sanctions_eu === true) && checks.nl === (r?.sanctions_nl === true))}
          onClick={() => save("controles", { pep_check: checks.pep, sanctions_eu: checks.eu, sanctions_nl: checks.nl }, "controles", { pep: checks.pep, sanctielijst_eu: checks.eu, sanctielijst_nl: checks.nl })}>Controles opslaan</button>
      </Step>

      <Step title="5. Herkomst van middelen" done={!!fundingText(r?.funding_source)}>
        <textarea value={funding} onChange={(e) => setFunding(e.target.value)} rows={2} placeholder={status.party === "koper" ? "Bijvoorbeeld: hypotheek bij welke bank, eigen geld uit spaargeld" : "Bijvoorbeeld: eigen woning sinds welk jaar, hypotheek afgelost"} className={field} />
        <button className={btn} disabled={busy !== null || !funding.trim() || funding.trim() === fundingText(r?.funding_source)} onClick={() => save("herkomst", { funding_source: funding.trim() }, "herkomst")}>Herkomst opslaan</button>
      </Step>

      <Step title="6. Risico en FIU-besluit" done={assessed} when={assessed ? `${stamp(r?.risk_assessed_at)} door ${r?.risk_assessed_by}` : null}>
        {assessed && !reassess ? (
          <div className="flex flex-col gap-1 text-[13px] text-ink">
            <span>Risico: <strong className="font-semibold">{RISK_LABEL[r!.risk_score as keyof typeof RISK_LABEL]}</strong></span>
            <span>FIU: {FIU_LABEL[r!.fiu_decision!]}</span>
            <button className={`${btn} self-start`} onClick={() => setReassess(true)}>Opnieuw beoordelen</button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {r?.risk_score && !assessed && <p className="m-0 text-[12px] text-ink-muted">Er staat een oude waarde zonder beoordelaar of FIU-besluit. Die telt niet: beoordeel opnieuw.</p>}
            <label className="flex flex-col gap-1 text-[12px] text-ink-muted">Risico
              <select value={risk.risk_score} onChange={(e) => setRisk({ ...risk, risk_score: e.target.value as RiskForm["risk_score"] })} className={`${field} ${risk.risk_score ? "" : "text-ink-muted"}`}>
                <option value="" disabled>Kies een risico</option>
                <option value="laag">Laag</option>
                <option value="middel">Middel</option>
                <option value="hoog">Hoog</option>
              </select>
            </label>
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 text-[13px] text-ink">
              <legend className="mb-1 p-0 text-[12px] text-ink-muted">FIU-besluit</legend>
              {(Object.keys(FIU_LABEL) as FiuDecision[]).map((k) => (
                <label key={k} className="flex items-center gap-2"><input type="radio" name={`fiu-${status.party}`} checked={risk.fiu_decision === k} onChange={() => setRisk({ ...risk, fiu_decision: k })} /> {FIU_LABEL[k]}</label>
              ))}
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <button className={btnPrimary} disabled={busy !== null || !risk.risk_score || !risk.fiu_decision}
                onClick={async () => {
                  // Who and when come from the logged-in agent at the moment of saving (W3).
                  const actor = await actorName(createClient());
                  if (!actor) { setError("Niet ingelogd."); return; }
                  const res = riskPatch(risk, actor.name, now());
                  if (!res.ok) { setError(res.error); return; }
                  await save("risico", res.patch, "risico_beoordeeld", { risico: risk.risk_score, fiu: risk.fiu_decision });
                  setReassess(false);
                }}>Beoordeling opslaan</button>
              {(!risk.risk_score || !risk.fiu_decision) && <span className="text-[12px] text-ink-muted">Kies beide om op te slaan.</span>}
              {reassess && <button className={btn} onClick={() => setReassess(false)}>Annuleren</button>}
            </div>
          </div>
        )}
      </Step>
    </section>
  );
}

const btn = "rounded-md border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:border-line-strong disabled:cursor-default disabled:opacity-50";
const btnPrimary = "rounded-md border-0 bg-petrol px-3 py-1.5 text-[12px] font-semibold text-on-petrol hover:bg-petrol-strong disabled:cursor-default disabled:opacity-50";
const field = "w-full rounded-md border border-line bg-surface px-3 py-2 text-[13px] text-ink placeholder:italic placeholder:text-ink-muted";

function Step({ title, done, when, children }: { title: string; done: boolean; when?: string | null; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="m-0 text-[13px] font-semibold text-ink">{title}</h4>
        <Chip kind={done ? "done" : "neutral"}>{done ? "Gedaan" : "Open"}</Chip>
        {when && <span className="text-[12px] text-ink-muted">{when}</span>}
      </div>
      {children}
    </div>
  );
}
