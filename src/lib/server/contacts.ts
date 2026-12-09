import "server-only";
import { computeEligibility } from "@/lib/compliance";
import { normaliseImportRow, type NormalisedImportRow } from "@/lib/csv";
import type { ContactImportInput } from "@/lib/domain/schemas";
import type {
  Contact,
  ConsentStatus,
  ContactSource,
  DndStatus,
  SarvamLanguage,
  SuppressionEntry,
  SuppressionReason,
} from "@/lib/domain/types";
import { maskPhone, phoneKey } from "@/lib/phone";
import { adminDb } from "./firebase-admin";
import { HttpError } from "./http";

export interface ContactFields {
  fullName: string;
  phone: string;
  email?: string;
  preferredLanguage?: SarvamLanguage;
  previousEnquiry?: string;
  source: ContactSource;
  consentStatus: ConsentStatus;
  consentMethod?: string;
  consentCapturedAt?: number;
  dndStatus: DndStatus;
  notes?: string;
}

/** Removes undefined values — RTDB rejects them. */
export function clean<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function newKey(): string {
  const key = adminDb().ref().push().key;
  if (!key) throw new Error("Could not allocate an id.");
  return key;
}

async function isSuppressed(hotelId: string, e164: string): Promise<boolean> {
  return (await adminDb().ref(`suppressionList/${hotelId}/${phoneKey(e164)}`).get()).exists();
}

function buildContact(
  id: string,
  fields: ContactFields,
  opts: { suppressed: boolean; actorUid: string; now: number; existing?: Contact },
): Contact {
  const { eligible, reasons } = computeEligibility({
    phone: fields.phone,
    consentStatus: fields.consentStatus,
    dndStatus: fields.dndStatus,
    suppressed: opts.suppressed,
  });
  const consentChanged =
    !opts.existing ||
    opts.existing.consent.status !== fields.consentStatus ||
    (fields.consentMethod && opts.existing.consent.method !== fields.consentMethod);

  return clean({
    ...(opts.existing ?? {}),
    id,
    fullName: fields.fullName,
    phone: fields.phone,
    email: fields.email,
    preferredLanguage: fields.preferredLanguage,
    previousEnquiry: fields.previousEnquiry,
    source: fields.source,
    consent: consentChanged
      ? clean({
          status: fields.consentStatus,
          method: fields.consentMethod,
          capturedAt: fields.consentCapturedAt ?? (fields.consentStatus === "granted" ? opts.now : undefined),
          recordedBy: opts.actorUid,
          recordedAt: opts.now,
        })
      : opts.existing!.consent,
    dndStatus: fields.dndStatus,
    eligible,
    ineligibleReasons: reasons.length ? reasons : undefined,
    notes: fields.notes,
    createdAt: opts.existing?.createdAt ?? opts.now,
    createdBy: opts.existing?.createdBy ?? opts.actorUid,
    updatedAt: opts.now,
  }) as Contact;
}

export async function createContact(hotelId: string, fields: ContactFields, actorUid: string): Promise<Contact> {
  const db = adminDb();
  const id = newKey();
  const key = phoneKey(fields.phone);

  // Atomically claim the phone number for this hotel (duplicate detection).
  const claim = await db.ref(`contactPhoneIndex/${hotelId}/${key}`).transaction((current) => (current === null ? id : undefined));
  if (!claim.committed) {
    throw new HttpError(409, "A contact with this phone number already exists.", { existingContactId: claim.snapshot.val() });
  }

  try {
    const contact = buildContact(id, fields, {
      suppressed: await isSuppressed(hotelId, fields.phone),
      actorUid,
      now: Date.now(),
    });
    await db.ref(`contacts/${hotelId}/${id}`).set(contact);
    return contact;
  } catch (error) {
    await db.ref(`contactPhoneIndex/${hotelId}/${key}`).remove();
    throw error;
  }
}

export async function updateContact(
  hotelId: string,
  contactId: string,
  patch: Partial<ContactFields>,
  actorUid: string,
): Promise<Contact> {
  const db = adminDb();
  const snap = await db.ref(`contacts/${hotelId}/${contactId}`).get();
  const existing = snap.val() as Contact | null;
  if (!existing) throw new HttpError(404, "Contact not found.");

  const merged: ContactFields = {
    fullName: patch.fullName ?? existing.fullName,
    phone: patch.phone ?? existing.phone,
    email: "email" in patch ? patch.email : existing.email,
    preferredLanguage: "preferredLanguage" in patch ? patch.preferredLanguage : existing.preferredLanguage,
    previousEnquiry: "previousEnquiry" in patch ? patch.previousEnquiry : existing.previousEnquiry,
    source: patch.source ?? existing.source,
    consentStatus: patch.consentStatus ?? existing.consent.status,
    consentMethod: patch.consentMethod ?? existing.consent.method,
    consentCapturedAt: patch.consentCapturedAt ?? existing.consent.capturedAt,
    dndStatus: patch.dndStatus ?? existing.dndStatus,
    notes: "notes" in patch ? patch.notes : existing.notes,
  };

  const oldKey = phoneKey(existing.phone);
  const newPhoneKey = phoneKey(merged.phone);
  if (oldKey !== newPhoneKey) {
    const claim = await db
      .ref(`contactPhoneIndex/${hotelId}/${newPhoneKey}`)
      .transaction((current) => (current === null ? contactId : undefined));
    if (!claim.committed) throw new HttpError(409, "Another contact already uses this phone number.");
  }

  const contact = buildContact(contactId, merged, {
    suppressed: await isSuppressed(hotelId, merged.phone),
    actorUid,
    now: Date.now(),
    existing,
  });

  const updates: Record<string, unknown> = { [`contacts/${hotelId}/${contactId}`]: contact };
  if (oldKey !== newPhoneKey) updates[`contactPhoneIndex/${hotelId}/${oldKey}`] = null;
  await db.ref().update(updates);
  return contact;
}

export async function deleteContact(hotelId: string, contactId: string): Promise<void> {
  const db = adminDb();
  const existing = (await db.ref(`contacts/${hotelId}/${contactId}`).get()).val() as Contact | null;
  if (!existing) throw new HttpError(404, "Contact not found.");
  await db.ref().update({
    [`contacts/${hotelId}/${contactId}`]: null,
    [`contactPhoneIndex/${hotelId}/${phoneKey(existing.phone)}`]: null,
    [`leadByContact/${hotelId}/${contactId}`]: null,
  });
}

export interface ImportSummary {
  created: number;
  updated: number;
  skippedDuplicates: number;
  invalid: { row: number; errors: string[] }[];
  eligible: number;
}

const IMPORT_BATCH = 400;

export async function importContacts(hotelId: string, input: ContactImportInput, actorUid: string): Promise<ImportSummary> {
  const db = adminDb();
  const [indexSnap, suppressionSnap] = await Promise.all([
    db.ref(`contactPhoneIndex/${hotelId}`).get(),
    db.ref(`suppressionList/${hotelId}`).get(),
  ]);
  const index = (indexSnap.val() ?? {}) as Record<string, string>;
  const suppressed = new Set(Object.keys(suppressionSnap.val() ?? {}));

  const summary: ImportSummary = { created: 0, updated: 0, skippedDuplicates: 0, invalid: [], eligible: 0 };
  const seenInFile = new Set<string>();
  const now = Date.now();
  let updates: Record<string, unknown> = {};
  let pending = 0;

  const flush = async () => {
    if (pending === 0) return;
    await db.ref().update(updates);
    updates = {};
    pending = 0;
  };

  for (let i = 0; i < input.rows.length; i++) {
    const result = normaliseImportRow(input.rows[i], {
      consentStatus: input.defaultConsent.status,
      consentMethod: input.defaultConsent.method,
      source: input.defaultSource,
    });
    if (!result.ok) {
      summary.invalid.push({ row: i + 2, errors: result.errors }); // +2: header row and 1-based
      continue;
    }
    const row: NormalisedImportRow = result.value;
    const key = phoneKey(row.phone);
    if (seenInFile.has(key)) {
      summary.skippedDuplicates++;
      continue;
    }
    seenInFile.add(key);

    const existingId = index[key];
    if (existingId && input.duplicateStrategy === "skip") {
      summary.skippedDuplicates++;
      continue;
    }

    let existing: Contact | undefined;
    if (existingId) {
      existing = ((await db.ref(`contacts/${hotelId}/${existingId}`).get()).val() as Contact | null) ?? undefined;
    }

    // Never let an import silently re-grant consent the customer withdrew.
    const consentStatus: ConsentStatus =
      existing?.consent.status === "revoked" ? "revoked" : row.consentStatus;
    const id = existing?.id ?? existingId ?? newKey();
    const contact = buildContact(
      id,
      {
        fullName: row.fullName,
        phone: row.phone,
        email: row.email ?? existing?.email,
        preferredLanguage: row.preferredLanguage ?? existing?.preferredLanguage,
        previousEnquiry: row.previousEnquiry ?? existing?.previousEnquiry,
        source: row.source,
        consentStatus,
        consentMethod: consentStatus === "revoked" ? existing?.consent.method : row.consentMethod,
        dndStatus: row.dndStatus === "not_checked" && existing ? existing.dndStatus : row.dndStatus,
        notes: row.notes ?? existing?.notes,
      },
      { suppressed: suppressed.has(key), actorUid, now, existing },
    );
    updates[`contacts/${hotelId}/${id}`] = contact;
    updates[`contactPhoneIndex/${hotelId}/${key}`] = id;
    if (contact.eligible) summary.eligible++;
    if (existing) summary.updated++;
    else summary.created++;
    pending++;
    if (pending >= IMPORT_BATCH) await flush();
  }
  await flush();
  return summary;
}

/* ------------------------------------------------------------------ */
/* Suppression list                                                    */
/* ------------------------------------------------------------------ */

/**
 * Returns the RTDB updates that suppress a number and mark the matching contact ineligible.
 * Returned (not applied) so callers can include them in a larger atomic update.
 */
export async function buildSuppressionUpdates(
  hotelId: string,
  e164: string,
  entry: Omit<SuppressionEntry, "phone" | "createdAt"> & { createdAt?: number },
): Promise<Record<string, unknown>> {
  const db = adminDb();
  const key = phoneKey(e164);
  const now = entry.createdAt ?? Date.now();
  const updates: Record<string, unknown> = {
    [`suppressionList/${hotelId}/${key}`]: clean({ ...entry, phone: e164, createdAt: now }),
  };

  const contactId = (await db.ref(`contactPhoneIndex/${hotelId}/${key}`).get()).val() as string | null;
  if (contactId) {
    const contact = (await db.ref(`contacts/${hotelId}/${contactId}`).get()).val() as Contact | null;
    if (contact) {
      const revokes = entry.reason === "opt_out" || entry.reason === "complaint";
      const consent = revokes
        ? clean({
            ...contact.consent,
            status: "revoked" as const,
            method: entry.reason === "opt_out" ? "Customer opted out" : "Complaint received",
            recordedBy: entry.createdBy,
            recordedAt: now,
          })
        : contact.consent;
      const dndStatus = entry.reason === "dnd_registered" ? ("registered" as const) : contact.dndStatus;
      const { eligible, reasons } = computeEligibility({
        phone: contact.phone,
        consentStatus: consent.status,
        dndStatus,
        suppressed: true,
      });
      updates[`contacts/${hotelId}/${contactId}/consent`] = consent;
      updates[`contacts/${hotelId}/${contactId}/dndStatus`] = dndStatus;
      updates[`contacts/${hotelId}/${contactId}/eligible`] = eligible;
      updates[`contacts/${hotelId}/${contactId}/ineligibleReasons`] = reasons;
      updates[`contacts/${hotelId}/${contactId}/updatedAt`] = now;
    }

    // Sarvam has no API to remove one number from a campaign that already has it queued.
    // Flag those campaigns so a manager adds an Exclude cohort in the Sarvam dashboard.
    const queuedIn = Object.keys(((await db.ref(`contactCampaigns/${hotelId}/${contactId}`).get()).val() ?? {}) as Record<string, true>);
    const statuses = await Promise.all(
      queuedIn.map((cid) => db.ref(`campaigns/${hotelId}/${cid}/status`).get().then((snap) => [cid, snap.val()] as const)),
    );
    for (const [cid, status] of statuses) {
      if (status === "launching" || status === "scheduled" || status === "running" || status === "paused") {
        updates[`campaigns/${hotelId}/${cid}/pendingExclusions/${key}`] = clean({
          phoneMasked: maskPhone(e164),
          contactId,
          reason: entry.reason,
          at: now,
        });
      }
    }
  }
  return updates;
}

export async function addSuppression(
  hotelId: string,
  e164: string,
  reason: SuppressionReason,
  actorUid: string,
  note?: string,
): Promise<void> {
  const updates = await buildSuppressionUpdates(hotelId, e164, { reason, source: "manual", note, createdBy: actorUid });
  await adminDb().ref().update(updates);
}

/** Removing a number from the list does not restore consent; it must be re-recorded on the contact. */
export async function removeSuppression(hotelId: string, key: string): Promise<void> {
  const db = adminDb();
  const updates: Record<string, unknown> = { [`suppressionList/${hotelId}/${key}`]: null };
  const contactId = (await db.ref(`contactPhoneIndex/${hotelId}/${key}`).get()).val() as string | null;
  if (contactId) {
    const contact = (await db.ref(`contacts/${hotelId}/${contactId}`).get()).val() as Contact | null;
    if (contact) {
      const { eligible, reasons } = computeEligibility({
        phone: contact.phone,
        consentStatus: contact.consent.status,
        dndStatus: contact.dndStatus,
        suppressed: false,
      });
      updates[`contacts/${hotelId}/${contactId}/eligible`] = eligible;
      updates[`contacts/${hotelId}/${contactId}/ineligibleReasons`] = reasons.length ? reasons : null;
      updates[`contacts/${hotelId}/${contactId}/updatedAt`] = Date.now();
    }
  }
  await db.ref().update(updates);
}
