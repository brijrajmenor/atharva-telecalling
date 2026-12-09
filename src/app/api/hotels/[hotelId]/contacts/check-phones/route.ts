import { z } from "zod";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { ok, parseJson } from "@/lib/server/http";
import { phoneKey } from "@/lib/phone";

/** Keys per request. The import wizard sends at most this many at a time. */
const MAX_KEYS = 5000;
/** Keys looked up at once (two reads each), so one request never opens thousands of reads together. */
const CONCURRENCY = 250;

const checkPhonesSchema = z.object({
  phoneKeys: z
    .array(z.string().min(1).max(40))
    .min(1)
    .max(MAX_KEYS, `Send at most ${MAX_KEYS} numbers at a time.`),
});

export interface CheckPhonesResult {
  /** Keys that already belong to a contact. */
  existing: string[];
  /** Keys on the do-not-call list. */
  suppressed: string[];
}

/**
 * For the import preview: which phone keys are already in Contacts and which are on the
 * do-not-call list, without sending the browser either list. Keys use phoneKey() from
 * lib/phone, the same normalisation the import itself uses. Advisory only: the import route
 * checks both again before saving.
 */
export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, checkPhonesSchema);
  // phoneKey keeps digits only, so every key is a safe database key; drop anything left empty.
  const keys = [...new Set(input.phoneKeys.map(phoneKey))].filter((k) => k.length > 0 && k.length <= 20);

  const db = adminDb();
  const index = db.ref(`contactPhoneIndex/${ctx.hotelId}`);
  const suppression = db.ref(`suppressionList/${ctx.hotelId}`);
  const result: CheckPhonesResult = { existing: [], suppressed: [] };

  for (let i = 0; i < keys.length; i += CONCURRENCY) {
    const batch = keys.slice(i, i + CONCURRENCY);
    const found = await Promise.all(
      batch.map(async (key) => {
        const [contact, blocked] = await Promise.all([index.child(key).get(), suppression.child(key).get()]);
        return { key, exists: contact.exists(), suppressed: blocked.exists() };
      }),
    );
    for (const f of found) {
      if (f.exists) result.existing.push(f.key);
      if (f.suppressed) result.suppressed.push(f.key);
    }
  }
  return ok(result);
});
