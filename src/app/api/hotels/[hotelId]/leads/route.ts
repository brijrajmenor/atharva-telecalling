import { leadCreateSchema } from "@/lib/domain/schemas";
import type { Lead } from "@/lib/domain/types";
import { ALL_ROLES, hotelRoute } from "@/lib/server/auth";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

/** Manual lead (e.g. a customer who called the hotel back). */
export const POST = hotelRoute<{ hotelId: string }>(ALL_ROLES, async (request, ctx) => {
  const input = await parseJson(request, leadCreateSchema);
  if (input.status === "booking_confirmed") {
    throw new HttpError(422, "Create the lead first, then confirm the booking with its reservation reference.");
  }
  const id = newKey();
  const now = Date.now();
  const lead: Lead = clean({
    id,
    customerName: input.customerName,
    phone: input.phone,
    contactId: input.contactId,
    status: input.status,
    source: "manual" as const,
    customerComments: input.customerComments,
    assignedTo: ctx.member.role === "staff" ? ctx.user.uid : undefined,
    createdAt: now,
    updatedAt: now,
  });
  await adminDb().ref(`leads/${ctx.hotelId}/${id}`).set(lead);
  return ok(lead, { status: 201 });
});
