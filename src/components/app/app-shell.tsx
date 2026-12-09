"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useHotel } from "@/components/providers/hotel-provider";
import { usingEmulators } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { Brand, BrandMark } from "./brand";
import { CallingStatus } from "./calling-status";
import { HotelSwitcher } from "./hotel-switcher";
import { activeHref, navItemFor, visibleNav } from "./nav";
import { RailTooltip } from "./rail-tooltip";
import { UserMenu } from "./user-menu";
import { CommandPalette, useCommandPalette } from "./command-palette";
import { KeyboardShortcutsHelp, useKeyboardShortcutsHelp } from "./keyboard-shortcuts";
import { useRouter } from "next/navigation";
import { Plus, Search, Sparkles, Megaphone, Users, PhoneCall, CalendarClock, FileUp, Ban, Settings } from "lucide-react";

/*
 * Layout adapted from the 21st.dev "Dashboard Shell" (@isaiahbjork): a sidebar that folds to an
 * icon rail on wide screens and becomes a drawer below `lg`, a header bar with a breadcrumb, mono
 * group labels and an accent bar on the active item. Restyled with the Netcreators Voice tokens.
 */

const COLLAPSE_KEY = "hop.sidebarCollapsed";

function NavLinks({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = activeHref(pathname);
  // The rail and the drawer both render this, so one role filter covers both.
  const { can } = useHotel();
  const groups = useMemo(() => visibleNav(can), [can]);
  return (
    <nav aria-label="Main" className={cn("flex flex-col", collapsed ? "gap-3" : "gap-5")}>
      {groups.map((group, gi) => (
        <div key={group.label ?? gi} className="flex flex-col">
          {group.label &&
            (collapsed ? (
              <span aria-hidden className="mx-auto mb-2 h-px w-5 bg-sidebar-border" />
            ) : (
              <h2 className="px-2.5 pb-1.5 font-mono text-[0.65625rem] tracking-[0.1em] text-muted-foreground uppercase">{group.label}</h2>
            ))}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const isActive = active === item.href;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <RailTooltip label={collapsed ? item.label : undefined}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group/nav relative flex h-9 items-center gap-2.5 rounded-md text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        collapsed ? "justify-center" : "px-2.5",
                        isActive
                          ? "bg-card font-medium text-foreground shadow-xs ring-1 ring-sidebar-border"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden
                          className={cn("absolute top-2 h-5 w-[3px] rounded-r-full bg-primary", collapsed ? "-left-2" : "-left-3")}
                        />
                      )}
                      <Icon
                        aria-hidden
                        className={cn(
                          "size-[1.0625rem] shrink-0",
                          isActive ? "text-primary" : "text-muted-foreground group-hover/nav:text-foreground",
                        )}
                      />
                      {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
                    </Link>
                  </RailTooltip>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SidebarBody({
  mode,
  collapsed = false,
  onNavigate,
  onToggle,
}: {
  mode: "rail" | "drawer";
  collapsed?: boolean;
  onNavigate?: () => void;
  onToggle?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 shrink-0 items-center border-b border-sidebar-border", collapsed ? "justify-center" : "px-4")}>
        <Link
          href="/dashboard"
          onClick={onNavigate}
          aria-label="Netcreators Voice, go to overview"
          className="inline-flex rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {collapsed ? <BrandMark /> : <Brand />}
        </Link>
      </div>

      <div className={cn("pt-3", collapsed ? "flex justify-center px-2" : "px-3")}>
        <HotelSwitcher collapsed={collapsed} />
      </div>

      <div className={cn("flex-1 overflow-y-auto py-4", collapsed ? "px-2" : "px-3")}>
        <NavLinks collapsed={collapsed} onNavigate={onNavigate} />
      </div>

      <div className={cn("flex shrink-0 flex-col gap-2 border-t border-sidebar-border p-3", collapsed && "items-center px-2")}>
        {usingEmulators && !collapsed && (
          <p className="rounded-md border border-dashed border-brass/60 px-2.5 py-1.5 text-[0.6875rem] text-brass-ink">
            Local emulators — no real data
          </p>
        )}
        <CallingStatus collapsed={collapsed} />
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <UserMenu compact={collapsed} side={collapsed ? "right" : "top"} className={collapsed ? undefined : "flex-1"} />
          {mode === "rail" && (
            <RailTooltip label={collapsed ? "Expand sidebar (Ctrl+B)" : undefined}>
              <Button
                variant="ghost"
                size="icon"
                className="size-9 shrink-0 text-muted-foreground"
                onClick={onToggle}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                aria-controls="app-sidebar"
                title={collapsed ? undefined : "Collapse sidebar (Ctrl+B)"}
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            </RailTooltip>
          )}
        </div>
      </div>
    </div>
  );
}

function Breadcrumb() {
  const pathname = usePathname();
  const { hotel } = useHotel();
  const item = navItemFor(pathname);
  const deeper = item ? pathname !== item.href : false;
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-[0.8125rem]">
        {hotel && (
          <>
            <li className="hidden truncate text-muted-foreground sm:block">{hotel.name}</li>
            <li aria-hidden className="hidden text-border sm:block">
              /
            </li>
          </>
        )}
        {item && (
          <li className="truncate">
            {deeper ? (
              <Link
                href={item.href}
                className="rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-medium text-foreground">
                {item.label}
              </span>
            )}
          </li>
        )}
      </ol>
    </nav>
  );
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  // AppShell only mounts in the browser (AuthGate renders a loader on the server), so reading
  // the saved preference during the first render cannot cause a hydration mismatch.
  const [collapsed, setCollapsed] = useState(() => (typeof window === "undefined" ? false : readCollapsed()));
  const pathname = usePathname();
  const router = useRouter();
  const { can } = useHotel();
  // Close the mobile drawer whenever the route changes (state reset during render, not in an effect).
  const [drawerPath, setDrawerPath] = useState(pathname);
  if (drawerPath !== pathname) {
    setDrawerPath(pathname);
    setDrawerOpen(false);
  }

  // Global command palette (⌘K)
  const { open: paletteOpen, setOpen: setPaletteOpen } = useCommandPalette();
  // Global keyboard shortcuts help (?)
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsHelp();

  // Build command palette sections
  const isManager = can("manager");
  const commandSections = useMemo(() => {
    const navigate = (href: string) => {
      router.push(href);
      router.refresh();
    };

    const sections = [
      {
        id: "navigation",
        label: "Navigation",
        items: [
          { id: "go-dashboard", label: "Dashboard", description: "Overview of calling activity", shortcut: "G D", icon: <Sparkles size={16} />, action: () => navigate("/dashboard") },
          { id: "go-calls", label: "Call history", description: "All calls with outcomes and transcripts", shortcut: "G C", icon: <PhoneCall size={16} />, action: () => navigate("/calls") },
          { id: "go-live", label: "Live activity", description: "Real-time call monitoring", shortcut: "G L", icon: <CalendarClock size={16} />, action: () => navigate("/calls/live") },
          { id: "go-campaigns", label: "Campaigns", description: "Create and manage outbound campaigns", shortcut: "G A", icon: <Megaphone size={16} />, action: () => navigate("/campaigns") },
          { id: "go-contacts", label: "Contacts", description: "Guest directory and do-not-call list", shortcut: "G O", icon: <Users size={16} />, action: () => navigate("/contacts") },
          { id: "go-leads", label: "Leads", description: "Interested guests and bookings", shortcut: "G L", icon: <Sparkles size={16} />, action: () => navigate("/leads") },
          { id: "go-followups", label: "Follow-ups", description: "Scheduled callbacks and next steps", shortcut: "G F", icon: <CalendarClock size={16} />, action: () => navigate("/follow-ups") },
          { id: "go-settings", label: "Settings", description: "Hotel, team, integrations, compliance", shortcut: "G S", icon: <Settings size={16} />, action: () => navigate("/settings") },
        ],
      },
      {
        id: "actions",
        label: "Quick actions",
        items: [
          { id: "new-campaign", label: "New campaign", description: "Launch an outbound calling campaign", shortcut: "N", icon: <Megaphone size={16} />, action: () => navigate("/campaigns/new") },
          { id: "import-contacts", label: "Import contacts", description: "Upload a CSV of guests to call", shortcut: "⌘ I", icon: <FileUp size={16} />, action: () => navigate("/contacts/import") },
          { id: "add-contact", label: "Add guest", description: "Manually add a single contact", shortcut: "⌘ N", icon: <Plus size={16} />, action: () => navigate("/contacts/new") },
          { id: "test-call", label: "Place test call", description: "Test the AI agent with a test call", shortcut: "⌘ T", icon: <PhoneCall size={16} />, action: () => navigate("/agents") },
        ],
      },
      {
        id: "search",
        label: "Search",
        items: [
          { id: "search-calls", label: "Search calls", description: "Filter call history by guest, outcome, campaign", shortcut: "/", icon: <Search size={16} />, action: () => navigate("/calls") },
          { id: "search-contacts", label: "Search contacts", description: "Find guests by name, phone, or email", shortcut: "⌘ /", icon: <Search size={16} />, action: () => navigate("/contacts") },
        ],
      },
    ];

    // Filter out manager-only actions for staff
    return sections.filter((section) => {
      if (section.id === "actions" && !isManager) return false;
      return true;
    });
  }, [router, isManager]);

  const toggle = useCallback(() => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      } catch {
        /* private mode: the preference just isn't remembered */
      }
      return !value;
    });
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "b" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      toggle();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return (
    <div
      className={cn(
        "min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-300 lg:ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        collapsed ? "lg:grid-cols-[4rem_minmax(0,1fr)]" : "lg:grid-cols-[15.5rem_minmax(0,1fr)]",
      )}
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <aside
        id="app-sidebar"
        aria-label="Sidebar"
        className="sticky top-0 hidden h-dvh overflow-hidden border-r border-sidebar-border bg-sidebar lg:block"
      >
        <SidebarBody mode="rail" collapsed={collapsed} onToggle={toggle} />
      </aside>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          className="w-[17rem] gap-0 bg-sidebar p-0 sm:max-w-[17rem]"
          // Start keyboard focus on the current page's link: it says where you are, and focusing the
          // first tabbable item instead (the Demo badge) pops its tooltip over the drawer header.
          onOpenAutoFocus={(event) => {
            const current = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('nav [aria-current="page"]');
            if (current) {
              event.preventDefault();
              current.focus();
            }
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
            <SheetDescription>Main sections of the app</SheetDescription>
          </SheetHeader>
          <SidebarBody mode="drawer" onNavigate={() => setDrawerOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-col">
        <CommandPalette sections={commandSections} open={paletteOpen} onOpenChange={setPaletteOpen} />
        <KeyboardShortcutsHelp open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur-sm sm:px-4 lg:px-10">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
          >
            <Menu />
          </Button>
          <Breadcrumb />
          <div className="ml-auto flex items-center gap-1.5 lg:hidden">
            <UserMenu compact />
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <div className="mx-auto w-full max-w-[84rem] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
