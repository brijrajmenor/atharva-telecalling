import {
  Bot,
  CalendarClock,
  History,
  LayoutDashboard,
  Megaphone,
  Radio,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/domain/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Lowest role that sees this item. Everyone sees it when unset. */
  minRole?: Role;
}

export interface NavGroup {
  label?: string;
  /** Lowest role that sees this group. Everyone sees it when unset. */
  minRole?: Role;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { items: [{ href: "/dashboard", label: "Overview", icon: LayoutDashboard }] },
  {
    label: "Calling",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: Megaphone },
      { href: "/calls/live", label: "Live activity", icon: Radio },
      { href: "/calls", label: "Call history", icon: History },
    ],
  },
  {
    label: "Guests",
    items: [
      { href: "/contacts", label: "Contacts", icon: Users },
      { href: "/leads", label: "Leads", icon: Sparkles },
      { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
    ],
  },
  {
    label: "Setup",
    minRole: "admin",
    items: [
      { href: "/agents", label: "AI agent", icon: Bot },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** The groups and items this role may see. Groups left with no items are dropped. */
export function visibleNav(can: (minimum: Role) => boolean): NavGroup[] {
  return NAV.flatMap((group) => {
    if (group.minRole && !can(group.minRole)) return [];
    const items = group.items.filter((item) => !item.minRole || can(item.minRole));
    return items.length ? [{ ...group, items }] : [];
  });
}

// Breadcrumb lookups use the full list, so a page reached by URL still names itself.
const ALL_HREFS = NAV.flatMap((g) => g.items.map((i) => i.href));

/** The nav item that best matches the current path (longest prefix wins). */
export function activeHref(pathname: string): string | null {
  let best: string | null = null;
  for (const href of ALL_HREFS) {
    if (pathname === href || pathname.startsWith(`${href}/`)) {
      if (!best || href.length > best.length) best = href;
    }
  }
  return best;
}

/** The nav item for the current path, used for the header breadcrumb. */
export function navItemFor(pathname: string): NavItem | null {
  const href = activeHref(pathname);
  if (!href) return null;
  return NAV.flatMap((g) => g.items).find((i) => i.href === href) ?? null;
}
