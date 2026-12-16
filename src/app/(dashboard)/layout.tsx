import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Sidebar from "@/components/Sidebar";
import { DemoBanner, DemoProvider } from "@/components/DemoProvider";
import { isDemoUser } from "@/lib/demo";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: agent } = await supabase
    .from("agents")
    .select("name, office_name")
    .eq("id", user.id)
    .single();

  const isDemo = isDemoUser(user);

  return (
    <DemoProvider isDemo={isDemo}>
      <div className="flex h-[100dvh] overflow-hidden bg-surface-sunken">
        <Sidebar userEmail={user.email ?? ""} agentName={agent?.name ?? null} isDemo={isDemo} />
        {/* Mobile: room for the fixed top bar (56px) and bottom tab bar (56px). */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden pt-14 pb-[calc(56px+env(safe-area-inset-bottom))] md:pt-0 md:pb-0">
          {isDemo && <DemoBanner />}
          {children}
        </div>
      </div>
    </DemoProvider>
  );
}
