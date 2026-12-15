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
// One fictional region: the Utrecht area. Streets, house numbers and people are invented.
const CITIES = [
  { name: "Utrecht", postcode: "3511", lat: 52.0907, lng: 5.1214 }, { name: "Nieuwegein", postcode: "3431", lat: 52.0290, lng: 5.0800 },
  { name: "Zeist", postcode: "3701", lat: 52.0890, lng: 5.2330 }, { name: "Houten", postcode: "3991", lat: 52.0280, lng: 5.1680 },
  { name: "IJsselstein", postcode: "3401", lat: 52.0200, lng: 5.0430 }, { name: "De Bilt", postcode: "3731", lat: 52.1110, lng: 5.1800 },
];
// Realistic floor area and price per m2 (area of the Utrecht region, assumption for demo purposes only).
const TYPE_SPEC: Record<string, { m2: [number, number]; ppm2: [number, number] }> = {
  appartement: { m2: [55, 95], ppm2: [4300, 5400] }, bovenwoning: { m2: [70, 100], ppm2: [4000, 4900] },
  tussenwoning: { m2: [100, 130], ppm2: [3900, 4700] }, hoekwoning: { m2: [110, 140], ppm2: [3900, 4700] },
  eengezinswoning: { m2: [105, 145], ppm2: [3800, 4600] }, "twee-onder-een-kapwoning": { m2: [130, 170], ppm2: [4100, 5000] },
  "vrijstaande woning": { m2: [160, 230], ppm2: [4400, 5600] },
};
const TYPES = Object.keys(TYPE_SPEC);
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
    for (const table of ["wwft_entries", "marketing_costs", "viewings", "conditions"]) {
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
  const seen: Record<string, number> = {};
  let todaySlot = 0;
  const TODAY_SLOTS: [number, number][] = [[10, 0], [11, 30], [14, 0], [16, 30], [17, 45]];
  for (const stage of STAGE_PLAN) {
    const nth = (seen[stage] = (seen[stage] ?? 0) + 1) - 1; // 0-based index within the stage
    const idx = STAGE_ORDER.indexOf(stage);
    const city = pick(CITIES);
    const street = pick(STREETS);
    const number = int(1, 120);
    const type = pick(TYPES);
    const spec = TYPE_SPEC[type]!;
    const surface = int(spec.m2[0], spec.m2[1]);
    const asking = Math.round((surface * int(spec.ppm2[0], spec.ppm2[1])) / 5000) * 5000;
    const agreed = idx >= STAGE_ORDER.indexOf("bod") ? Math.round((asking * (0.95 + rnd() * 0.07)) / 1000) * 1000 : null;
    // Closed deals sit in the past (spread over ~11 months) so statistics have history; open deals are recent.
    const createdDaysAgo = stage === "gesloten" ? int(60, 330) : int(2, 120);
    const transfer = stage === "gesloten" ? daysFromToday(-int(5, createdDaysAgo - 20)) : stage === "overdracht" ? daysFromToday(int(3, 30)) : idx >= STAGE_ORDER.indexOf("voorwaarden") ? daysFromToday(int(30, 90)) : null;

    // Deadline demo: dates are relative to today so the deadline features always show something (some within 7 days).
    const koopakteDaysAgo = stage === "koopakte" ? nth : stage === "voorwaarden" ? 8 + nth * 3 : stage === "financiering" ? 22 + nth * 2 : stage === "overdracht" ? 40 + nth * 3 : null;
    const koopakteDate = koopakteDaysAgo != null ? isoDate(daysFromToday(-koopakteDaysAgo)) : null;
    const notaryDate = stage === "overdracht" ? isoDate(daysFromToday(4 + nth * 6)) : stage === "financiering" ? isoDate(daysFromToday(20 + nth * 5)) : null;
    const transferOverride = stage === "overdracht" ? isoDate(daysFromToday(6 + nth * 7)) : stage === "financiering" ? isoDate(daysFromToday(27 + nth * 5)) : null;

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
      property_type: type, stage, asking_price: asking, agreed_price: agreed, surface, rooms: Math.max(2, Math.min(7, Math.round(surface / 28))),
      seller_id: seller!.id, buyer_id: buyerId, notary_name: idx >= STAGE_ORDER.indexOf("koopakte") ? pick(NOTARIES) : null,
      transfer_date: transferOverride ?? (transfer ? isoDate(transfer) : null), notes: null,
      koopakte_date: koopakteDate, notary_date: notaryDate, waarborgsom_received: idx >= STAGE_ORDER.indexOf("financiering") && stage !== "gesloten" ? true : stage === "gesloten",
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

    // Conditions (voorwaarden) with deadlines spread over the next three weeks.
    const OPEN_DEADLINES: Record<string, number[][]> = {
      koopakte: [[14, 18, 21], [15, 16, 20], [17, 19, 21]],
      voorwaarden: [[2, 9, 15], [5, 12, 19], [7, 14, 21]],
      financiering: [[6], [12]],
    };
    if (koopakteDate && stage !== "overdracht" && stage !== "gesloten") {
      const days = OPEN_DEADLINES[stage]?.[nth] ?? [14];
      const types = ["financiering", "bouwkundige_keuring", "nhg"];
      const conds = days.map((d, k) => ({ deal_id: dealId, owner_id: ownerId, type: stage === "financiering" ? "financiering" : types[k % 3]!, deadline: isoDate(daysFromToday(d)), status: "open" }));
      if (stage === "voorwaarden" && nth === 2) conds.push({ deal_id: dealId, owner_id: ownerId, type: "nhg", deadline: isoDate(daysFromToday(3)), status: "vervuld" });
      const { error: cErr } = await supabase.from("conditions").insert(conds);
      if (cErr) fail("insert conditions", cErr);
    } else if (koopakteDate) {
      const { error: cErr } = await supabase.from("conditions").insert([{ deal_id: dealId, owner_id: ownerId, type: "financiering", deadline: koopakteDate, status: "vervuld" }, { deal_id: dealId, owner_id: ownerId, type: "bouwkundige_keuring", deadline: koopakteDate, status: "vervuld" }]);
      if (cErr) fail("insert conditions", cErr);
    }

    // Viewings with feedback for deals past the lead stage. Deals in the "bezichtiging" stage also get
    // one viewing later today, so the "today" panel on the pipeline page is never empty.
    if (idx >= 1) {
      const at = (daysAgo: number) => { const d = daysFromToday(-daysAgo); d.setHours(int(9, 17), pick([0, 30]), 0, 0); return d.toISOString(); };
      const views = Array.from({ length: int(1, 3) }, () => ({
        deal_id: dealId, contact_id: buyerId, scheduled_at: at(int(3, 60)), status: "afgerond",
        feedback: pick(["Ruim en licht, past bij het budget.", "Mooie tuin, keuken aan de kleine kant.", "Prima staat van onderhoud, ligging is ideaal.", "Twijfel over de parkeermogelijkheden."]), rating: int(2, 5),
      }));
      if (stage === "bezichtiging") {
        // Fixed, spread-out times (not "one hour from now") so the agenda looks like a real day.
        const [h, m] = TODAY_SLOTS[todaySlot++ % TODAY_SLOTS.length]!;
        const later = new Date(); later.setHours(h, m, 0, 0);
        views.push({ deal_id: dealId, contact_id: buyerId, scheduled_at: later.toISOString(), status: "gepland", feedback: "", rating: 0 });
      }
      const { error: vErr } = await supabase.from("viewings").insert(views.map((v) => (v.status === "gepland" ? { ...v, feedback: null, rating: null } : v)));
      if (vErr) fail("insert viewings", vErr);
    }
    count++;
  }
  console.log(`Seeded ${count} fictional deals with contacts, documents, conditions and viewings.`);
}

async function main() {
  const ownerId = await ensureDemoUser();
  await wipe(ownerId);
  await seed(ownerId);
  console.log("Demo data ready.");
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); });
