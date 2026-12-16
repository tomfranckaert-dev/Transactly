import type { SupabaseClient } from "@supabase/supabase-js";

export interface TeamOption { id: string; name: string; role: "makelaar" | "assistent" }

/** The office team. Empty (no error) while migration 20261218 is not applied: the filters then hide the makelaar choice. */
export async function loadTeam(supabase: SupabaseClient): Promise<TeamOption[]> {
  const { data, error } = await supabase.from("team_members").select("id, name, role").order("name");
  return error ? [] : ((data ?? []) as TeamOption[]);
}
