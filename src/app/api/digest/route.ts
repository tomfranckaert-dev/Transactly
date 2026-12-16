import { loadConditions } from "@/lib/condition-store";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { COURTAGE_RATE } from "@/lib/metrics";
import { deadlineItems, digestReminders } from "@/lib/deadlines";
import { todayISO } from "@/lib/dates";
import type { Condition, Deal } from "@/types/database";

// Vercel cron calls this route with GET; keep POST for manual triggers.
export async function GET(req: Request) {
  return POST(req);
}

export async function POST(req: Request) {
  // Cron secret guard
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const resend = new Resend(process.env.RESEND_API_KEY);

  // 1. Fetch all agents
  const { data: agents, error: agentsError } = await supabase
    .from("agents")
    .select("id, name, email");

  if (agentsError || !agents?.length) {
    return Response.json({ error: agentsError?.message ?? "No agents" }, { status: 500 });
  }

  const results: { agent: string; status: string }[] = [];

  for (const agent of agents) {
    if (!agent.email) continue;
    if (process.env.DEMO_EMAIL && agent.email.toLowerCase() === process.env.DEMO_EMAIL.toLowerCase()) continue; // the shared demo account never gets real email

    try {
      // 2. Fetch data for this agent
      const { data: deals } = await supabase
        .from("deals")
        .select("id, address, agreed_price, stage, transfer_date, koopakte_date, waarborgsom_deadline, waarborgsom_received, notary_date")
        .eq("owner_id", agent.id)
        .neq("stage", "gesloten");

      const dealIds = (deals ?? []).map((d) => d.id);

      const [conditionsRes, viewingsRes, messagesRes] = await Promise.all([
        dealIds.length > 0
          ? loadConditions(supabase, { dealIds, openOnly: true }).catch(() => [] as Condition[])
          : Promise.resolve([] as Condition[]),
        dealIds.length > 0
          ? supabase.from("viewings").select("id, scheduled_at").in("deal_id", dealIds)
          : Promise.resolve({ data: [] }),
        dealIds.length > 0
          ? supabase.from("messages").select("id, status").in("deal_id", dealIds).eq("status", "concept")
          : Promise.resolve({ data: [] }),
      ]);

      const conditions = conditionsRes;
      const viewings = (viewingsRes.data ?? []) as { id: string; scheduled_at: string }[];
      const pending = (messagesRes.data ?? []) as { id: string; status: string }[];

      // 3. Calculations
      // Reminders at 5, 2 and 1 working days ahead (and when late), from the same deadline logic as the dashboard.
      const reminders = digestReminders(deadlineItems((deals ?? []) as unknown as Deal[], conditions, todayISO()));
      const urgent = reminders;

      const today = new Date().toDateString();
      const todayViewings = viewings.filter(
        (v) => new Date(v.scheduled_at).toDateString() === today
      );

      const courtage = (deals ?? []).reduce(
        (s, d) => s + ((d.agreed_price ?? 0) * COURTAGE_RATE),
        0
      );

      // 4. Email
      const h = new Date().getHours();
      const greeting = h < 12 ? "Goedemorgen" : h < 18 ? "Goedemiddag" : "Goedenavond";
      const agentName = agent.name || "Makelaar";
      const dealCount = (deals ?? []).length;

      const dateStr = new Date().toLocaleDateString("nl-NL", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
      });

      const urgentBlock = urgent.length > 0
        ? `<div style="background:#fdecea;border:1px solid #f7c1c1;border-radius:12px;padding:16px;margin-bottom:16px;">
            <div style="font-size:10px;font-weight:700;color:#b42318;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:12px;">
              DEADLINES — ${urgent.length} herinnering(en)
            </div>
            ${urgent.slice(0, 5).map((c) => {
              const when = c.workingDaysLeft < 0 ? "te laat" : c.workingDaysLeft === 0 ? "vandaag" : `over ${c.workingDaysLeft} werkdag${c.workingDaysLeft === 1 ? "" : "en"}`;
              return `<div style="padding:8px 0;border-bottom:1px solid #e3e8eb;font-size:13px;color:#111418;">
                ${c.label}<span style="color:#b42318;font-weight:600;"> — ${when} (${c.date})</span>
              </div>`;
            }).join("")}
            <a href="https://transactly.nl/dashboard" style="display:inline-block;margin-top:12px;background:#b42318;color:white;padding:8px 16px;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none;">
              Bekijk urgente acties →
            </a>
          </div>`
        : `<div style="background:#e3e8eb;border:1px solid #e3e8eb;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;color:#1e7a46;font-weight:600;">
            Geen urgente acties vandaag
          </div>`;

      const agendaBlock = `
        <div style="background:#e3e8eb;border:1px solid #e3e8eb;border-radius:12px;padding:16px;margin-bottom:16px;">
          <div style="font-size:10px;font-weight:700;color:#c9d1d6;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:12px;">
            AGENDA VANDAAG
          </div>
          ${todayViewings.length > 0
            ? todayViewings.map((v) => `
                <div style="padding:8px 0;border-bottom:1px solid #e3e8eb;font-size:13px;color:#c9d1d6;">
                  ${new Date(v.scheduled_at).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })} — Bezichtiging
                </div>`).join("")
            : `<div style="font-size:13px;color:#5b6670;">Geen afspraken vandaag</div>`
          }
        </div>`;

      const financiaalBlock = `
        <div style="background:#e3e8eb;border:1px solid #e3e8eb;border-radius:12px;padding:16px;margin-bottom:16px;">
          <div style="font-size:10px;font-weight:700;color:#c9d1d6;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:12px;">
            FINANCIEEL OVERZICHT
          </div>
          <div style="display:flex;gap:16px;">
            <div>
              <div style="font-size:11px;color:#c9d1d6;">Verwachte courtage</div>
              <div style="font-size:20px;font-weight:700;color:#1e7a46;">€ ${Math.round(courtage).toLocaleString("nl-NL")}</div>
            </div>
            <div>
              <div style="font-size:11px;color:#5b6670;">Actieve deals</div>
              <div style="font-size:20px;font-weight:700;color:#0e5e6f;">${dealCount}</div>
            </div>
          </div>
        </div>`;

      const berichtenBlock = pending.length > 0
        ? `<div style="background:#e3e8eb;border:1px solid #e3e8eb;border-radius:12px;padding:16px;margin-bottom:16px;">
            <div style="font-size:10px;font-weight:700;color:#c9d1d6;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:8px;">
              BERICHTEN
            </div>
            <div style="font-size:13px;color:#c9d1d6;">${pending.length} bericht(en) wachten op goedkeuring</div>
            <a href="https://transactly.nl/dashboard/whatsapp" style="display:inline-block;margin-top:10px;background:#0e5e6f;color:white;padding:8px 16px;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none;">
              Berichten goedkeuren →
            </a>
          </div>`
        : "";

      const html = `
        <div style="font-family:Inter Tight,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#e3e8eb;padding:24px;">
          <div style="background:#e3e8eb;border-radius:12px;padding:24px;border:1px solid #e3e8eb;margin-bottom:16px;">
            <img src="https://transactly.nl/logo.png" width="40" style="margin-bottom:16px;display:block;" />
            <h1 style="font-size:22px;font-weight:700;color:#c9d1d6;margin:0 0 4px;">${greeting}, ${agentName} </h1>
            <p style="font-size:13px;color:#5b6670;margin:0;">${dateStr}</p>
          </div>
          ${urgentBlock}
          ${agendaBlock}
          ${financiaalBlock}
          ${berichtenBlock}
          <div style="text-align:center;font-size:11px;color:#5b6670;margin-top:16px;">
            <a href="https://transactly.nl/dashboard" style="color:#0e5e6f;text-decoration:none;font-weight:600;">Open Transactly →</a>
            <br/>
            <span style="margin-top:6px;display:block;">© Transactly.nl · Je ontvangt dit elke ochtend om 07:00</span>
          </div>
        </div>`;

      const subject = `${greeting}, ${agentName} — ${urgent.length > 0 ? `${urgent.length} urgente acties` : "Jouw dag in één oogopslag"} | Transactly`;

      const { error: sendError } = await resend.emails.send({
        from: "Transactly <dag@transactly.nl>",
        to: agent.email,
        subject,
        html,
      });

      results.push({ agent: agent.email, status: sendError ? `error: ${sendError.message}` : "sent" });
    } catch (err) {
      results.push({ agent: agent.email, status: `exception: ${String(err)}` });
    }
  }

  return Response.json({ results });
}
