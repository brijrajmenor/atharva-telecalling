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

/* ------------------------------------------------------------------ */
/* Staff setting the guest's interest on a call (server)               */
/* ------------------------------------------------------------------ */

/** What staff can record about a call's guest: the lead type, not the call's connection status. */
export const INTEREST_OUTCOMES = ["interested", "callback_requested", "human_requested", "not_interested"] as const;
export type InterestOutcome = (typeof INTEREST_OUTCOMES)[number];

/** Lead status each interest maps to when it starts or reopens a lead. */
function leadStatusForInterest(outcome: InterestOutcome, call: Pick<CallRecord, "extracted">): LeadStatus {
  switch (outcome) {
    case "callback_requested":
      return "callback_requested";
    case "human_requested":
      return "follow_up_required";
    case "not_interested":
      return "not_interested";
    case "interested": {
      const b = call.extracted ?? {};
      return b.checkInDate && b.checkOutDate && (b.adults ?? 0) > 0 ? "qualified" : "interested";
    }
  }
}

/** Open lead statuses an interest may move a lead between; later stages belong to staff on the lead. */
const INTEREST_RANK: Partial<Record<LeadStatus, number>> = {
  new: 0,
  interested: 1,
  callback_requested: 1,
  follow_up_required: 1,
  qualified: 2,
};

export type InterestPlan =
  | { ok: true; updates: Record<string, unknown>; leadId?: string; leadStatus?: LeadStatus; note?: string }
  | { ok: false; status: 403 | 409; message: string };

/**
 * Plans one multi-path write for "this guest is interested / not interested":
 * - the call's outcome, who set it, and status `connected` (a conversation happened);
 * - the guest's lead: an existing one moves to match (never past booking stages, never
 *   un-confirming a booking), or a new one is created from the call when the guest is interested.
 * Test calls have no guest record, so they record the interest without a lead.
 */
export function planInterestChange(opts: {
  hotelId: string;
  call: CallRecord;
  outcome: InterestOutcome;
  /** The call's lead, or the guest's open lead if the call isn't linked yet. */
  lead: Pick<Lead, "id" | "status" | "assignedTo"> | null;
  contactPhone: string | null;
  actor: { uid: string; name?: string; manager: boolean; staff: boolean };
  now: number;
  newLeadId: string;
  noteId: string;
}): InterestPlan {
  const { hotelId, call, outcome, lead, actor, now } = opts;
  const c = `calls/${hotelId}/${call.id}`;
  const updates: Record<string, unknown> = {
    [`${c}/outcome`]: outcome,
    [`${c}/outcomeSetBy`]: dropUndefined({ uid: actor.uid, name: actor.name, at: now }),
    [`${c}/status`]: "connected",
    [`${c}/updatedAt`]: now,
  };
  const target = leadStatusForInterest(outcome, call);

  if (lead) {
    if (isLeadLocked({ manager: actor.manager, assignedTo: lead.assignedTo, uid: actor.uid })) {
      return { ok: false, status: 403, message: "This guest's lead is assigned to someone else. Only they or a manager can change it." };
    }
    if (lead.status === "booking_confirmed" && outcome === "not_interested") {
      return { ok: false, status: 409, message: "This guest's booking is confirmed. Undo it on the lead first if it was cancelled." };
    }
    let next: LeadStatus = lead.status;
    if (outcome === "not_interested") next = "not_interested";
    else if (lead.status === "not_interested" || lead.status === "closed") next = target;
    else if ((INTEREST_RANK[lead.status] ?? 99) <= 2) next = (INTEREST_RANK[target] ?? 0) >= (INTEREST_RANK[lead.status] ?? 0) ? target : lead.status;

    const l = `leads/${hotelId}/${lead.id}`;
    updates[`${c}/leadId`] = lead.id;
    if (next !== lead.status) {
      updates[`${l}/status`] = next;
      updates[`${l}/updatedAt`] = now;
      updates[`${l}/notes/${opts.noteId}`] = dropUndefined({
        text: `Status changed from ${lead.status.replace(/_/g, " ")} to ${next.replace(/_/g, " ")} from the call.`,
        by: actor.uid,
        byName: actor.name,
        at: now,
      });
    }
    return { ok: true, updates, leadId: lead.id, leadStatus: next };
  }

  if (outcome === "not_interested") return { ok: true, updates };

  const plan = planLeadFromCall({
    hotelId,
    draft: {
      id: opts.newLeadId,
      customerName: call.contactName ?? "Guest",
      status: target,
      source: "ai_call",
      assignedTo: actor.staff ? actor.uid : undefined,
      createdAt: now,
      updatedAt: now,
    },
    call,
    contactPhone: opts.contactPhone,
    indexed: null,
  });
  if (!plan.ok) {
    return {
      ok: true,
      updates,
      note: call.source === "test" ? "Saved. Test calls don't create leads." : `Saved, but no lead was created: ${plan.message}`,
    };
  }
  return { ok: true, updates: { ...updates, ...plan.updates }, leadId: plan.lead.id, leadStatus: target };
}
