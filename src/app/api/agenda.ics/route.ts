import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { loadPlanData, planOf } from "@/lib/agenda-store";
import { toIcs } from "@/lib/ical";
import { todayISO } from "@/lib/dates";

/**
 * B7: read-only iCal feed per agent: /api/agenda.ics?token=...
 * The token is random, shown once when created, and only its SHA-256 hash is stored (agents.ical_token_hash).
 * The feed carries what, where (property address) and when; nothing else.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (token.length < 32) return new Response("Not found", { status: 404 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const hash = createHash("sha256").update(token).digest("hex");
  const { data: agent } = await supabase.from("agents").select("id, email").eq("ical_token_hash", hash).maybeSingle();
  // The shared demo account has no feed: it would publish the demo data under a guessable-looking address.
  if (!agent || (process.env.DEMO_EMAIL && agent.email?.toLowerCase() === process.env.DEMO_EMAIL.toLowerCase())) return new Response("Not found", { status: 404 });
  const items = planOf(await loadPlanData(supabase, agent.id as string), todayISO()).filter((i) => i.date >= todayISO().slice(0, 8) + "01");
  return new Response(toIcs(items, new Date().toISOString()), {
    headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=300" },
  });
}
