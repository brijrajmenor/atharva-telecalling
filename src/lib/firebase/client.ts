"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";

/**
 * Browser Firebase SDK. These values are public identifiers, not secrets: access is
 * enforced by Firebase Auth + Realtime Database security rules (database.rules.json).
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

export function isFirebaseConfigured(): boolean {
  return Boolean(config.apiKey && config.projectId && config.databaseURL);
}

let cached: { app: FirebaseApp; auth: Auth; db: Database } | null = null;

/**
 * Like getAuth(), minus the popup/redirect resolver. That resolver loads Google's gapi script to
 * run an auth iframe, which only popup and redirect sign-in need; this app signs in with email
 * and password, so leaving it out keeps third-party scripts off the page (and out of the CSP).
 */
function createAuth(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
  } catch {
    // Already initialised for this app (for example after a hot reload): reuse that instance.
    return getAuth(app);
  }
}

export function firebase() {
  if (cached) return cached;
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not configured. Copy .env.example to .env.local and fill in the NEXT_PUBLIC_FIREBASE_* values.");
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = createAuth(app);
  const db = getDatabase(app);
  if (useEmulators && !(globalThis as { __fbEmu?: boolean }).__fbEmu) {
    (globalThis as { __fbEmu?: boolean }).__fbEmu = true;
    const host = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST || "127.0.0.1";
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectDatabaseEmulator(db, host, 9000);
  }
  cached = { app, auth, db };
  return cached;
}

export const usingEmulators = useEmulators;
