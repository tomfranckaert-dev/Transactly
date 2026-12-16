import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Breadcrumb from "@/components/Breadcrumb";
import PrintButton from "../weekrapport/PrintButton";
import { localParts } from "@/lib/agenda";
import { todayISO } from "@/lib/dates";
import { dayDate } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/deals";
import {
  AUDIT_LABEL, FIU_LABEL, PARTY_LABEL, RISK_LABEL, ROLE_LABEL, STEP_LABEL,
  dealParties, fundingText, isRisk, relationshipEnd, retentionEnd, riskAssessed,
  type AuditAction, type Party, type PartyStatus, type WwftRecord,
} from "@/lib/wwft";

const PRINT_CSS = `@media print { aside, nav[aria-label="Snelmenu"], .no-print { display: none !important; } .wwft-export { overflow: visible !important; background: white !important; } html, body, body > div, body > div > div { height: auto !important; overflow: visible !important; padding: 0 !important; } section { break-inside: avoid; } }`;

const at = (iso: string | null | undefined) => {
  if (!iso) return null;
  const p = localParts(iso);
  return `${dayDate(p.date)}, ${p.time}`;
};
const yesNo = (v: boolean | null | undefined) => (v === true ? "Ja" : v === false ? "Nee" : "Niet vastgelegd");

interface AuditRow { id: string; created_at: string; contact_id: string | null; action: AuditAction; detail: Record<string, unknown>; actor_name: string }

/** W7: one printable export per dossier. Save as PDF from the print dialog. */
export default async function WwftExportPage({ params }: { params: { dealId: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: deal } = await supabase.from("deals").select("*").eq("id", params.dealId).eq("owner_id", user.id).maybeSingle();
  if (!deal) notFound();

  const [{ data: records }, audit, { data: contacts }, { data: agent }] = await Promise.all([
    supabase.from("wwft_entries").select("*").eq("deal_id", params.dealId),
    supabase.from("wwft_audit").select("*").eq("deal_id", params.dealId).order("created_at").then((r) => (r.error ? [] : ((r.data ?? []) as AuditRow[]))),
    supabase.from("contacts").select("id, name, email, phone").in("id", [deal.seller_id, deal.buyer_id].filter(Boolean) as string[]),
    supabase.from("agents").select("name, office_name").eq("id", user.id).maybeSingle(),
  ]);
  const contact = new Map(((contacts ?? []) as { id: string; name: string; email: string | null; phone: string | null }[]).map((c) => [c.id, c]));

  const today = todayISO();
  const parties = dealParties(deal, (records ?? []) as WwftRecord[]);
  const end = relationshipEnd(deal, today);
  const retention = retentionEnd(end);
  const name = deal.address ?? deal.title ?? "Woning";

  return (
    <div className="wwft-export flex-1 overflow-y-auto bg-surface-sunken">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <div className="mx-auto flex max-w-[860px] flex-col gap-4 p-4 md:px-6 md:py-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <Breadcrumb items={[{ label: "Pipeline", href: "/dashboard" }, { label: name, href: `/dashboard/${params.dealId}?section=wwft` }, { label: "Wwft-export" }]} />
          <PrintButton />
        </div>

        <header className="flex flex-col gap-1">
          <h1 className="m-0 text-[22px] font-semibold text-ink">Wwft-dossier {name}{deal.city ? `, ${deal.city}` : ""}</h1>
          <p className="m-0 text-[13px] text-ink-muted">
            {agent?.office_name ? `${agent.office_name} · ` : ""}Fase {STAGE_LABEL[deal.stage as keyof typeof STAGE_LABEL] ?? deal.stage} · Export van {dayDate(today)}{agent?.name ? ` door ${agent.name}` : ""}
          </p>
        </header>

        <Section title="Bewaartermijn">
          <Dl rows={[
            ["Einde zakelijke relatie", end ? dayDate(end) : "Loopt nog"],
            ["Bewaren tot en met", retention ? dayDate(retention) : "5 jaar na einde relatie (nog niet bekend)"],
            ["Grondslag", "Wwft art. 33: 5 jaar na beëindiging van de zakelijke relatie"],
          ]} />
        </Section>

        {parties.map((p) => <PartySection key={p.party} p={p} c={p.contactId ? contact.get(p.contactId) ?? null : null} />)}

        <Section title="Logboek">
          {audit.length === 0 ? <p className="m-0 text-[13px] text-ink-muted">Geen handelingen vastgelegd.</p> : (
            <table className="w-full border-collapse text-[12px]">
              <thead><tr className="text-left text-ink-muted"><th className="py-1 pr-2 font-medium">Tijdstip</th><th className="py-1 pr-2 font-medium">Handeling</th><th className="py-1 pr-2 font-medium">Door</th></tr></thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="border-t border-line align-top">
                    <td className="num whitespace-nowrap py-1.5 pr-2 text-ink">{at(a.created_at)}</td>
                    <td className="py-1.5 pr-2 text-ink">
                      {AUDIT_LABEL[a.action] ?? a.action}
                      {typeof a.detail?.partij === "string" && ` · ${PARTY_LABEL[a.detail.partij as Party] ?? a.detail.partij}`}
                      {typeof a.detail?.reden === "string" && <span className="block text-ink-muted">Reden: {a.detail.reden}</span>}
                      {isRisk(a.detail?.risico) && <span className="block text-ink-muted">Risico {RISK_LABEL[a.detail.risico].toLowerCase()}{typeof a.detail.fiu === "string" ? `, ${FIU_LABEL[a.detail.fiu as keyof typeof FIU_LABEL]?.toLowerCase() ?? a.detail.fiu}` : ""}</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-ink">{a.actor_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <p className="m-0 text-[11px] text-ink-muted">Het logboek kan alleen worden aangevuld, niet gewijzigd. In deze export staan geen BSN of documentnummers; die worden niet in Transactly vastgelegd.</p>
      </div>
    </div>
  );
}

function PartySection({ p, c }: { p: PartyStatus; c: { name: string; email: string | null; phone: string | null } | null }) {
  const r = p.record;
  const assessed = riskAssessed(r);
  return (
    <Section title={`${PARTY_LABEL[p.party]} · ${ROLE_LABEL[p.role].toLowerCase()}`}>
      <Dl rows={[
        ["Naam", c?.name ?? "Nog niet gekoppeld"],
        ["Status", STEP_LABEL[p.step]],
        ["Nog open", p.missing.length ? p.missing.join(", ") : "Niets"],
        ["Verzoek verstuurd", at(r?.request_sent_at) ?? "Niet vastgelegd"],
        ["Identiteit geverifieerd", at(r?.id_verified_at ?? r?.verified_at) ?? "Niet vastgelegd"],
        ["Methode", r?.id_method === "demo" ? "Demo-koppeling" : r?.id_method === "handmatig" ? "ID-verificatie (handmatig)" : "Niet vastgelegd"],
        ["ID-kopie vastgelegd", at(r?.id_copy_recorded_at) ?? "Niet vastgelegd"],
        ["Rechtspersoon", r?.is_company ? "Ja" : "Nee"],
        ...(r?.is_company ? [["UBO", r.ubo_names ?? "Niet vastgelegd"], ["UBO vastgesteld", at(r.ubo_checked_at) ?? "Niet vastgelegd"]] as [string, string][] : []),
        ["PEP-controle", yesNo(r?.pep_check)],
        ["Sanctielijst EU", yesNo(r?.sanctions_eu)],
        ["Nationale sanctielijst", yesNo(r?.sanctions_nl)],
        ["Herkomst van middelen", fundingText(r?.funding_source) || "Niet vastgelegd"],
        ["Risico", assessed ? RISK_LABEL[r!.risk_score as keyof typeof RISK_LABEL] : "Niet beoordeeld"],
        ["Risico beoordeeld", assessed ? `${at(r!.risk_assessed_at)} door ${r!.risk_assessed_by}` : "Niet vastgelegd"],
        ["FIU-besluit", assessed ? FIU_LABEL[r!.fiu_decision!] : "Niet vastgelegd"],
        ["FIU-besluit genomen", assessed ? `${at(r!.fiu_decided_at)} door ${r!.fiu_decided_by}` : "Niet vastgelegd"],
      ]} />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5">
      <h2 className="m-0 mb-3 text-[14px] font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Dl({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-[200px_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="m-0 mb-1 text-ink sm:mb-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
