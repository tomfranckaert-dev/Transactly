import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { bedenktijdAction, bedenktijdMessages, bedenktijdState } from "@/lib/afwikkeling";
import { localParts } from "@/lib/agenda";
import { messageDay } from "@/lib/bedenktijd";
import type { Milestone } from "@/types/database";

/**
 * A4: "bedenktijd verstreken". Called by Vercel Cron several times around 08:30 and 09:00 Amsterdam time
 * (UTC schedule, so winter and summer time both get a run). All decisions are in bedenktijdAction (pure, tested);
 * this route only loads the data and does what it says. It is idempotent: state lives in deal_events.
 *
 * Safety: the question to the agent is recorded as an event (the agent sees it on Overzicht and in the deal).
 * Real e-mail to buyer and seller only goes out when BEDENKTIJD_SEND=on is set; without it the route only
 * records what it would have sent. The shared demo account is skipped: demo never sends.
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("Unauthorized", { status: 401 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const live = process.env.BEDENKTIJD_SEND === "on";
  const resend = live ? new Resend(process.env.RESEND_API_KEY) : null;
  const now = localParts(new Date().toISOString());
  const out: { deal: string; action: string; sent?: boolean }[] = [];

  const { data: agents } = await supabase.from("agents").select("id, name, email, bedenktijd_auto_send, bedenktijd_templates");
  for (const agent of agents ?? []) {
    if (process.env.DEMO_EMAIL && agent.email?.toLowerCase() === process.env.DEMO_EMAIL.toLowerCase()) continue;
    const { data: deals } = await supabase.from("deals")
      .select("id, address, title, stage, koopakte_date, transfer_date, notary_name, buyer_is_consumer, seller:contacts!deals_seller_id_fkey(name, email), buyer:contacts!deals_buyer_id_fkey(name, email)")
      .eq("owner_id", agent.id).in("stage", ["koopakte", "voorwaarden", "financiering", "overdracht"]);
    for (const deal of (deals ?? []) as unknown as { id: string; address: string | null; title: string | null; transfer_date: string | null; notary_name: string | null; buyer_is_consumer: boolean | null; seller: { name: string | null; email: string | null } | null; buyer: { name: string | null; email: string | null } | null }[]) {
      if (deal.buyer_is_consumer === false) continue;
      const { data: ms } = await supabase.from("milestones").select("*").eq("deal_id", deal.id);
      const milestones = (ms ?? []) as Milestone[];
      const bt = milestones.find((m) => m.type === "bedenktijd");
      if (!bt?.due_date || bt.status === "vervuld" || bt.status === "ingeroepen" || bt.status === "nvt") continue;
      const { data: ev } = await supabase.from("deal_events").select("kind, created_at").eq("deal_id", deal.id);
      const state = bedenktijdState((ev ?? []).map((e) => ({ kind: e.kind as string, at: e.created_at as string })));
      const action = bedenktijdAction({ end: bt.due_date, localDate: now.date, localTime: now.time, state, autoSend: agent.bedenktijd_auto_send === true });
      if (action === "wacht" || action === "niets") continue;
      const address = deal.address ?? deal.title ?? "de woning";

      if (action === "vraag") {
        await supabase.from("deal_events").insert({ deal_id: deal.id, owner_id: agent.id, kind: "bedenktijd_gevraagd", detail: { vraag: `Is er een ontbinding binnengekomen voor ${address}?` }, actor_name: "Transactly" });
        out.push({ deal: deal.id, action });
        continue;
      }

      // verstuur: only the conditions that are still open go into the message.
      const open = milestones.filter((m) => (m.type.startsWith("voorwaarde_") || m.type === "waarborgsom" || m.type === "bankgarantie") && (m.status === "open" || m.status === "verlengd") && (m.extended_until ?? m.due_date))
        .map((m) => ({
          type: m.type, date: (m.extended_until ?? m.due_date)!,
          label: m.type === "voorwaarde_financiering" ? "Financieringsvoorbehoud" : m.type === "voorwaarde_bouwkundige_keuring" ? "Bouwkundige keuring" : m.type === "voorwaarde_nhg" ? "NHG-voorbehoud"
            : m.type === "voorwaarde_overig" ? (m.label ?? "Overige voorwaarde") : `Waarborgsom of bankgarantie${deal.notary_name ? ` bij ${deal.notary_name}` : ""}`,
        }));
      const msgs = bedenktijdMessages({
        buyerName: deal.buyer?.name ?? "", sellerName: deal.seller?.name ?? "", address, agentName: agent.name ?? "Uw makelaar", notary: deal.notary_name,
        transferDate: deal.transfer_date, end: bt.due_date, sendDate: messageDay(bt.due_date), open,
      }, (agent.bedenktijd_templates as { buyer?: string; seller?: string } | null) ?? {});
      let sent = false;
      if (resend) {
        for (const [who, c] of [["buyer", deal.buyer], ["seller", deal.seller]] as const) {
          if (!c?.email) continue;
          const body = msgs[who].body;
          const { error } = await resend.emails.send({ from: "Transactly <noreply@transactly.nl>", to: c.email, subject: msgs[who].subject, html: `<p style="white-space:pre-wrap">${body.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` });
          if (!error) sent = true;
        }
      }
      await supabase.from("deal_events").insert({ deal_id: deal.id, owner_id: agent.id, kind: "bedenktijd_verzonden", detail: { verstuurd: sent, droog: !live }, actor_name: "Transactly" });
      out.push({ deal: deal.id, action, sent });
    }
  }
  return Response.json({ at: `${now.date} ${now.time}`, live, handled: out });
}
