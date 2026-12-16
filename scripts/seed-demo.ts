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
import { randomUUID } from "node:crypto";
import { generateHavenstad, type SeedData } from "../src/lib/seed/havenstad";
import { toRows } from "../src/lib/seed/rows";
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
    for (const table of ["wwft_entries", "marketing_costs", "viewings", "bids", "milestones", "funda_stats", "documents", "appointments"]) {
      const { error: e } = await supabase.from(table).delete().in("deal_id", dealIds);
      if (e) fail(`delete ${table}`, e);
    }
  }
  // Append-only log: the trigger lets the service role delete rows of the demo user only (migration 20261219).
  const { error: auditErr } = await supabase.from("wwft_audit").delete().eq("owner_id", ownerId);
  if (auditErr) fail("delete wwft_audit", auditErr);
  for (const table of ["messages", "deals", "contacts", "team_members"]) {
    const { error: e } = await supabase.from(table).delete().eq("owner_id", ownerId);
    if (e) fail(`delete ${table}`, e);
  }
  console.log(`Wiped demo data (${dealIds.length} deals).`);
}

// ---------- Seed ----------
/** Insert order respects foreign keys. Ids are fresh uuids per reset. */
const ORDER = ["team_members", "contacts", "deals", "messages", "documents", "viewings", "bids", "milestones", "wwft_entries", "wwft_audit", "funda_stats", "appointments"] as const;

async function seed(ownerId: string, data: SeedData): Promise<void> {
  const ids = new Map<string, string>();
  const tables = toRows(data, { ownerId, email: DEMO_EMAIL, idFor: (k) => ids.get(k) ?? (ids.set(k, randomUUID()), ids.get(k)!) });
  const { error: agentErr } = await supabase.from("agents").upsert(tables.agents[0]!, { onConflict: "id" });
  if (agentErr) fail("upsert demo agent", agentErr);
  for (const table of ORDER) {
    const rows = tables[table];
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from(table).insert(rows.slice(i, i + 500));
      if (error) fail(`insert ${table}`, error);
    }
  }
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
