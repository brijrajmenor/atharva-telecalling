import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase, ServerValue } from "firebase-admin/database";

/**
 * Firebase Admin SDK — used only on the server (route handlers).
 * It bypasses database security rules, so every route must authorise the caller first.
 *
 * Production: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, FIREBASE_DATABASE_URL.
 * Local emulators: set FIREBASE_AUTH_EMULATOR_HOST and FIREBASE_DATABASE_EMULATOR_HOST;
 * no service account is needed.
 */

let app: App | undefined;

function usingEmulators(): boolean {
  return !!process.env.FIREBASE_DATABASE_EMULATOR_HOST || !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
}

export class FirebaseAdminNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Firebase Admin is not configured. Missing: ${missing.join(", ")}`);
    this.name = "FirebaseAdminNotConfiguredError";
  }
}

function getAdminApp(): App {
  if (app) return app;
  const existing = getApps();
  if (existing.length) {
    app = existing[0];
    return app;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const databaseURL = process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;

  if (usingEmulators()) {
    if (!projectId || !databaseURL) {
      throw new FirebaseAdminNotConfiguredError(
        [!projectId && "FIREBASE_PROJECT_ID", !databaseURL && "FIREBASE_DATABASE_URL"].filter(Boolean) as string[],
      );
    }
    app = initializeApp({ projectId, databaseURL });
    return app;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Hosting dashboards store multi-line keys with literal "\n".
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const missing = [
    !projectId && "FIREBASE_PROJECT_ID",
    !clientEmail && "FIREBASE_CLIENT_EMAIL",
    !privateKey && "FIREBASE_PRIVATE_KEY",
    !databaseURL && "FIREBASE_DATABASE_URL",
  ].filter(Boolean) as string[];
  if (missing.length) throw new FirebaseAdminNotConfiguredError(missing);

  app = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    databaseURL,
  });
  return app;
}

export function adminDb() {
  return getDatabase(getAdminApp());
}

export function adminAuth() {
  return getAuth(getAdminApp());
}

export const increment = (n: number) => ServerValue.increment(n);
export const serverTimestamp = () => ServerValue.TIMESTAMP;
