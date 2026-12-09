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

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label?: string;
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
    items: [
      { href: "/agents", label: "AI agent", icon: Bot },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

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
