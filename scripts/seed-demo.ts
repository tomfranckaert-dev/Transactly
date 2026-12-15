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
 * All names, addresses and companies below are fictional. Random numbers use a fixed seed, so a reset
 * always produces the same data (dates are relative to today).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
import * as path from "path";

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

// ---------- Deterministic random numbers ----------
let state = 20240601;
function rnd(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;

// ---------- Fictional data ----------
const STREETS = ["Wilgenhof", "Kruidentuin", "Bloemlaan", "Zeilmakerspad", "Boerhaavestraat", "Windroos", "Hazelaarsweg", "Meidoornlaan", "Tulpenstraat", "Kastanjepad", "Reigerlaan", "Havikstraat"];
const CITIES = [
  { name: "Utrecht", postcode: "3511", lat: 52.0907, lng: 5.1214 }, { name: "Breda", postcode: "4811", lat: 51.5719, lng: 4.7683 },
  { name: "Zwolle", postcode: "8011", lat: 52.5168, lng: 6.0830 }, { name: "Arnhem", postcode: "6811", lat: 51.9851, lng: 5.8987 },
  { name: "Haarlem", postcode: "2011", lat: 52.3874, lng: 4.6462 }, { name: "Eindhoven", postcode: "5611", lat: 51.4416, lng: 5.4697 },
  { name: "Groningen", postcode: "9711", lat: 53.2194, lng: 6.5665 }, { name: "Amersfoort", postcode: "3811", lat: 52.1561, lng: 5.3878 },
];
const TYPES = ["appartement", "eengezinswoning", "bovenwoning", "vrijstaande woning", "twee-onder-een-kapwoning", "hoekwoning", "tussenwoning"];
const FIRST = ["Anouk", "Bram", "Carlijn", "Daan", "Esmee", "Floris", "Gwen", "Hidde", "Iris", "Joris", "Kyra", "Luuk", "Maud", "Niels", "Olivier", "Puck", "Rutger", "Saar", "Teun", "Vera"];
const LAST = ["Aalbers", "Bergsma", "Cornelissen", "De Rooij", "Evers", "Fontein", "Gerritsen", "Hoekstra", "Ilbrink", "Jongbloed", "Kuipers", "Lammers", "Mensink", "Nijboer", "Oosterhuis", "Pothoven", "Quist", "Rademaker", "Smeets", "Tuinman"];
const NOTARIES = ["Notariaat Wilgenhof", "Notariskantoor Zeilmaker & Partners", "Notaris Boerhaave", "Notariaat De Windroos"];
const DOC_TYPES = ["Energielabel", "Foto's", "Plattegrond", "Opdracht tot dienstverlening", "Lijst van zaken", "Vragenlijst", "Eigendomsakte", "Concept koopovereenkomst", "Getekend koopovereenkomst", "Wwft verificatie", "Hypotheekakte", "Transportakte"];
const STAGE_ORDER = ["lead", "bezichtiging", "bod", "koopakte", "voorwaarden", "financiering", "overdracht", "gesloten"] as const;
type Stage = (typeof STAGE_ORDER)[number];

// 26 deals across every stage
const STAGE_PLAN: Stage[] = [
  ...Array<Stage>(4).fill("lead"), ...Array<Stage>(4).fill("bezichtiging"), ...Array<Stage>(3).fill("bod"),
  ...Array<Stage>(3).fill("koopakte"), ...Array<Stage>(3).fill("voorwaarden"), ...Array<Stage>(2).fill("financiering"),
  ...Array<Stage>(3).fill("overdracht"), ...Array<Stage>(4).fill("gesloten"),
];

const daysFromToday = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const isoDate = (d: Date) => d.toISOString().split("T")[0]!;
const phone = () => `+31 6 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`;
const fullName = () => `${pick(FIRST)} ${pick(LAST)}`;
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
    for (const table of ["wwft_entries", "marketing_costs", "viewings"]) {
      const { error: e } = await supabase.from(table).delete().in("deal_id", dealIds);
      if (e) fail(`delete ${table}`, e);
    }
  }
    if (dealIds.length) {
    const { error: e } = await supabase.from("documents").delete().in("deal_id", dealIds);
    if (e) fail("delete documents", e);
  }
  for (const table of ["messages", "deals", "contacts"]) {
    const { error: e } = await supabase.from(table).delete().eq("owner_id", ownerId);
    if (e) fail(`delete ${table}`, e);
  }
  console.log(`Wiped demo data (${dealIds.length} deals).`);
}

// ---------- Seed ----------
async function seed(ownerId: string): Promise<void> {
  const { error: agentErr } = await supabase.from("agents").upsert({ id: ownerId, email: DEMO_EMAIL, name: "Demo Makelaar", office_name: "Voorbeeld Makelaars (demo)" }, { onConflict: "id" });
  if (agentErr) fail("upsert demo agent", agentErr);

  let count = 0;
  for (const stage of STAGE_PLAN) {
    const idx = STAGE_ORDER.indexOf(stage);
    const city = pick(CITIES);
    const street = pick(STREETS);
    const number = int(1, 120);
    const asking = pick([229000, 259000, 289000, 319000, 349000, 379000, 415000, 449000, 489000, 535000, 585000]);
    const agreed = idx >= STAGE_ORDER.indexOf("bod") ? Math.round((asking * (0.95 + rnd() * 0.07)) / 1000) * 1000 : null;
    // Closed deals sit in the past (spread over ~11 months) so statistics have history; open deals are recent.
    const createdDaysAgo = stage === "gesloten" ? int(60, 330) : int(2, 120);
    const transfer = stage === "gesloten" ? daysFromToday(-int(5, createdDaysAgo - 20)) : stage === "overdracht" ? daysFromToday(int(3, 30)) : idx >= STAGE_ORDER.indexOf("voorwaarden") ? daysFromToday(int(30, 90)) : null;

    const { data: seller, error: sErr } = await supabase.from("contacts").insert({
      owner_id: ownerId, name: fullName(), email: `verkoper${count}@example.invalid`, phone: phone(), type: "seller",
    }).select("id").single();
    if (sErr) fail("insert seller", sErr);
    let buyerId: string | null = null;
    if (idx >= STAGE_ORDER.indexOf("bezichtiging")) {
      const couple = rnd() < 0.3;
      const { data: buyer, error: bErr } = await supabase.from("contacts").insert({
        owner_id: ownerId, name: fullName(), email: `koper${count}@example.invalid`, phone: phone(), type: "buyer",
        partner_name: couple ? fullName() : null, partner_email: couple ? `partner${count}@example.invalid` : null, partner_phone: couple ? phone() : null,
      }).select("id").single();
      if (bErr) fail("insert buyer", bErr);
      buyerId = buyer!.id as string;
    }

    const { data: deal, error: dErr } = await supabase.from("deals").insert({
      owner_id: ownerId, title: `${street} ${number}, ${city.name}`, address: `${street} ${number}`,
      postcode: `${city.postcode} ${String.fromCharCode(65 + int(0, 25))}${String.fromCharCode(65 + int(0, 25))}`, city: city.name,
      property_type: pick(TYPES), stage, asking_price: asking, agreed_price: agreed, surface: int(62, 240), rooms: int(2, 7),
      seller_id: seller!.id, buyer_id: buyerId, notary_name: idx >= STAGE_ORDER.indexOf("koopakte") ? pick(NOTARIES) : null,
      transfer_date: transfer ? isoDate(transfer) : null, notes: null,
      lat: +(city.lat + (rnd() - 0.5) * 0.04).toFixed(5), lng: +(city.lng + (rnd() - 0.5) * 0.06).toFixed(5), company: "", value: null, contact_name: null, contact_email: null,
      created_at: daysFromToday(-createdDaysAgo).toISOString(),
    }).select("id").single();
    if (dErr) fail("insert deal", dErr);
    const dealId = deal!.id as string;

    // Dossier: documents expected for the stage; most received, some signed.
    const docCount = Math.min(DOC_TYPES.length, 4 + Math.max(0, idx - 1) * 1.4 | 0);
    const docs = DOC_TYPES.slice(0, docCount).map((type) => ({ owner_id: ownerId, deal_id: dealId, name: `${type}.pdf`, type, signed: idx >= 3 && rnd() < 0.5 }));
    const { error: docErr } = await supabase.from("documents").insert(docs);
    if (docErr) fail("insert documents", docErr);

    // Viewings with feedback for deals past the lead stage. Deals in the "bezichtiging" stage also get
    // one viewing later today, so the "today" panel on the pipeline page is never empty.
    if (idx >= 1) {
      const at = (daysAgo: number) => { const d = daysFromToday(-daysAgo); d.setHours(int(9, 17), pick([0, 30]), 0, 0); return d.toISOString(); };
      const views = Array.from({ length: int(1, 3) }, () => ({
        deal_id: dealId, contact_id: buyerId, scheduled_at: at(int(3, 60)), status: "afgerond",
        feedback: pick(["Ruim en licht, past bij het budget.", "Mooie tuin, keuken aan de kleine kant.", "Prima staat van onderhoud, ligging is ideaal.", "Twijfel over de parkeermogelijkheden."]), rating: int(2, 5),
      }));
      if (stage === "bezichtiging") {
        const later = new Date(); later.setHours(Math.min(20, Math.max(later.getHours() + 1, 10)), 30, 0, 0);
        views.push({ deal_id: dealId, contact_id: buyerId, scheduled_at: later.toISOString(), status: "gepland", feedback: "", rating: 0 });
      }
      const { error: vErr } = await supabase.from("viewings").insert(views.map((v) => (v.status === "gepland" ? { ...v, feedback: null, rating: null } : v)));
      if (vErr) fail("insert viewings", vErr);
    }
    count++;
  }
  console.log(`Seeded ${count} fictional deals with contacts, documents and viewings.`);
}

async function main() {
  const ownerId = await ensureDemoUser();
  await wipe(ownerId);
  await seed(ownerId);
  console.log("Demo data ready.");
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); });
