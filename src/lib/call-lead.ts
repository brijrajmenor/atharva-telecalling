import { OPEN_LEAD_STATUSES, type CallRecord, type Lead, type LeadStatus } from "@/lib/domain/types";

/**
 * The link between a call and its lead. Pure functions, shared by the leads API
 * (creating a lead from a call) and the call screen (changing the lead's status).
 */

/* ------------------------------------------------------------------ */
/* Creating a lead from a call (server)                                */
/* ------------------------------------------------------------------ */

/** The parts of a call the planner reads. */
export type CallLinkSource = Pick<CallRecord, "id" | "contactId" | "campaignId" | "leadId" | "extracted">;

/** A manual lead as built from the form, before the call fills in what the form left out. */
export type LeadDraft = Omit<Lead, "phone"> & { phone?: string };

export type LeadFromCallPlan =
  | { ok: true; lead: Lead; updates: Record<string, unknown> }
  | { ok: false; status: 404 | 409 | 422; message: string };

/**
 * Plans the single multi-path write that creates a lead from a call and links both ways:
 * `leads/{hotelId}/{id}` (with callId), `calls/{hotelId}/{callId}/leadId`, and the
 * `leadByContact/{hotelId}/{contactId}` index the Sarvam webhook uses to find a guest's lead.
 *
 * The index is written when no lead is indexed for the guest, or when the indexed lead is gone
 * or no longer open. That is the same rule the webhook uses before it starts a new lead, so a
 * later call with this guest updates this lead instead of creating a duplicate.
 */
export function planLeadFromCall(opts: {
  hotelId: string;
  draft: LeadDraft;
  call: CallLinkSource | null;
  /** Phone on the call's guest record; null when the call has no guest or the record is gone. */
  contactPhone: string | null;
  /** The lead indexed for the call's guest. `status` is undefined when that lead no longer exists. */
  indexed: { leadId: string; status?: LeadStatus } | null;
}): LeadFromCallPlan {
  const { hotelId, draft, call, contactPhone, indexed } = opts;
  if (!call) return { ok: false, status: 404, message: "Call not found." };
  if (call.leadId) return { ok: false, status: 409, message: "This call already has a lead. Open it from the call instead." };
  if (draft.contactId && call.contactId && draft.contactId !== call.contactId) {
    return { ok: false, status: 422, message: "This call is with a different guest." };
  }

  const contactId = draft.contactId ?? call.contactId;
  const phone = draft.phone ?? contactPhone ?? undefined;
  if (!phone) {
    return {
      ok: false,
      status: 422,
      message: contactId
        ? "The guest's contact record no longer exists, so their number isn't available."
        : "This call has no guest record, so their number isn't available.",
    };
  }

  // Details the AI captured on the call come first; anything typed in the form wins.
  const lead = dropUndefined({
    ...(call.extracted ?? {}),
    ...dropUndefined(draft),
    phone,
    contactId,
    campaignId: draft.campaignId ?? call.campaignId,
    callId: call.id,
  }) as Lead;

  const updates: Record<string, unknown> = {
    [`leads/${hotelId}/${lead.id}`]: lead,
    [`calls/${hotelId}/${call.id}/leadId`]: lead.id,
    [`calls/${hotelId}/${call.id}/updatedAt`]: lead.createdAt,
  };
  if (contactId && shouldIndex(indexed)) updates[`leadByContact/${hotelId}/${contactId}`] = lead.id;
  return { ok: true, lead, updates };
}

function shouldIndex(indexed: { leadId: string; status?: LeadStatus } | null): boolean {
  return !indexed || !indexed.status || !OPEN_LEAD_STATUSES.includes(indexed.status);
}

/** RTDB rejects undefined values. */
function dropUndefined<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/* ------------------------------------------------------------------ */
/* Changing the lead's status (client)                                 */
/* ------------------------------------------------------------------ */

/**
 * Staff may change only their own or unassigned leads; managers and admins change any.
 * Mirrors the check in PATCH /api/hotels/{hotelId}/leads/{leadId}.
 */
export function isLeadLocked(opts: { manager: boolean; assignedTo?: string; uid?: string }): boolean {
  return !opts.manager && !!opts.assignedTo && opts.assignedTo !== opts.uid;
}

/**
 * What a status button has to do before it can save:
 * - `none`: already the status.
 * - `confirm_booking`: ask for the reservation reference (the API requires it).
 * - `undo_booking`: confirm first, because leaving "Booking confirmed" clears the booking record.
 * - `save`: save straight away.
 */
export type LeadStatusChange = "none" | "confirm_booking" | "undo_booking" | "save";

export function leadStatusChange(from: LeadStatus, to: LeadStatus): LeadStatusChange {
  if (from === to) return "none";
  if (to === "booking_confirmed") return "confirm_booking";
  if (from === "booking_confirmed") return "undo_booking";
  return "save";
}
