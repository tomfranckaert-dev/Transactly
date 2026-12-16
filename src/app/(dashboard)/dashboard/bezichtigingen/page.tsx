"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface Viewing {
  id: string;
  deal_id: string;
  date: string;
  time: string | null;
  feedback: string | null;
  created_at: string;
  deal_address: string;
}

export default function BezichtigingenOverviewPage() {
  const router = useRouter();
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: items } = await supabase
      .from("bezichtigingen")
      .select("id, deal_id, date, time, feedback, created_at")
      .eq("owner_id", user.id)
      .order("date", { ascending: true });

    if (!items || items.length === 0) { setLoading(false); return; }

    const dealIds = Array.from(new Set(items.map((i) => i.deal_id)));
    const { data: deals } = await supabase.from("deals").select("id, address, title").in("id", dealIds);
    const dealMap = new Map((deals ?? []).map((d) => [d.id, d.address ?? d.title]));

    setViewings(items.map((item) => ({ ...item, deal_address: dealMap.get(item.deal_id) ?? "Onbekend" })));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const now = new Date();
  const upcoming = viewings.filter((v) => new Date(v.date) >= now);
  const past = viewings.filter((v) => new Date(v.date) < now);

  if (loading) return (
    <div className="flex-1 flex items-center justify-center bg-surface-sunken">
      <span className="text-[13px] text-ink-muted">Laden…</span>
    </div>
  );

  function ViewingCard({ v }: { v: Viewing }) {
    return (
      <div
        onClick={() => router.push(`/dashboard/${v.deal_id}`)}
        className="bg-surface border border-line rounded-lg py-[14px] px-[16px] cursor-pointer mb-[8px]"
        onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--line-strong)")}
        onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--line)")}
      >
        <div className="flex justify-between items-start">
          <div>
            <div className="text-[13px] font-semibold text-ink mb-[3px]">{v.deal_address}</div>
            <div className="text-[12px] text-ink-muted">
              {new Date(v.date).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              {v.time && <span className="ml-[6px]">om {v.time}</span>}
            </div>
            {v.feedback && <div className="text-[11px] text-ink-muted mt-[6px] italic">{v.feedback}</div>}
          </div>
          <span className="text-[11px] text-petrol font-medium whitespace-nowrap ml-[12px]">Open →</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="h-[56px] bg-surface border-b border-line flex items-center justify-between py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Bezichtigingen</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">Alle bezichtigingen over alle deals</span>
        </div>
        <span className="text-[13px] text-ink-muted">{upcoming.length} aankomend · {past.length} afgelopen</span>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px]">
        {viewings.length === 0 ? (
          <div className="bg-surface border border-line rounded-lg py-[64px] px-[24px] text-center">
            <div className="text-[32px] mb-[12px]"></div>
            <div className="text-[14px] font-semibold text-ink mb-[6px]">Nog geen bezichtigingen</div>
            <div className="text-[13px] text-ink-muted">Plan bezichtigingen vanuit een deal</div>
          </div>
        ) : (
          <>
            {upcoming.length > 0 && (
              <div className="mb-[20px]">
                <div className="text-[11px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Aankomend</div>
                {upcoming.map((v) => <ViewingCard key={v.id} v={v} />)}
              </div>
            )}
            {past.length > 0 && (
              <div>
                <div className="text-[11px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[10px]">Afgelopen</div>
                {past.map((v) => <ViewingCard key={v.id} v={v} />)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
