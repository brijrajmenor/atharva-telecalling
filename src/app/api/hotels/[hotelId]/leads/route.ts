import { planLeadFromCall, type LeadDraft } from "@/lib/call-lead";
import { leadCreateSchema } from "@/lib/domain/schemas";
import type { CallRecord, Lead, LeadStatus } from "@/lib/domain/types";
import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

/**
 * Manual lead, e.g. a guest who called the hotel back. With `callId` the lead is created from
 * that call: the call and the lead are linked both ways, and the guest's number, record and
 * captured stay details come from the call.
 */
export const POST = hotelRoute<{ hotelId: string }>(ALL_ROLES, async (request, ctx) => {
  const input = await parseJson(request, leadCreateSchema);
  if (input.status === "booking_confirmed") {
    throw new HttpError(422, "Create the lead first, then confirm the booking with its reservation reference.");
  }
  const db = adminDb();
  const id = newKey();
  const now = Date.now();
  const draft: LeadDraft = clean({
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

  if (!input.callId) {
    if (!draft.phone) throw new HttpError(422, "Phone number is required.");
    const lead: Lead = { ...draft, phone: draft.phone };
    await db.ref(`leads/${ctx.hotelId}/${id}`).set(lead);
    return ok(lead, { status: 201 });
  }

  const callId = assertKey(input.callId, "call");
  const call = (await db.ref(`calls/${ctx.hotelId}/${callId}`).get()).val() as CallRecord | null;
  const contactId = call && !call.leadId ? call.contactId : undefined;
  const [contactPhone, indexedId] = contactId
    ? await Promise.all([
        draft.phone ? Promise.resolve(null) : readString(`contacts/${ctx.hotelId}/${contactId}/phone`),
        readString(`leadByContact/${ctx.hotelId}/${contactId}`),
      ])
    : [null, null];
  const indexedStatus = indexedId ? ((await db.ref(`leads/${ctx.hotelId}/${indexedId}/status`).get()).val() as LeadStatus | null) : null;

  const plan = planLeadFromCall({
    hotelId: ctx.hotelId,
    draft,
    call,
    contactPhone,
    indexed: indexedId ? { leadId: indexedId, status: indexedStatus ?? undefined } : null,
  });
  if (!plan.ok) throw new HttpError(plan.status, plan.message);
  // One multi-path write: the lead, the call's link to it and the guest's lead index land together.
  await db.ref().update(plan.updates);
  return ok(plan.lead, { status: 201 });
});

async function readString(path: string): Promise<string | null> {
  const value = (await adminDb().ref(path).get()).val() as unknown;
  return typeof value === "string" && value ? value : null;
}
