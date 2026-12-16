import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PipelinePage from "@/components/PipelinePage";
import type { DealWithContacts } from "@/types/database";
import { loadDashboardExtras } from "@/lib/dashboard-data";
import { applyFilters, parseFilters } from "@/lib/filters";
import { loadTeam } from "@/lib/team";

export default async function DashboardPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: deals } = await supabase
    .from("deals")
    .select(`*,
      buyer:contacts!deals_buyer_id_fkey(*),
      seller:contacts!deals_seller_id_fkey(*)
    `)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  const all = (deals ?? []) as DealWithContacts[];
  const filters = parseFilters(searchParams);
  // The stage is filtered inside the page so the stage tabs can show counts for the other filters.
  const base = applyFilters(all, { ...filters, fase: undefined });
  const [extras, team] = await Promise.all([loadDashboardExtras(supabase), loadTeam(supabase)]);
  const places = Array.from(new Set(all.map((d) => d.city).filter((c): c is string => !!c))).sort();
  return <PipelinePage deals={base} extras={extras} conditions={extras.conditions} lastActivity={extras.lastActivity} filters={filters} team={team} places={places} />;
}
