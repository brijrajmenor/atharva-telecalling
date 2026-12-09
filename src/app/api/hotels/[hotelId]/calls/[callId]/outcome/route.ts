import { z } from "zod";
import { INTEREST_OUTCOMES, planInterestChange } from "@/lib/call-lead";
import { OPEN_LEAD_STATUSES, type CallRecord, type Lead } from "@/lib/domain/types";
import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

const bodySchema = z.object({ outcome: z.enum(INTEREST_OUTCOMES) });

type LeadRef = Pick<Lead, "id" | "status" | "assignedTo">;

/**
 * Staff record whether the guest is interested in booking. Updates the call's outcome and keeps
 * the guest's lead in step (creating one from the call when the guest is interested).
 */
export const PATCH = hotelRoute<{ hotelId: string; callId: string }>(ALL_ROLES, async (request, ctx, params) => {
  const callId = assertKey(params.callId, "call");
  const { outcome } = await parseJson(request, bodySchema);
  const db = adminDb();

  const call = (await db.ref(`calls/${ctx.hotelId}/${callId}`).get()).val() as CallRecord | null;
  if (!call) throw new HttpError(404, "Call not found.");
  if (call.demo) throw new HttpError(409, "Demo calls can't be changed.");

  const readLead = async (id: string | null | undefined): Promise<LeadRef | null> => {
    if (!id) return null;
    const l = (await db.ref(`leads/${ctx.hotelId}/${id}`).get()).val() as Lead | null;
    return l ? { id: l.id, status: l.status, assignedTo: l.assignedTo } : null;
  };

  // The call's own lead first; otherwise the guest's open lead, so one guest doesn't collect duplicates.
  let lead = await readLead(call.leadId);
  let contactPhone: string | null = null;
  if (call.contactId) {
    if (!lead) {
      const indexedId = (await db.ref(`leadByContact/${ctx.hotelId}/${call.contactId}`).get()).val() as string | null;
      const indexed = await readLead(indexedId);
      if (indexed && OPEN_LEAD_STATUSES.includes(indexed.status)) lead = indexed;
    }
    const phone = (await db.ref(`contacts/${ctx.hotelId}/${call.contactId}/phone`).get()).val() as unknown;
    contactPhone = typeof phone === "string" && phone ? phone : null;
  }

  const plan = planInterestChange({
    hotelId: ctx.hotelId,
    call,
    outcome,
    lead,
    contactPhone,
    actor: { uid: ctx.user.uid, name: ctx.member.displayName, manager: ctx.member.role !== "staff", staff: ctx.member.role === "staff" },
    now: Date.now(),
    newLeadId: newKey(),
    noteId: newKey(),
  });
  if (!plan.ok) throw new HttpError(plan.status, plan.message);

  await db.ref().update(plan.updates);
  return ok({ outcome, leadId: plan.leadId ?? null, leadStatus: plan.leadStatus ?? null, note: plan.note ?? null });
});
