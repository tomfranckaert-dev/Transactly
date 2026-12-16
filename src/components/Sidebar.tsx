"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Menu, MoreHorizontal, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isBlockedForDemo } from "@/lib/demo";
import { cx } from "@/lib/format";
import { Chip } from "@/components/ui/Chip";
import { NAV_ITEMS, isActive, pageTitle, type NavItem } from "./nav";

type Props = { userEmail: string; agentName?: string | null; isDemo?: boolean };

function usePendingAndRole() {
  const [pendingCount, setPendingCount] = useState(0);
  const [role, setRole] = useState<string>("Makelaar");
  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [{ count }, { data: agent }] = await Promise.all([
        supabase.from("messages").select("*", { count: "exact", head: true }).eq("status", "concept"),
        supabase.from("agents").select("role").eq("id", user.id).single(),
      ]);
      setPendingCount(count ?? 0);
      if (agent?.role) setRole(agent.role.charAt(0).toUpperCase() + agent.role.slice(1));
    }
    load();
  }, []);
  return { pendingCount, role };
}

async function signOut() {
  const supabase = createClient();
  await supabase.auth.signOut();
  window.location.href = "/login";
}

function Wordmark({ isDemo }: { isDemo: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <Link href="/dashboard/overzicht" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
        Transactly
      </Link>
      {isDemo && <Chip kind="info" title="Alle gegevens zijn fictief en worden elke nacht gereset.">Demo</Chip>}
    </span>
  );
}

function NavLinks({ items, pathname, pendingCount, onNavigate }: { items: NavItem[]; pathname: string; pendingCount: number; onNavigate?: () => void }) {
  return (
    <>
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.id}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex min-h-[36px] items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium max-md:min-h-[44px] max-md:text-[15px]",
              active ? "bg-petrol-tint text-petrol" : "text-ink-muted hover:bg-surface-sunken hover:text-ink",
            )}
          >
            <Icon size={20} strokeWidth={1.5} className="shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.badge && pendingCount > 0 && (
              <span className="num rounded-sm bg-petrol px-1.5 text-[11px] leading-[18px] text-on-petrol" title="Concepten wachten op versturen">
                {pendingCount > 9 ? "9+" : pendingCount}
              </span>
            )}
          </Link>
        );
      })}
    </>
  );
}

function UserCard({ name, email, role, showEmail }: { name: string; email: string; role: string; showEmail: boolean }) {
  return (
    <div className="flex items-center gap-2.5 rounded-md px-2.5 py-2">
      <div className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md bg-surface-sunken text-xs font-semibold text-ink">
        {name.charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold text-ink">{name}</div>
        <div className="truncate text-[11px] text-ink-muted">{showEmail ? email : role}</div>
      </div>
      <button onClick={signOut} title="Uitloggen" aria-label="Uitloggen" className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-sunken hover:text-ink">
        <LogOut size={16} strokeWidth={1.5} />
      </button>
    </div>
  );
}

/** Desktop sidebar (768px and up) plus the mobile top bar, nav sheet and bottom tab bar. */
export default function Sidebar({ userEmail, agentName, isDemo = false }: Props) {
  const pathname = usePathname();
  const { pendingCount, role } = usePendingAndRole();
  const [sheetOpen, setSheetOpen] = useState(false);
  const items = NAV_ITEMS.filter((item) => !(isDemo && isBlockedForDemo(item.href)));
  const displayName = agentName || userEmail || "–";

  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  // A closed sheet is out of the tab order and hidden from screen readers.
  useEffect(() => {
    sheetRef.current?.toggleAttribute("inert", !sheetOpen);
  }, [sheetOpen]);

  // Close on navigation.
  useEffect(() => setSheetOpen(false), [pathname]);

  // Close with Escape, lock page scroll and move focus into the sheet while it is open.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheetOpen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [sheetOpen]);

  const tabs = ["overzicht", "pipeline", "agenda"].map((id) => items.find((i) => i.id === id)!).filter(Boolean);
  const moreActive = !tabs.some((t) => isActive(pathname, t)) && !pathname.match(/^\/dashboard\/[0-9a-f-]{36}/);

  return (
    <>
      {/* Desktop */}
      <aside className="sticky top-0 hidden h-screen w-[220px] min-w-[220px] flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <Wordmark isDemo={isDemo} />
        </div>
        <nav aria-label="Hoofdmenu" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3">
          <NavLinks items={items} pathname={pathname} pendingCount={pendingCount} />
        </nav>
        <div className="border-t border-line px-2 py-2">
          <UserCard name={displayName} email={userEmail} role={role} showEmail={!!agentName} />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface px-3 md:hidden">
        <Wordmark isDemo={isDemo} />
        <span className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-ink">{pageTitle(pathname)}</span>
        <button
          type="button"
          onClick={() => setSheetOpen((o) => !o)}
          aria-label={sheetOpen ? "Sluit menu" : "Open menu"}
          aria-expanded={sheetOpen}
          className="flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface-sunken"
        >
          <Menu size={20} strokeWidth={1.5} />
        </button>
      </header>

      {/* Mobile nav sheet: tap the backdrop, the close button or press Escape to dismiss. */}
      <div
        ref={sheetRef}
        className={cx("fixed inset-0 z-50 md:hidden", sheetOpen ? "pointer-events-auto" : "pointer-events-none")}
        aria-hidden={!sheetOpen}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label="Sluit menu"
          onClick={() => setSheetOpen(false)}
          className={cx("absolute inset-0 h-full w-full bg-[rgb(17_20_24/0.4)] transition-opacity duration-200", sheetOpen ? "opacity-100" : "opacity-0")}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className={cx(
            "absolute inset-y-0 left-0 flex w-[85%] max-w-[320px] flex-col border-r border-line bg-surface transition-transform duration-200",
            sheetOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-3">
            <Wordmark isDemo={isDemo} />
            <button ref={closeRef} type="button" onClick={() => setSheetOpen(false)} aria-label="Sluit menu" className="flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface-sunken">
              <X size={20} strokeWidth={1.5} />
            </button>
          </div>
          <nav aria-label="Hoofdmenu" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3">
            <NavLinks items={items} pathname={pathname} pendingCount={pendingCount} onNavigate={() => setSheetOpen(false)} />
          </nav>
          <div className="border-t border-line px-2 py-2 pb-[max(8px,env(safe-area-inset-bottom))]">
            <UserCard name={displayName} email={userEmail} role={role} showEmail={!!agentName} />
          </div>
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav aria-label="Snelmenu" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((t) => {
          const active = isActive(pathname, t) || (t.id === "pipeline" && /^\/dashboard\/[0-9a-f-]{36}/.test(pathname));
          const Icon = t.icon;
          return (
            <Link key={t.id} href={t.href} aria-current={active ? "page" : undefined} className={cx("flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-petrol" : "text-ink-muted")}>
              <Icon size={20} strokeWidth={1.5} />
              {t.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setSheetOpen(true)} className={cx("flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium", moreActive ? "text-petrol" : "text-ink-muted")}>
          <MoreHorizontal size={20} strokeWidth={1.5} />
          Meer
        </button>
      </nav>
    </>
  );
}
