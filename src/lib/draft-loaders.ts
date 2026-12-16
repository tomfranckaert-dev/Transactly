/** Loads the deal context that message drafts need (address, contacts, agent name). Client side. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DraftContext } from "./drafts";

export interface DealPeople {
  address: string;
  agentName: string;
  transferDate: string | null;
  buyer: { name: string; email: string | null; phone: string | null; id: string } | null;
  seller: { name: string; email: string | null; phone: string | null; id: string } | null;
}

export async function loadDealPeople(supabase: SupabaseClient, dealId: string): Promise<DealPeople | null> {
  const { data } = await supabase
    .from("deals")
    .select("address, title, city, transfer_date, buyer:contacts!deals_buyer_id_fkey(id,name,email,phone), seller:contacts!deals_seller_id_fkey(id,name,email,phone)")
    .eq("id", dealId)
    .single();
  if (!data) return null;
  const d = data as unknown as { address: string | null; title: string | null; city: string | null; transfer_date: string | null; buyer: DealPeople["buyer"]; seller: DealPeople["seller"] };
  const { data: { user } } = await supabase.auth.getUser();
  return {
    address: [d.address ?? d.title, d.city].filter(Boolean).join(", "),
    agentName: (user?.email ?? "uw makelaar").split("@")[0] ?? "uw makelaar",
    transferDate: d.transfer_date,
    buyer: d.buyer, seller: d.seller,
  };
}

export const ctxFor = (p: DealPeople, who: "buyer" | "seller"): DraftContext | null => {
  const c = who === "buyer" ? p.buyer : p.seller;
  return c ? { recipient: who, recipientName: c.name, address: p.address, agentName: p.agentName, transferDate: p.transferDate } : null;
};
