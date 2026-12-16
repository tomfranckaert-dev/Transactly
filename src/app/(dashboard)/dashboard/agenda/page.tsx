"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface AgendaItem {
  id: string;
  date: Date;
  type: "bezichtiging" | "overdracht" | "deadline";
  label: string;
  dealAddress: string;
  dealId: string;
}

function groupLabel(date: Date): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.floor((d.getTime() - today.getTime()) / 86400000);
  if (diff < 0) return "Verlopen";
  if (diff === 0) return "Vandaag";
  if (diff <= 7) return "Deze week";
  if (diff <= 14) return "Volgende week";
  return "Later";
}

const GROUP_ORDER = ["Vandaag", "Deze week", "Volgende week", "Later", "Verlopen"];

const TYPE_STYLE: Record<string, { icon: string; bg: string; color: string; border: string }> = {
  bezichtiging: { icon: "", bg: "var(--petrol-tint)", color: "var(--petrol)", border: "var(--line)" },
  overdracht:   { icon: "", bg: "var(--done-tint)", color: "var(--done)", border: "var(--line)" },
  deadline:     { icon: "", bg: "var(--deadline-tint)", color: "var(--deadline)", border: "var(--line)" },
};

export default function AgendaPage() {
  const router = useRouter();
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const all: AgendaItem[] = [];

    const [dealsRes, bezRes] = await Promise.all([
      supabase.from("deals").select("id, address, title, transfer_date").eq("owner_id", user.id).not("transfer_date", "is", null),
      supabase.from("bezichtigingen").select("id, deal_id, date, time").eq("owner_id", user.id),
    ]);

    const dealMap = new Map<string, string>();

    for (const deal of dealsRes.data ?? []) {
      dealMap.set(deal.id, deal.address ?? deal.title);
      if (deal.transfer_date) {
        all.push({ id: `overdracht-${deal.id}`, date: new Date(deal.transfer_date), type: "overdracht", label: "Overdrachtsdatum", dealAddress: deal.address ?? deal.title, dealId: deal.id });
      }
    }

    for (const b of bezRes.data ?? []) {
      const address = dealMap.get(b.deal_id) ?? "Onbekend adres";
      const dateStr = b.time ? `${b.date}T${b.time}` : b.date;
      all.push({ id: b.id, date: new Date(dateStr), type: "bezichtiging", label: `Bezichtiging${b.time ? ` om ${b.time}` : ""}`, dealAddress: address, dealId: b.deal_id });
    }

    all.sort((a, b) => a.date.getTime() - b.date.getTime());
    setItems(all);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const grouped = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const g = groupLabel(item.date);
    if (!grouped.has(g)) grouped.set(g, []);
    grouped.get(g)!.push(item);
  }

  const totalUpcoming = items.filter((i) => i.date >= new Date()).length;

  if (loading) return (
    <div className="flex-1 flex items-center justify-center bg-surface-sunken">
      <span className="text-[13px] text-ink-muted">Laden…</span>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="h-[56px] bg-surface border-b border-line flex items-center justify-between py-0 px-[24px] shrink-0">
        <div>
          <span className="text-[20px] font-bold text-ink tracking-[-0.5px]">Agenda</span>
          <span className="text-[13px] text-ink-muted ml-[12px]">Aankomende events over alle deals</span>
        </div>
        <span className="text-[13px] text-ink-muted">{totalUpcoming} aankomend</span>
      </div>

      <div className="flex-1 overflow-y-auto bg-surface-sunken py-[20px] px-[24px] flex flex-col gap-[20px]">
        {items.length === 0 ? (
          <div className="bg-surface border border-line rounded-lg py-[64px] px-[24px] text-center">
            <div className="text-[32px] mb-[12px]"></div>
            <div className="text-[14px] font-semibold text-ink mb-[6px]">Geen aankomende events</div>
            <div className="text-[13px] text-ink-muted">Plan bezichtigingen of stel overdrachtsdatums in vanuit een deal</div>
          </div>
        ) : GROUP_ORDER.filter((g) => grouped.has(g)).map((groupName) => (
          <div key={groupName}>
            <div className="text-[11px] font-bold text-ink-muted uppercase tracking-[0.8px] mb-[8px]">{groupName}</div>
            <div className="flex flex-col gap-[8px]">
              {grouped.get(groupName)!.map((item) => {
                const style = TYPE_STYLE[item.type];
                return (
                  <div
                    key={item.id}
                    onClick={() => router.push(`/dashboard/${item.dealId}`)}
                    className="bg-surface border border-line rounded-lg py-[14px] px-[16px] flex items-center gap-[14px] cursor-pointer"
                    onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--line-strong)")}
                    onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--line)")}
                  >
                    <div className="w-[36px] h-[36px] rounded-lg flex items-center justify-center text-[16px] shrink-0" style={{ background: style.bg, border: `1px solid ${style.border}` }}>
                      {style.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-semibold text-ink mb-[2px]">{item.label}</div>
                      <div className="text-[11px] text-ink-muted whitespace-nowrap overflow-hidden text-ellipsis">{item.dealAddress}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[12px] font-semibold" style={{ color: style.color }}>
                        {item.date.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}
                      </div>
                      {item.date.getHours() + item.date.getMinutes() > 0 && (
                        <div className="text-[11px] text-ink-muted">{item.date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
