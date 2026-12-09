"use client";

import { usePathname, useRouter } from "next/navigation";
import { Building2, LoaderCircle, Settings2 } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { HotelProvider, useHotel } from "@/components/providers/hotel-provider";
import { Brand } from "./brand";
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

  if (loading) return <FullPageLoader label="Opening your property" />;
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
