"use client";

import { onAuthStateChanged, signOut as fbSignOut, type User } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { UserProfile } from "@/lib/domain/types";
import { firebase, isFirebaseConfigured } from "@/lib/firebase/client";
import { useRtdbValue } from "@/hooks/use-rtdb";

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  /** True until Firebase has restored (or ruled out) a session. */
  loading: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);

  useEffect(() => {
    if (!configured) return;
    return onAuthStateChanged(firebase().auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
  }, [configured]);

  const profile = useRtdbValue<UserProfile>(user ? `users/${user.uid}` : null);

  const signOut = useCallback(async () => {
    await fbSignOut(firebase().auth);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile: profile.data,
      loading: authLoading || (!!user && profile.loading),
      configured,
      signOut,
    }),
    [user, profile.data, profile.loading, authLoading, configured, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}
