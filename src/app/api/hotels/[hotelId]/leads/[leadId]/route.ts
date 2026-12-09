import { leadUpdateSchema } from "@/lib/domain/schemas";
import type { HotelMember, Lead } from "@/lib/domain/types";
import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";
import { settledValue } from "@/lib/server/settled";

type Params = { hotelId: string; leadId: string };

export const PATCH = hotelRoute<Params>(ALL_ROLES, async (request, ctx, params) => {
  const leadId = assertKey(params.leadId, "lead");
  const db = adminDb();
  const ref = db.ref(`leads/${ctx.hotelId}/${leadId}`);
  // The lead, the body and the new assignee's membership load together. Errors are still
  // reported in the original order: 404, invalid body, 403, then unknown assignee.
  const inputRead = parseJson(request, leadUpdateSchema);
  const [leadRead, inputResult, assigneeRead] = await Promise.allSettled([
    ref.get(),
    inputRead,
    inputRead.then((body) => (body.assignedTo ? db.ref(`hotelMembers/${ctx.hotelId}/${body.assignedTo}`).get() : null)),
  ]);
  const lead = settledValue(leadRead).val() as Lead | null;
  if (!lead) throw new HttpError(404, "Lead not found.");
  const input = settledValue(inputResult);

  const isStaff = ctx.member.role === "staff";
  if (isStaff && lead.assignedTo && lead.assignedTo !== ctx.user.uid) {
    throw new HttpError(403, "This lead is assigned to someone else.");
  }
  if (isStaff && input.assignedTo !== undefined && input.assignedTo !== ctx.user.uid) {
    throw new HttpError(403, "Only managers can assign leads to other people.");
  }
  if (input.assignedTo) {
    const member = settledValue(assigneeRead)?.val() as HotelMember | null | undefined;
    if (!member) throw new HttpError(422, "That person is not a member of this hotel.");
  }

  const now = Date.now();
  const updates: Record<string, unknown> = { updatedAt: now };
  const { bookingReference, status, assignedTo, ...fields } = input;
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) updates[key] = value;
  }
  if (assignedTo !== undefined) updates.assignedTo = assignedTo;

  if (status && status !== lead.status) {
    // A booking is confirmed only by a person, with a reservation reference — never by the AI.
    if (status === "booking_confirmed") {
      if (!bookingReference) {
        throw new HttpError(422, "Enter the reservation reference from your booking system to confirm this booking.");
      }
      updates.bookingConfirmation = { reference: bookingReference, confirmedBy: ctx.user.uid, confirmedAt: now };
    } else if (lead.status === "booking_confirmed") {
      updates.bookingConfirmation = null;
    }
    updates.status = status;
    updates[`notes/${newKey()}`] = {
      text: `Status changed from ${lead.status.replace(/_/g, " ")} to ${status.replace(/_/g, " ")}${bookingReference ? ` (ref ${bookingReference})` : ""}.`,
      by: ctx.user.uid,
      byName: ctx.member.displayName,
      at: now,
    };
  }

  await ref.update(updates);
  return ok({ updated: true });
});
