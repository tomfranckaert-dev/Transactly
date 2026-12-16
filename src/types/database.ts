export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DealStage =
  | "lead"
  | "bezichtiging"
  | "bod"
  | "koopakte"
  | "voorwaarden"
  | "financiering"
  | "overdracht"
  | "gesloten";

export interface Deal {
  id: string;
  created_at: string;
  title: string;
  company: string;
  value: number | null;
  stage: DealStage;
  owner_id: string;
  notes: string | null;
  contact_name: string | null;
  contact_email: string | null;
  address: string | null;
  postcode: string | null;
  city: string | null;
  property_type: string | null;
  surface: number | null;
  rooms: number | null;
  asking_price: number | null;
  agreed_price: number | null;
  transfer_date: string | null;
  notary_name: string | null;
  seller_id: string | null;
  buyer_id: string | null;
  /** Date the purchase agreement was signed (starts the 3-working-day bedenktijd). */
  koopakte_date?: string | null;
  /** Deposit / bank guarantee due date; when empty the app derives it from koopakte_date. */
  waarborgsom_deadline?: string | null;
  waarborgsom_received?: boolean | null;
  notary_date?: string | null;
  /** The bedenktijd only applies to a buyer who is a consumer. Defaults to true. */
  buyer_is_consumer?: boolean | null;
  /** koop (default) or huur; for huur the prices are monthly rent. */
  transaction_type?: "koop" | "huur";
  /** The makelaar handling the deal (team_members.id); undefined until migration 20261218 is applied. */
  agent_id?: string | null;
}

export interface TeamMember {
  id: string;
  owner_id: string;
  name: string;
  role: "makelaar" | "assistent";
  email: string | null;
  created_at: string;
}

export interface Contact {
  id: string;
  created_at: string;
  owner_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  type: "buyer" | "seller";
  partner_name: string | null;
  partner_email: string | null;
  partner_phone: string | null;
}

export interface DealWithContacts extends Deal {
  buyer: Pick<Contact, "name" | "email" | "phone" | "partner_name" | "partner_email" | "partner_phone"> | null;
  seller: Pick<Contact, "name" | "email" | "phone" | "partner_name" | "partner_email" | "partner_phone"> | null;
}

export type ConditionType = "financiering" | "bouwkundige_keuring" | "nhg" | "overig";
export type ConditionStatus = "open" | "vervuld" | "verlopen" | "ingeroepen";

export interface Condition {
  id: string;
  deal_id: string;
  owner_id: string;
  type: ConditionType;
  deadline: string | null;
  status: ConditionStatus;
  extended_until: string | null;
  note: string | null;
  /** Legacy free-text title (older rows). */
  label?: string | null;
  created_at: string;
  updated_at?: string;
}

// ---- v2 foundation (supabase/migrations/20261217_v2_foundation.sql) ----

export type BidStatus = "uitgebracht" | "tegenbod" | "afgewezen" | "geaccepteerd" | "ingetrokken";

export interface Bid {
  id: string;
  deal_id: string;
  bidder_contact_id: string | null;
  amount: number;
  conditions: string[];
  proposed_transfer_date: string | null;
  status: BidStatus;
  counter_amount: number | null;
  created_at: string;
}

/** Steps after the deed (afwikkeling tab). */
export type AfwikkelingMilestoneType =
  | "koopakte_overhandigd" | "bedenktijd" | "notaris_gekoppeld"
  | "voorwaarde_financiering" | "voorwaarde_bouwkundige_keuring" | "voorwaarde_nhg" | "voorwaarde_overig"
  | "bankgarantie" | "waarborgsom" | "verkocht" | "courtage_factuur" | "inspectie" | "transport" | "na_transport";
/** Dates around the listing, the sale and the aftercare (agenda, phase 5b). */
export type PlanMilestoneType =
  | "opdracht_getekend" | "opdracht_einde" | "plattegrond_klaar" | "energielabel_aanvragen" | "energielabel_geldig_tot"
  | "vragenlijst_retour" | "lijst_van_zaken_retour" | "bord_plaatsen" | "live_funda" | "bieddeadline"
  | "concept_akte" | "nota_afrekening" | "bord_ophalen" | "reviewverzoek" | "huur_ingang" | "huur_einde";
export type MilestoneType = AfwikkelingMilestoneType | PlanMilestoneType;
export type MilestoneStatus = "open" | "vervuld" | "verlengd" | "ingeroepen" | "verlopen" | "nvt";
export type EvidenceKind = "document" | "mail" | "datum";

export interface Milestone {
  id: string;
  deal_id: string;
  owner_id: string | null;
  type: MilestoneType;
  label: string | null;
  due_date: string | null;
  extended_until: string | null;
  status: MilestoneStatus;
  done_at: string | null;
  evidence_kind: EvidenceKind | null;
  evidence_document_id: string | null;
  evidence_ref: string | null;
  note: string | null;
  /** Step-specific data: courtage ladder, inspection checklist, aftercare checklist (see afwikkeling.ts). */
  detail?: import("@/lib/afwikkeling").MilestoneDetail | null;
  created_at: string;
  updated_at?: string;
}

export interface FundaStat {
  id: string;
  deal_id: string;
  export_date: string;
  shown: number;
  viewed: number;
  saved: number;
  source: "funda_desk_export" | "demo";
  created_by: string | null;
  created_at: string;
}
