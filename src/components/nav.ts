import {
  BarChart3, Building2, CalendarDays, Columns3, LayoutDashboard, MessageSquare, Settings, ShieldCheck, Users, Map,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { id: string; label: string; href: string; exact?: boolean; icon: LucideIcon; badge?: boolean };

export const NAV_ITEMS: NavItem[] = [
  { id: "overzicht", label: "Overzicht", href: "/dashboard/overzicht", exact: true, icon: LayoutDashboard },
  { id: "pipeline", label: "Pipeline", href: "/dashboard", exact: true, icon: Columns3 },
  { id: "agenda", label: "Agenda", href: "/dashboard/agenda", icon: CalendarDays },
  { id: "whatsapp", label: "WhatsApp", href: "/dashboard/whatsapp", icon: MessageSquare, badge: true },
  { id: "relaties", label: "Relaties", href: "/dashboard/relaties", icon: Users },
  { id: "statistieken", label: "Statistieken", href: "/dashboard/statistieken", icon: BarChart3 },
  { id: "marktkaart", label: "Marktkaart", href: "/dashboard/marktkaart", icon: Map },
  { id: "wwft", label: "Wwft", href: "/dashboard/wwft", icon: ShieldCheck },
  { id: "kantoor", label: "Kantoor", href: "/dashboard/directeur", icon: Building2 },
  { id: "instellingen", label: "Instellingen", href: "/dashboard/instellingen", icon: Settings },
];

export function isActive(pathname: string, item: { href: string; exact?: boolean }) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

/** Page title for the mobile top bar. Deal pages count as Pipeline. */
export function pageTitle(pathname: string): string {
  if (pathname === "/dashboard/new-deal") return "Nieuwe deal";
  const hit = NAV_ITEMS.filter((i) => i.href !== "/dashboard").find((i) => isActive(pathname, i));
  if (hit) return hit.label;
  if (pathname.startsWith("/dashboard/bezichtigingen")) return "Bezichtigingen";
  if (pathname.startsWith("/dashboard/stats")) return "Statistieken";
  if (pathname.startsWith("/dashboard/admin")) return "Beheer";
  if (pathname === "/dashboard") return "Pipeline";
  if (pathname.startsWith("/dashboard/")) return "Deal";
  return "Transactly";
}
