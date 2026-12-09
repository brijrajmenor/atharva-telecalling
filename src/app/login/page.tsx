import type { Metadata } from "next";
import { ConciergeBell } from "lucide-react";
import { Suspense } from "react";
import { Brand } from "@/components/app/brand";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

// The public sign-in page should always show instantly.
export const instant = true;

const POINTS = [
  "An AI reservation assistant calls guests who asked to hear from you, in their language.",
  "Stay dates, guests and budgets arrive as leads for your reservations team to confirm.",
  "Opt-outs, consent and calling hours are enforced on every call.",
];

/**
 * Split sign-in layout adapted from 21st.dev "Split Sign In Form" (diarmuradi/sign-in-3):
 * form column with a haloed icon badge, inset tinted panel on the right. Social sign-in, the
 * testimonial and the hardcoded-colour button were left out (admin-created accounts only, no
 * invented quotes, Netcreators Voice tokens only).
 */
export default function LoginPage() {
  return (
    <div className="grid min-h-dvh w-full grid-cols-1 bg-background text-foreground lg:grid-cols-2 lg:p-2">
      <main className="flex flex-col items-center justify-center px-5 py-12 sm:px-10">
        <div className="flex w-full max-w-sm flex-col gap-8">
          <header className="flex flex-col items-center gap-5 text-center">
            <span className="relative grid size-14 place-items-center">
              <span aria-hidden className="absolute inset-0 scale-125 rounded-full bg-primary/10 mask-b-from-20% mask-b-to-100%" />
              <span className="relative grid size-14 place-items-center rounded-full bg-card ring-1 ring-primary/15 ring-inset">
                <ConciergeBell aria-hidden className="size-6 text-primary" />
              </span>
            </span>
            <div className="space-y-1.5">
              <h1 className="font-heading text-display font-medium tracking-[-0.01em] text-balance">Sign in to Netcreators Voice</h1>
              <p className="text-sm text-muted-foreground">Use the account your hotel admin created for you.</p>
            </div>
          </header>
          <Suspense fallback={<div className="h-80" aria-hidden />}>
            <LoginForm />
          </Suspense>
        </div>
      </main>

      <aside className="relative hidden flex-col justify-between overflow-hidden rounded-2xl bg-muted p-12 lg:flex">
        {/* Tint capped at 10%: muted text on it measures 4.64:1 (light) and 5.06:1 (dark); 20% fell to 3.96:1. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-t from-primary/10 via-primary/4 to-transparent" />
        <Brand className="relative" />
        <div className="relative max-w-md space-y-6">
          <p className="font-heading text-[2.5rem] leading-[1.1] font-normal tracking-[-0.015em] text-balance">
            Every enquiry deserves a <span className="text-primary">thoughtful call back.</span>
          </p>
          <ul className="space-y-3 text-sm text-muted-foreground">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3">
                <span aria-hidden className="mt-2 h-px w-4 shrink-0 bg-current" />
                {point}
              </li>
            ))}
          </ul>
          <p className="border-t border-foreground/10 pt-5 text-xs text-muted-foreground">Voice by Sarvam · Telephony by Vobiz</p>
        </div>
      </aside>
    </div>
  );
}
