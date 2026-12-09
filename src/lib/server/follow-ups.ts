import "server-only";
import type { FollowUp } from "@/lib/domain/types";
import { adminDb } from "./firebase-admin";

export type { FollowUp };
export type FollowUpRecordStatus = FollowUp["status"];

/** Earliest open follow-up for a lead, denormalised onto the lead for sorting. */
export async function nextOpenFollowUp(hotelId: string, leadId: string): Promise<number | null> {
  const snap = await adminDb().ref(`followUps/${hotelId}`).orderByChild("leadId").equalTo(leadId).get();
  const items = Object.values((snap.val() ?? {}) as Record<string, FollowUp>).filter((f) => f.status === "open");
  if (!items.length) return null;
  return Math.min(...items.map((f) => f.dueAt));
}
