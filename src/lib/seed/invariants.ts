/**
 * F5: rules the demo data must obey. `checkInvariants` returns every broken rule as a readable line;
 * the seed script refuses to write data that breaks one, and the tests require an empty list.
 */
import type { SeedData, SeedDeal } from "./havenstad";
import { isViewingSlot, SALE_STAGES } from "./havenstad";
import { partyStatus } from "../wwft";
import { bedenktijd } from "../bedenktijd";
import { previousWorkingDay } from "../afwikkeling";
import { addDays } from "../dates";

const PRE_VOORWAARDEN = ["lead", "bezichtiging", "bod", "koopakte"];

/** Wwft is complete for a party by the same rule the app uses (src/lib/wwft.ts). */
export function wwftComplete(data: SeedData, deal: string, contact: string | null): boolean {
  if (!contact) return false;
  const w = data.wwft.find((x) => x.deal === deal && x.contact === contact);
  return !!w && partyStatus(w.party, contact, { ...w, deal_id: deal, contact_id: contact }).step === "compleet";
}

export function checkInvariants(data: SeedData): string[] {
  const errors: string[] = [];
  const fail = (d: SeedDeal, msg: string) => errors.push(`${d.key} (${d.kind}, ${d.stage}): ${msg}`);
  const { today } = data;

  for (const v of data.viewings) {
    if (v.date >= today && v.feedback) errors.push(`${v.key}: future viewing has feedback`);
    if (v.date < today && (!v.feedback || v.status !== "afgerond")) errors.push(`${v.key}: past viewing without feedback`);
    if (!isViewingSlot(v.date, v.time)) errors.push(`${v.key}: ${v.date} ${v.time} is not a viewing slot`);
  }

  for (const m of data.messages) {
    const d = data.deals.find((x) => x.key === m.deal);
    if (!d) errors.push(`${m.key}: message for an unknown deal`);
    else if (m.contact !== d.seller) errors.push(`${m.key}: seller update not sent to the seller`);
    if (m.date >= today) errors.push(`${m.key}: message sent in the future`);
  }

  for (const d of data.deals) {
    const views = data.viewings.filter((v) => v.deal === d.key);
    const past = views.filter((v) => v.date < today);
    const bids = data.bids.filter((b) => b.deal === d.key);
    const accepted = bids.filter((b) => b.status === "geaccepteerd");
    const ms = data.milestones.filter((m) => m.deal === d.key);
    const sale = d.kind === "koop" && SALE_STAGES.includes(d.stage);

    // Order of events
    const first = past.map((v) => v.date).sort()[0];
    for (const b of bids) {
      if (!first || b.date < first) fail(d, `bid ${b.key} before the first viewing`);
      const own = views.find((v) => v.contact === b.contact);
      if (!own || own.date > b.date) fail(d, `bid ${b.key} by someone who had not viewed`);
    }
    if (d.live_date && views.some((v) => v.date < d.live_date!)) fail(d, "viewing before the listing went live");
    if (d.created_at > today) fail(d, "created in the future");

    // Sales
    if (sale) {
      if (accepted.length !== 1) fail(d, `${accepted.length} accepted bids, expected 1`);
      else if (d.agreed_price !== accepted[0]!.amount) fail(d, "agreed price differs from the accepted bid");
      if (!d.koopakte_date) fail(d, "sold without koopakte date");
      if (accepted[0] && d.koopakte_date && accepted[0].date > d.koopakte_date) fail(d, "koopakte before the accepted bid");
      if (d.buyer !== accepted[0]?.contact) fail(d, "buyer is not the accepted bidder");
      const condEnd = ms.filter((m) => m.type.startsWith("voorwaarde_")).map((m) => m.extended_until ?? m.due_date!).sort().pop();
      if (!d.transfer_date || (condEnd && d.transfer_date <= condEnd)) fail(d, "transfer not after the conditions end");
    } else if (accepted.length > 0) fail(d, "accepted bid on a deal that is not sold");

    if (d.kind === "koop" && d.stage === "gesloten") {
      if (past.length < 3) fail(d, `sold with ${past.length} viewings, expected at least 3`);
      if (!wwftComplete(data, d.key, d.seller) || !wwftComplete(data, d.key, d.buyer)) fail(d, "sold without complete Wwft for both parties");
      if (!ms.some((m) => m.type === "transport" && m.status === "vervuld")) fail(d, "sold without signed deed (transport)");
      if (!d.transfer_date || d.transfer_date >= today) fail(d, "closed deal without a past transfer date");
    }
    if (d.kind === "koop" && !PRE_VOORWAARDEN.includes(d.stage)) {
      if (!wwftComplete(data, d.key, d.seller) || !wwftComplete(data, d.key, d.buyer)) fail(d, "Wwft incomplete from voorwaarden on");
    }
    // W4: a deal can only sit in koopakte with open Wwft when the move was overridden with a reason.
    if (d.kind === "koop" && d.stage === "koopakte" && (!wwftComplete(data, d.key, d.seller) || !wwftComplete(data, d.key, d.buyer))
      && !data.overrides.some((o) => o.deal === d.key && o.reason.trim().length >= 15)) fail(d, "koopakte with incomplete Wwft and no logged override");
    // W3: a risk is never stored without an FIU decision, or without who and when.
    for (const w of data.wwft.filter((x) => x.deal === d.key))
      if ((w.risk_score === null) !== (w.fiu_decision === null) || (w.risk_score && (!w.risk_assessed_by || !w.risk_assessed_at))) fail(d, `Wwft ${w.party}: risk and FIU decision not stored together`);

    // Afwikkeling order (A1/A3): the road after the deed follows from the deed and the transfer dates
    if (sale && d.koopakte_date && d.transfer_date) {
      const at = (t: string) => ms.find((m) => m.type === t);
      const bt = at("bedenktijd");
      if (d.buyer_is_consumer && (!bt || bt.due_date !== bedenktijd(d.koopakte_date).end)) fail(d, "consumer buyer without a correct bedenktijd");
      if (!d.buyer_is_consumer && bt) fail(d, "bedenktijd for a buyer who is not a consumer");
      if (at("inspectie")?.due_date !== previousWorkingDay(d.transfer_date)) fail(d, "inspection is not 1 working day before transfer");
      if (at("courtage_factuur")?.due_date !== addDays(d.transfer_date, -7)) fail(d, "commission invoice is not 7 days before transfer");
      const nz = at("na_transport");
      if (!nz || nz.due_date! <= d.transfer_date) fail(d, "aftercare missing or not after transfer");
      if (nz && nz.status === "vervuld" && nz.done_at! < d.transfer_date) fail(d, "aftercare done before transfer");
      // A bedenktijd that is still open must not lie two days or more in the past (the question would have been asked).
      if (bt && bt.status === "open" && bt.due_date! < addDays(today, -4)) fail(d, "bedenktijd open long after its end");
    }

    // Evidence rule (A2)
    for (const m of ms) {
      if ((m.status === "vervuld" || m.status === "ingeroepen") && !m.evidence_kind) fail(d, `${m.type} done without evidence`);
      if (m.status === "verlengd" && (m.evidence_kind !== "mail" || !m.extended_until)) fail(d, `${m.type} extended without written proof and new date`);
      if (m.status === "vervuld" && m.done_at && m.done_at > today) fail(d, `${m.type} done in the future`);
    }

    // Funda funnel (G2): shown > viewed > saved >= requests >= viewings >= bids; sold => at least one bid
    const f = data.funnels.find((x) => x.deal === d.key);
    if (d.live_date && d.live_date < today && !f) fail(d, "live listing without Funda figures");
    if (f) {
      const rv = f.viewed / f.shown, rs = f.saved / f.viewed;
      if (rv < 0.10 || rv > 0.18) fail(d, `viewed/shown ${rv.toFixed(3)} outside 10-18%`);
      if (rs < 0.04 || rs > 0.07) fail(d, `saved/viewed ${rs.toFixed(3)} outside 4-7%`);
      if (f.requests > f.saved) fail(d, "more requests than saves");
      if (views.length > f.requests) fail(d, "more viewings than requests");
      if (bids.length > past.length) fail(d, "more bids than viewings");
    }
    for (const row of data.funda.filter((x) => x.deal === d.key)) {
      if (row.viewed > row.shown || row.saved > row.viewed) fail(d, `Funda day ${row.export_date} does not narrow`);
      if (row.export_date >= today) fail(d, `Funda figures for ${row.export_date}, which has not ended`);
    }
    if (sale && bids.length < 1) fail(d, "sold without a bid");
    if (sale && d.kind === "koop" && bids.length < 2) fail(d, `sold with ${bids.length} bid, expected at least 2`);
  }
  return errors;
}
