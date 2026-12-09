"use client";

import { FirebaseError } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  type Auth,
} from "firebase/auth";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { fieldAria, FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useAuth } from "@/components/providers/auth-provider";
import { firebase, isFirebaseConfigured, usingEmulators } from "@/lib/firebase/client";

function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) return "/dashboard";
  return value;
}

function authMessage(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "That email and password don't match an account.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes, or reset your password.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact your hotel admin.";
    case "auth/network-request-failed":
      return "Could not reach the sign-in service. Check your connection.";
    default:
      return "Sign-in failed. Please try again.";
  }
}

/**
 * "Keep me signed in" maps to Firebase persistence: kept sessions survive closing the browser;
 * otherwise the session lives only in this tab, which suits a shared front-desk computer.
 */
async function applyPersistence(auth: Auth, keep: boolean) {
  if (!keep) return setPersistence(auth, browserSessionPersistence);
  try {
    await setPersistence(auth, indexedDBLocalPersistence);
  } catch {
    // IndexedDB is unavailable in some private-browsing modes.
    await setPersistence(auth, browserLocalPersistence);
  }
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const configured = isFirebaseConfigured();

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { auth } = firebase();
      await applyPersistence(auth, keep);
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace(next);
    } catch (err) {
      setError(authMessage(err));
      setBusy(false);
    }
  }

  async function reset() {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email above, then choose “Forgot password” again.");
      return;
    }
    try {
      await sendPasswordResetEmail(firebase().auth, email.trim());
    } catch {
      /* Same message either way, so the form doesn't reveal which emails have accounts. */
    }
    setNotice("If an account exists for that email, a reset link is on its way.");
  }

  if (!configured) {
    return (
      <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
        Firebase isn&apos;t configured yet. Fill in the <code className="font-mono text-xs">NEXT_PUBLIC_FIREBASE_*</code> values in
        <code className="font-mono text-xs"> .env.local</code> and restart the server.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <FormField label="Email" htmlFor="email">
        <Input
          {...fieldAria("email", error ?? undefined)}
          type="email"
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-10"
          autoFocus
        />
      </FormField>
      <Field className="gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Button type="button" variant="link" className="h-auto p-0 text-sm font-normal" onClick={reset}>
            Forgot password?
          </Button>
        </div>
        <InputGroup className="h-10">
          <InputGroupInput
            {...fieldAria("password", error ?? undefined)}
            type={show ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
            >
              {show ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </Field>

      <Field orientation="horizontal" className="gap-2.5">
        <Checkbox id="keep-signed-in" checked={keep} onCheckedChange={(v) => setKeep(v === true)} aria-describedby="keep-signed-in-help" />
        <FieldContent className="gap-0.5">
          <FieldLabel htmlFor="keep-signed-in" className="font-normal">
            Keep me signed in on this device
          </FieldLabel>
          <FieldDescription id="keep-signed-in-help" className="text-xs">
            Untick on a shared computer to sign out when this tab closes.
          </FieldDescription>
        </FieldContent>
      </Field>

      <div className="space-y-3">
        {/* Stays mounted (never display:none) so screen readers announce changes. */}
        <div aria-live="polite" className="text-sm">
          {error && <p className="text-destructive-ink">{error}</p>}
          {notice && <p className="text-muted-foreground">{notice}</p>}
        </div>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={busy}>
          {busy && <LoaderCircle aria-hidden className="animate-spin" />}
          Sign in
        </Button>
      </div>

      <p className="text-center text-sm text-muted-foreground">No account yet? Ask your hotel admin to invite you.</p>

      {usingEmulators && (
        <p className="rounded-md border border-dashed border-brass/60 px-3 py-2 text-xs text-brass-ink">
          Local emulator mode. The seed script prints the demo sign-in details in your terminal.
        </p>
      )}
    </form>
  );
}
