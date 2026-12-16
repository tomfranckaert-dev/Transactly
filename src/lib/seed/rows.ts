/**
 * Turns generator output (havenstad.ts) into database rows. One mapping for the live seed script and the
 * local mock, so both show the same data. `idFor` decides the uuid of each keyed record.
 */
import { localToUtcISO, type SeedData } from "./havenstad";

export type Row = Record<string, unknown>;
export type Tables = Record<"agents" | "team_members" | "messages" | "contacts" | "deals" | "viewings" | "bids" | "milestones" | "wwft_entries" | "funda_stats" | "documents", Row[]>;

const DOC_TYPES = ["Opdracht tot dienstverlening", "Energielabel", "Foto's", "Plattegrond", "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst", "Getekende koopovereenkomst", "Wwft-verificatie", "Hypotheekakte", "Transportakte"];
const STAGES = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

/** A stable uuid from a key, for the mock and tests (not cryptographic). */
export function stableUuid(key: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) { h1 = Math.imul(h1 ^ key.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ key.charCodeAt(i), 2246822519); }
  const hex = ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
  return `00000000-0000-4000-8000-${hex}`;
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
      transfer_date: d.transfer_date, koopakte_date: d.koopakte_date, notary_date: d.notary_date, waarborgsom_received: d.waarborgsom_received,
      waarborgsom_deadline: null, lat: d.lat, lng: d.lng, company: "", value: null, contact_name: null, contact_email: null, notes: null,
      created_at: at(d.created_at, "09:00"),
    })),
    viewings: data.viewings.map((v) => ({ id: id(v.key), deal_id: id(v.deal), contact_id: id(v.contact), scheduled_at: at(v.date, v.time), status: v.status, feedback: v.feedback, rating: v.rating, source: v.source, created_at: at(v.date, "08:00") })),
    bids: data.bids.map((b) => ({ id: id(b.key), deal_id: id(b.deal), bidder_contact_id: id(b.contact), amount: b.amount, conditions: b.conditions, proposed_transfer_date: b.proposed_transfer_date, status: b.status, counter_amount: null, created_at: at(b.date) })),
    milestones: data.milestones.map((m, i) => ({
      id: idFor(`${m.deal}-m${i}`), deal_id: id(m.deal), owner_id: ownerId, type: m.type, label: null, due_date: m.due_date, extended_until: m.extended_until,
      status: m.status, done_at: m.done_at ? at(m.done_at) : null, evidence_kind: m.evidence_kind, evidence_document_id: null, evidence_ref: m.evidence_ref, note: null, created_at: at(data.today, "08:00"),
    })),
    wwft_entries: data.wwft.map((w, i) => {
      const retention = new Date(at(w.verified_at)); retention.setUTCFullYear(retention.getUTCFullYear() + 5);
      return { id: idFor(`${w.deal}-w${i}`), owner_id: ownerId, deal_id: id(w.deal), contact_id: id(w.contact), risk_score: w.risk_score, pep_check: w.pep_check, sanctions_check: w.sanctions_check, funding_source: w.funding_source, verified_at: at(w.verified_at), retention_until: retention.toISOString() };
    }),
    funda_stats: data.funda.map((f, i) => ({ id: idFor(`${f.deal}-f${i}`), deal_id: id(f.deal), export_date: f.export_date, shown: f.shown, viewed: f.viewed, saved: f.saved, source: f.source, created_by: ownerId, created_at: at(f.export_date, "23:00") })),
    documents: data.deals.flatMap((d) => {
      const idx = STAGES.indexOf(d.stage);
      const count = Math.min(DOC_TYPES.length, 2 + idx + (idx >= 3 ? 2 : 0));
      return DOC_TYPES.slice(0, count).map((type, i) => ({ id: idFor(`${d.key}-doc${i}`), owner_id: ownerId, deal_id: id(d.key), name: `${type}.pdf`, type, signed: idx >= 3 && type.startsWith("Getekende"), created_at: at(d.created_at, "10:00") }));
    }),
  };
}
