import "server-only";
import type { z } from "zod";
import type { followUpSchema } from "@/lib/domain/schemas";
import type { FollowUp } from "@/lib/domain/types";
import { assertKey } from "./auth";
import { clean, newKey } from "./contacts";
import { adminDb } from "./firebase-admin";
import { HttpError } from "./http";

export type { FollowUp };
export type FollowUpRecordStatus = FollowUp["status"];
export type FollowUpInput = z.infer<typeof followUpSchema>;

/** Earliest open follow-up for a lead, denormalised onto the lead for sorting. */
export async function nextOpenFollowUp(hotelId: string, leadId: string): Promise<number | null> {
  const snap = await adminDb().ref(`followUps/${hotelId}`).orderByChild("leadId").equalTo(leadId).get();
  const items = Object.values((snap.val() ?? {}) as Record<string, FollowUp>).filter((f) => f.status === "open");
  if (!items.length) return null;
  return Math.min(...items.map((f) => f.dueAt));
}

/**
 * Schedules a follow-up on a lead. The guest's name is copied onto the follow-up so the
 * follow-ups list can render without loading every lead. Lead names are never edited after
 * creation, so the copy does not go stale.
 */
export async function createFollowUp(hotelId: string, input: FollowUpInput, actorUid: string): Promise<FollowUp> {
  const db = adminDb();
  const leadId = assertKey(input.leadId, "lead");
  const leadRef = db.ref(`leads/${hotelId}/${leadId}`);
  const [idSnap, nameSnap] = await Promise.all([leadRef.child("id").get(), leadRef.child("customerName").get()]);
  if (!idSnap.exists()) throw new HttpError(404, "Lead not found.");
  const customerName = nameSnap.val() as unknown;

  const id = newKey();
  const status: FollowUpRecordStatus = "open";
  const followUp: FollowUp = clean({
    id,
    leadId,
    customerName: typeof customerName === "string" && customerName ? customerName : undefined,
    dueAt: input.dueAt,
    assignedTo: input.assignedTo ?? actorUid,
    note: input.note,
    status,
    createdAt: Date.now(),
    createdBy: actorUid,
  });
  await db.ref(`followUps/${hotelId}/${id}`).set(followUp);
  await leadRef.child("nextFollowUpAt").set(await nextOpenFollowUp(hotelId, leadId));
  return followUp;
}
