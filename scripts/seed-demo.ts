/**
 * Creates or refreshes the shared demo account and (re)seeds its fictional data.
 *
 *   npx tsx scripts/seed-demo.ts
 *
 * Needs (env or .env.local): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEMO_EMAIL, DEMO_PASSWORD.
 *
 * Safety rules:
 *  - Only the demo user is touched. The user must carry app_metadata.is_demo = true (set by this script);
 *    if a user with DEMO_EMAIL exists without that flag, the script aborts and deletes nothing.
 *  - Deletes only rows owned by the demo user (or belonging to demo deals).
 *  - Any error aborts with a non-zero exit code, so the nightly GitHub Actions job fails loudly.
 *  - The data comes from src/lib/seed/havenstad.ts (fictional office "Havenstad Makelaars"). The script
 *    refuses to write anything when src/lib/seed/invariants.ts reports a broken rule.
 *  - Needs the v2 migrations (20261216_deal_dates.sql, 20261217_v2_foundation.sql). Do not run it against
 *    the live project before those are applied (N7).
 * A fixed seed means a reset always produces the same data; dates are relative to today.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
import * as path from "path";
import { generateHavenstad, localToUtcISO, type SeedData } from "../src/lib/seed/havenstad";
import { checkInvariants } from "../src/lib/seed/invariants";
import { todayISO } from "../src/lib/dates";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

function need(name: string): string {
  const v = process.env[name];
  if (!v) { console.error(`Missing environment variable ${name}`); process.exit(1); }
  return v;
}

const supabase: SupabaseClient = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false },
});
const DEMO_EMAIL = need("DEMO_EMAIL");
const DEMO_PASSWORD = need("DEMO_PASSWORD");

const fail = (what: string, error: { message: string }): never => { console.error(`FAILED: ${what}: ${error.message}`); process.exit(1); };

// ---------- Demo user ----------
async function ensureDemoUser(): Promise<string> {
  let existing: { id: string; app_metadata?: Record<string, unknown> } | undefined;
  for (let page = 1; page <= 50 && !existing; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("list users", error);
    existing = data.users.find((u) => u.email?.toLowerCase() === DEMO_EMAIL.toLowerCase());
    if (data.users.length < 200) break;
  }
  if (existing) {
    if (existing.app_metadata?.is_demo !== true) {
      console.error(`Refusing to continue: ${DEMO_EMAIL} exists but is not flagged as a demo user. Nothing was changed.`);
      process.exit(1);
    }
    const { error } = await supabase.auth.admin.updateUserById(existing.id, { password: DEMO_PASSWORD, email_confirm: true });
    if (error) fail("update demo user", error);
    return existing.id;
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email: DEMO_EMAIL, password: DEMO_PASSWORD, email_confirm: true,
    app_metadata: { is_demo: true }, user_metadata: { name: "Demo Makelaar" },
  });
  if (error || !data.user) return fail("create demo user", error ?? { message: "no user returned" });
  console.log("Created demo user.");
  return data.user.id;
}

// ---------- Wipe (demo data only) ----------
async function wipe(ownerId: string): Promise<void> {
  const { data: deals, error } = await supabase.from("deals").select("id").eq("owner_id", ownerId);
  if (error) fail("select demo deals", error);
  const dealIds = (deals ?? []).map((d) => d.id as string);
  if (dealIds.length) {
    for (const table of ["wwft_entries", "marketing_costs", "viewings", "bids", "milestones", "funda_stats", "documents"]) {
      const { error: e } = await supabase.from(table).delete().in("deal_id", dealIds);
      if (e) fail(`delete ${table}`, e);
    }
  }
  for (const table of ["messages", "deals", "contacts"]) {
    const { error: e } = await supabase.from(table).delete().eq("owner_id", ownerId);
    if (e) fail(`delete ${table}`, e);
  }
  console.log(`Wiped demo data (${dealIds.length} deals).`);
}

// ---------- Seed ----------
const DOC_TYPES = ["Opdracht tot dienstverlening", "Energielabel", "Foto's", "Plattegrond", "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst", "Getekende koopovereenkomst", "Wwft-verificatie", "Hypotheekakte", "Transportakte"];
const STAGES = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"];

async function insert(table: string, rows: Record<string, unknown>[], what = table): Promise<{ id: string }[]> {
  if (rows.length === 0) return [];
  const out: { id: string }[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await supabase.from(table).insert(rows.slice(i, i + 500) as never).select("id");
    if (error) fail(`insert ${what}`, error);
    out.push(...((data ?? []) as { id: string }[]));
  }
  return out;
}

async function seed(ownerId: string, data: SeedData): Promise<void> {
  const { error: agentErr } = await supabase.from("agents").upsert({ id: ownerId, email: DEMO_EMAIL, name: data.staff[0]!.name, office_name: `${data.office.name} (demo)` }, { onConflict: "id" });
  if (agentErr) fail("upsert demo agent", agentErr);

  // Contacts (tenants are stored as buyers: contacts has no tenant type).
  const contactIds = await insert("contacts", data.contacts.map((c) => ({ owner_id: ownerId, name: c.name, email: c.email, phone: c.phone, type: c.type === "seller" ? "seller" : "buyer" })));
  const contact = new Map(data.contacts.map((c, i) => [c.key, contactIds[i]!.id]));
  const cid = (key: string | null) => (key ? contact.get(key) ?? null : null);

  const dealIds = await insert("deals", data.deals.map((d) => ({
    owner_id: ownerId, title: `${d.address}, ${d.city}`, address: d.address, postcode: d.postcode, city: d.city,
    property_type: d.property_type, stage: d.stage, transaction_type: d.kind, asking_price: d.asking_price, agreed_price: d.agreed_price,
    surface: d.surface, rooms: d.rooms, seller_id: cid(d.seller), buyer_id: cid(d.buyer), notary_name: d.notary_name,
    transfer_date: d.transfer_date, koopakte_date: d.koopakte_date, notary_date: d.notary_date, waarborgsom_received: d.waarborgsom_received,
    lat: d.lat, lng: d.lng, company: "", value: null, contact_name: null, contact_email: null, notes: null,
    created_at: localToUtcISO(d.created_at, "09:00"),
  })));
  const deal = new Map(data.deals.map((d, i) => [d.key, dealIds[i]!.id]));
  const did = (key: string) => deal.get(key)!;

  await insert("viewings", data.viewings.map((v) => ({
    deal_id: did(v.deal), contact_id: cid(v.contact), scheduled_at: localToUtcISO(v.date, v.time), status: v.status,
    feedback: v.feedback, rating: v.rating, source: v.source,
  })));
  await insert("bids", data.bids.map((b) => ({
    deal_id: did(b.deal), bidder_contact_id: cid(b.contact), amount: b.amount, conditions: b.conditions,
    proposed_transfer_date: b.proposed_transfer_date, status: b.status, created_at: localToUtcISO(b.date, "12:00"),
  })));
  await insert("milestones", data.milestones.map((m) => ({
    deal_id: did(m.deal), owner_id: ownerId, type: m.type, due_date: m.due_date, extended_until: m.extended_until, status: m.status,
    done_at: m.done_at ? localToUtcISO(m.done_at, "12:00") : null, evidence_kind: m.evidence_kind, evidence_ref: m.evidence_ref,
  })));
  await insert("wwft_entries", data.wwft.map((w) => {
    const retention = new Date(localToUtcISO(w.verified_at, "12:00")); retention.setUTCFullYear(retention.getUTCFullYear() + 5);
    return {
      owner_id: ownerId, deal_id: did(w.deal), contact_id: cid(w.contact), risk_score: w.risk_score, pep_check: w.pep_check,
      sanctions_check: w.sanctions_check, funding_source: w.funding_source, verified_at: localToUtcISO(w.verified_at, "12:00"), retention_until: retention.toISOString(),
    };
  }));
  await insert("funda_stats", data.funda.map((f) => ({ deal_id: did(f.deal), export_date: f.export_date, shown: f.shown, viewed: f.viewed, saved: f.saved, source: f.source, created_by: ownerId })));

  // Dossier: the documents a deal has by its stage.
  await insert("documents", data.deals.flatMap((d) => {
    const idx = STAGES.indexOf(d.stage);
    const count = Math.min(DOC_TYPES.length, 2 + idx + (idx >= 3 ? 2 : 0));
    return DOC_TYPES.slice(0, count).map((type) => ({ owner_id: ownerId, deal_id: did(d.key), name: `${type}.pdf`, type, signed: idx >= 3 && type.startsWith("Getekende") }));
  }));

  console.log(`Seeded ${data.deals.length} deals, ${data.viewings.length} viewings, ${data.bids.length} bids, ${data.milestones.length} milestones, ${data.funda.length} Funda days.`);
}

async function main() {
  const data = generateHavenstad({ today: todayISO() });
  const errors = checkInvariants(data);
  if (errors.length) { console.error(`Refusing to seed: ${errors.length} broken rules\n${errors.join("\n")}`); process.exit(1); }
  const ownerId = await ensureDemoUser();
  await wipe(ownerId);
  await seed(ownerId, data);
  console.log("Demo data ready.");
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); });
