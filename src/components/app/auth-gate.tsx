"use client";

import { usePathname, useRouter } from "next/navigation";
import { Building2, LoaderCircle, Settings2 } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { HotelProvider, useHotel } from "@/components/providers/hotel-provider";
import { cn } from "@/lib/utils";
import { Brand, BrandMark } from "./brand";
import { CreateHotelForm } from "./create-hotel-form";

export function FullPageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <Brand size="lg" />
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 animate-spin" />
          {label}…
        </span>
      </div>
    </div>
  );
}

/** Same key AppShell uses to remember a folded sidebar, so the placeholder matches its width. */
const SIDEBAR_COLLAPSED_KEY = "hop.sidebarCollapsed";

function sidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Nav items per sidebar group in the placeholder: Overview, then Calling and Guests. */
const NAV_SHAPE = [1, 3, 3];

/**
 * Placeholder for AppShell while the property loads: the sidebar, header and a page outline at
 * their real sizes, so the app appears in place instead of after a full-page spinner. It needs
 * no hotel data. Only rendered in the browser (after sign-in resolves), so reading the saved
 * sidebar width during render cannot cause a hydration mismatch.
 */
function ShellSkeleton() {
  const collapsed = sidebarCollapsed();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("min-h-dvh lg:grid", collapsed ? "lg:grid-cols-[4rem_minmax(0,1fr)]" : "lg:grid-cols-[15.5rem_minmax(0,1fr)]")}
    >
      <span className="sr-only">Opening your property…</span>
      <div aria-hidden className="sticky top-0 hidden h-dvh flex-col overflow-hidden border-r border-sidebar-border bg-sidebar lg:flex">
        <div className={cn("flex h-14 shrink-0 items-center border-b border-sidebar-border", collapsed ? "justify-center" : "px-4")}>
          {collapsed ? <BrandMark /> : <Brand />}
        </div>
        <div className={cn("pt-3", collapsed ? "flex justify-center px-2" : "px-3")}>
          <Skeleton className={collapsed ? "size-9" : "h-[3.25rem] w-full"} />
        </div>
        <div className={cn("flex flex-1 flex-col py-4", collapsed ? "gap-3 px-2" : "gap-5 px-3")}>
          {NAV_SHAPE.map((items, group) => (
            <div key={group} className="flex flex-col gap-0.5">
              {group > 0 && !collapsed && <Skeleton className="mx-2.5 mb-1.5 h-3 w-16" />}
              {Array.from({ length: items }, (_, i) => (
                <div key={i} className={cn("flex h-9 items-center gap-2.5", collapsed ? "justify-center" : "px-2.5")}>
                  <Skeleton className="size-4 shrink-0" />
                  {!collapsed && <Skeleton className="h-3.5 w-24" />}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className={cn("flex shrink-0 flex-col gap-2 border-t border-sidebar-border p-3", collapsed && "items-center px-2")}>
          <Skeleton className={collapsed ? "size-9" : "h-[3.25rem] w-full"} />
          <Skeleton className={collapsed ? "size-9" : "h-11 w-full"} />
        </div>
      </div>

      <div aria-hidden className="flex min-w-0 flex-col">
        <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 sm:px-4 lg:px-10">
          <Skeleton className="size-8 lg:hidden" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="ml-auto size-8 lg:hidden" />
        </div>
        <div className="mx-auto w-full max-w-[84rem] space-y-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <div className="space-y-2">
            <Skeleton className="h-8 w-56 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <Skeleton className="h-72 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

function CenteredMessage({ icon: Icon, title, children }: { icon: typeof Building2; title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md space-y-6">
        <Brand size="lg" />
        <div className="space-y-4 rounded-lg border bg-card p-6">
          <div className="flex items-center gap-2.5">
            <Icon aria-hidden className="size-5 text-muted-foreground" />
            <h1 className="font-heading text-xl font-medium">{title}</h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function HotelGate({ children }: { children: React.ReactNode }) {
  const { hotels, hotel, loading, member } = useHotel();
  const { profile, signOut } = useAuth();
  const router = useRouter();

  if (loading) return <ShellSkeleton />;
  if (!hotels.length || !hotel || !member) {
    return (
      <CenteredMessage icon={Building2} title={profile?.platformAdmin ? "Add your first property" : "No property access yet"}>
        {profile?.platformAdmin ? (
          <CreateHotelForm />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Your account is signed in but has not been added to a hotel. Ask your hotel admin to add you from Settings → Team.
            </p>
            <Button
              variant="outline"
              onClick={async () => {
                await signOut();
                router.replace("/login");
              }}
            >
              Sign out
            </Button>
          </>
        )}
      </CenteredMessage>
    );
  }
  return <>{children}</>;
}

/** Client-side guard for the authenticated app. Data access itself is enforced by RTDB rules and the API. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading, configured } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (configured && !loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [configured, loading, user, router, pathname]);

  if (!configured) {
    return (
      <CenteredMessage icon={Settings2} title="Firebase is not configured">
        <p className="text-sm text-muted-foreground">
          Copy <code className="font-mono text-xs">.env.example</code> to <code className="font-mono text-xs">.env.local</code>, fill in the
          <code className="font-mono text-xs"> NEXT_PUBLIC_FIREBASE_*</code> values (or enable the local emulators), then restart the dev server. See
          docs/SETUP.md.
        </p>
      </CenteredMessage>
    );
  }
  if (loading || !user) return <FullPageLoader />;
  return (
    <HotelProvider>
      <HotelGate>{children}</HotelGate>
    </HotelProvider>
  );
}
