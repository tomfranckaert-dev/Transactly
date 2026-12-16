/**
 * Turns generator output (havenstad.ts) into database rows. One mapping for the live seed script and the
 * local mock, so both show the same data. `idFor` decides the uuid of each keyed record.
 */
import { localToUtcISO, type SeedData } from "./havenstad";
import { relationshipEnd, retentionEnd } from "../wwft";
import { addDays } from "../dates";

export type Row = Record<string, unknown>;
export type Tables = Record<"agents" | "team_members" | "messages" | "contacts" | "deals" | "viewings" | "bids" | "milestones" | "appointments" | "wwft_entries" | "wwft_audit" | "funda_stats" | "documents", Row[]>;

const DOC_TYPES = ["Opdracht tot dienstverlening", "Energielabel", "Foto's", "Plattegrond", "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst", "Getekende koopovereenkomst", "Wwft-verificatie", "Hypotheekakte", "Transportakte"];
const STAGES = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

/** A stable uuid from a key, for the mock and tests (not cryptographic). */
export function stableUuid(key: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) { h1 = Math.imul(h1 ^ key.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ key.charCodeAt(i), 2246822519); }
  const hex = ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
  return `00000000-0000-4000-8000-${hex}`;
}

/** Step details for the afwikkeling tab: courtage ladder, inspection checklist, aftercare checklist. */
function milestoneDetail(data: SeedData, m: SeedData["milestones"][number]): Row {
  const deal = data.deals.find((d) => d.key === m.deal)!;
  const done = m.status === "vervuld";
  if (m.type === "courtage_factuur") {
    const paid = !!deal.transfer_date && deal.transfer_date < data.today;
    return { courtage: !done ? "concept" : paid ? "betaald" : deal.transfer_date && deal.transfer_date <= addDays(data.today, 1) ? "op_nota" : "verzonden" };
  }
  if (m.type === "inspectie" && done) return { inspectie: { meters: { gas: "5821", stroom: "14377", water: "212" }, keys: 4, lijst_van_zaken: true, photos: 8, signed_by: "Koper", signed_at: `${m.done_at ?? data.today}T10:00:00Z` } };
  if (m.type === "na_transport" && done) return { nazorg: { courtage_betaald: true, bord_opgehaald: true, review_gevraagd: true } };
  return {};
}

export function toRows(data: SeedData, opts: { ownerId: string; email: string; idFor: (key: string) => string }): Tables {
  const { ownerId, idFor } = opts;
  const id = (k: string | null) => (k ? idFor(k) : null);
  const at = (d: string, t = "12:00") => localToUtcISO(d, t);
  return {
    agents: [{ id: ownerId, email: opts.email, name: data.staff[0]!.name, office_name: `${data.office.name} (demo)` }],
    // The office team (4 makelaars + 1 assistent). Deals point at their makelaar through deals.agent_id.
    team_members: data.staff.map((m) => ({ id: idFor(`team-${m.key}`), owner_id: ownerId, name: m.name, role: m.role, email: m.email, created_at: at(data.today, "08:00") })),
    messages: data.messages.map((m) => ({ id: id(m.key), owner_id: ownerId, deal_id: id(m.deal), contact_id: id(m.contact), channel: m.channel, content: m.content, status: "verzonden", trigger_event: "verkoper_update", scheduled_at: null, sent_at: at(m.date, "10:00"), created_at: at(m.date, "10:00") })),
    // contacts has no tenant type: tenants are stored as buyers.
    contacts: data.contacts.map((c) => ({ id: id(c.key), owner_id: ownerId, name: c.name, email: c.email, phone: c.phone, type: c.type === "seller" ? "seller" : "buyer", created_at: at(data.today, "08:00") })),
    deals: data.deals.map((d) => ({
      id: id(d.key), owner_id: ownerId, agent_id: idFor(`team-${d.agent}`), title: `${d.address}, ${d.city}`, address: d.address, postcode: d.postcode, city: d.city,
      property_type: d.property_type, stage: d.stage, transaction_type: d.kind, asking_price: d.asking_price, agreed_price: d.agreed_price,
      surface: d.surface, rooms: d.rooms, seller_id: id(d.seller), buyer_id: id(d.buyer), notary_name: d.notary_name,
      transfer_date: d.transfer_date, buyer_is_consumer: d.buyer_is_consumer, koopakte_date: d.koopakte_date, notary_date: d.notary_date, waarborgsom_received: d.waarborgsom_received,
      waarborgsom_deadline: null, lat: d.lat, lng: d.lng, company: "", value: null, contact_name: null, contact_email: null, notes: null,
      created_at: at(d.created_at, "09:00"),
    })),
    viewings: data.viewings.map((v) => ({ id: id(v.key), deal_id: id(v.deal), contact_id: id(v.contact), scheduled_at: at(v.date, v.time), status: v.status, feedback: v.feedback, rating: v.rating, source: v.source, created_at: at(v.date, "08:00") })),
    bids: data.bids.map((b) => ({ id: id(b.key), deal_id: id(b.deal), bidder_contact_id: id(b.contact), amount: b.amount, conditions: b.conditions, proposed_transfer_date: b.proposed_transfer_date, status: b.status, counter_amount: null, created_at: at(b.date) })),
    milestones: data.milestones.map((m, i) => ({
      detail: milestoneDetail(data, m),
      id: idFor(`${m.deal}-m${i}`), deal_id: id(m.deal), owner_id: ownerId, type: m.type, label: null, due_date: m.due_date, extended_until: m.extended_until,
      status: m.status, done_at: m.done_at ? at(m.done_at) : null, evidence_kind: m.evidence_kind, evidence_document_id: null, evidence_ref: m.evidence_ref, note: null, created_at: at(data.today, "08:00"),
    })),
    appointments: data.appointments.map((a) => ({
      id: id(a.key), deal_id: id(a.deal), contact_id: id(a.contact), owner_id: ownerId, agent_id: idFor(`team-${a.agent}`), type: a.type,
      starts_at: at(a.date, a.start), ends_at: at(a.date, a.end), location: a.location, status: a.status, note: null, created_at: at(data.today, "08:00"),
    })),
    wwft_entries: data.wwft.map((w, i) => {
      const deal = data.deals.find((d) => d.key === w.deal)!;
      const end = relationshipEnd(deal, data.today);
      const ts = (d: string | null, t = "10:00") => (d ? at(d, t) : null);
      return {
        id: idFor(`${w.deal}-w${i}`), owner_id: ownerId, deal_id: id(w.deal), contact_id: id(w.contact), created_at: at(w.request_sent_at, "09:00"),
        party: w.party, role: w.role, request_sent_at: at(w.request_sent_at, "09:00"), id_method: w.id_verified_at ? "demo" : null,
        id_verified_at: ts(w.id_verified_at), verified_at: ts(w.id_verified_at), id_copy_recorded_at: ts(w.id_copy_recorded_at, "10:05"),
        is_company: w.is_company, ubo_names: w.ubo_names, ubo_checked_at: ts(w.ubo_checked_at, "10:10"),
        pep_check: w.pep_check, sanctions_check: w.sanctions_eu && w.sanctions_nl, sanctions_eu: w.sanctions_eu, sanctions_nl: w.sanctions_nl, funding_source: w.funding_source,
        risk_score: w.risk_score, risk_assessed_at: ts(w.risk_assessed_at, "14:00"), risk_assessed_by: w.risk_assessed_by,
        fiu_decision: w.fiu_decision, fiu_decided_at: ts(w.fiu_decided_at, "14:00"), fiu_decided_by: w.fiu_decided_by,
        retention_until: end ? at(retentionEnd(end)!, "00:00") : null,
      };
    }),
    // Append-only log, derived from the same dates so the dossier, the log and the export agree.
    wwft_audit: [
      ...data.wwft.flatMap((w, i) => {
        const deal = data.deals.find((d) => d.key === w.deal)!;
        const actor = data.staff.find((s) => s.key === deal.agent)!.name;
        const row = (n: number, action: string, day: string | null, time: string, detail: Record<string, unknown> = {}, who = actor) =>
          day ? [{ id: idFor(`${w.deal}-w${i}-a${n}`), owner_id: ownerId, deal_id: id(w.deal), contact_id: id(w.contact), action, detail: { partij: w.party, ...detail }, actor_name: who, created_at: at(day, time) }] : [];
        return [
          ...row(1, "verzoek_verstuurd", w.request_sent_at, "09:00"),
          ...row(2, "id_geverifieerd", w.id_verified_at, "10:00", { methode: "Demo-koppeling" }),
          ...row(3, "id_kopie", w.id_copy_recorded_at, "10:05"),
          ...row(4, "ubo", w.ubo_checked_at, "10:10", { ubo: w.ubo_names }),
          ...row(5, "controles", w.id_verified_at, "10:15", { pep: w.pep_check, sanctielijst_eu: w.sanctions_eu, sanctielijst_nl: w.sanctions_nl }),
          ...row(6, "herkomst", w.funding_source ? w.id_verified_at : null, "10:20"),
          ...row(7, "risico_beoordeeld", w.risk_assessed_at, "14:00", { risico: w.risk_score, fiu: w.fiu_decision }, w.risk_assessed_by ?? actor),
        ];
      }),
      ...data.overrides.map((o, i) => ({ id: idFor(`${o.deal}-ovr${i}`), owner_id: ownerId, deal_id: id(o.deal), contact_id: null, action: "koopakte_override", detail: { reden: o.reason }, actor_name: o.actor, created_at: at(o.date, "16:00") })),
    ],
    funda_stats: data.funda.map((f, i) => ({ id: idFor(`${f.deal}-f${i}`), deal_id: id(f.deal), export_date: f.export_date, shown: f.shown, viewed: f.viewed, saved: f.saved, source: f.source, created_by: ownerId, created_at: at(f.export_date, "23:00") })),
    documents: data.deals.flatMap((d) => {
      const idx = STAGES.indexOf(d.stage);
      const count = Math.min(DOC_TYPES.length, 2 + idx + (idx >= 3 ? 2 : 0));
      return DOC_TYPES.slice(0, count).map((type, i) => ({ id: idFor(`${d.key}-doc${i}`), owner_id: ownerId, deal_id: id(d.key), name: `${type}.pdf`, type, signed: idx >= 3 && type.startsWith("Getekende"), created_at: at(d.created_at, "10:00") }));
    }),
  };
}
