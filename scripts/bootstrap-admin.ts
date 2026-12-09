/**
 * Grants the first platform admin, who can then add hotels from the app.
 *
 *   npm run bootstrap-admin -- --email owner@yourhotel.com --name "Meera Kapoor"
 *
 * Uses the same Firebase Admin credentials as the server (.env.local): a service account
 * for a real project, or FIREBASE_*_EMULATOR_HOST for the local emulators.
 *
 * If the email has no Firebase Auth account yet, one is created with a random password
 * nobody sees, and a one-time password-setup link is printed for you to open or pass on.
 * Run it from a trusted machine; the link lets whoever holds it set the password.
 *
 * For the live project, point --key at the downloaded service-account JSON instead of
 * editing .env.local. The file's project is used and the emulator settings are ignored:
 *
 *   npm run bootstrap-admin -- --key C:\path	o\service-account.json --email ... --name ...
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    revoke: { type: "boolean", default: false },
    key: { type: "string" },
  },
});

const email = values.email?.trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npm run bootstrap-admin -- --email you@yourhotel.com --name "Your Name" [--revoke]');
  process.exit(1);
}

interface ServiceAccount { project_id: string; client_email: string; private_key: string }
const account: ServiceAccount | null = values.key
  ? (JSON.parse(readFileSync(values.key, "utf8")) as ServiceAccount)
  : null;
if (account) {
  // The live project: never talk to the local emulators.
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;
}

const emulators = !!process.env.FIREBASE_AUTH_EMULATOR_HOST || !!process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const projectId = account?.project_id || process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const databaseURL = account
  ? `https://${account.project_id}-default-rtdb.firebaseio.com`
  : process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;
if (!projectId || !databaseURL) {
  console.error("Set FIREBASE_PROJECT_ID and FIREBASE_DATABASE_URL in .env.local.");
  process.exit(1);
}

const app = emulators
  ? initializeApp({ projectId, databaseURL })
  : initializeApp({
      projectId,
      databaseURL,
      credential: cert({
        projectId,
        clientEmail: account?.client_email ?? process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: (account?.private_key ?? process.env.FIREBASE_PRIVATE_KEY)?.replace(/\\n/g, "\n"),
      }),
    });
const auth = getAuth(app);
const db = getDatabase(app);

async function main() {
  console.log(`Project: ${projectId}${emulators ? " (local emulators)" : ""}`);

  if (values.revoke) {
    const user = await auth.getUserByEmail(email!);
    await db.ref(`users/${user.uid}/platformAdmin`).remove();
    console.log(`Removed platform admin from ${email}.`);
    return;
  }

  let created = false;
  let user = await auth.getUserByEmail(email!).catch(() => null);
  if (!user) {
    user = await auth.createUser({
      email,
      displayName: values.name?.trim() || undefined,
      password: randomBytes(24).toString("base64url"),
    });
    created = true;
  }

  const now = Date.now();
  await db.ref(`users/${user.uid}`).update({
    email,
    displayName: values.name?.trim() || user.displayName || email,
    platformAdmin: true,
    updatedAt: now,
    ...(created ? { createdAt: now } : {}),
  });

  console.log(`${email} is now a platform admin${created ? " (new account)" : ""}.`);
  if (created) {
    const link = await auth.generatePasswordResetLink(email!);
    console.log("\nOpen this one-time link to choose a password, then sign in:\n");
    console.log(`  ${link}\n`);
  }
  console.log("After signing in, the app asks you to add your first property.");
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
