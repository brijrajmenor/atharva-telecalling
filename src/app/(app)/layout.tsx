import { Suspense } from "react";
import { AppShell } from "@/components/app/app-shell";
import { AuthGate, FullPageLoader } from "@/components/app/auth-gate";

/*
 * Everything behind sign-in renders on the client: data comes from Realtime Database
 * listeners scoped by security rules, and mutations go through the API with an ID token.
 * The Suspense boundary gives the prerendered static shell a fallback while URL data
 * (pathname, params) resolves.
 */
export default function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </Suspense>
  );
}
