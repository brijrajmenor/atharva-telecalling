import { describe, expect, it } from "vitest";
import { isLeadLocked, leadStatusChange, planLeadFromCall, type CallLinkSource, type LeadDraft } from "@/lib/call-lead";
import { leadCreateSchema } from "@/lib/domain/schemas";
import { LEAD_STATUSES } from "@/lib/domain/types";

const HOTEL = "h1";
const NOW = 1_800_000_000_000;

const draft: LeadDraft = {
  id: "lead1",
  customerName: "Asha Rao",
  status: "new",
  source: "manual",
  createdAt: NOW,
  updatedAt: NOW,
};

const call: CallLinkSource = {
  id: "att_1",
  contactId: "c1",
  campaignId: "cmp1",
  extracted: { checkInDate: "2026-12-24", adults: 2, customerComments: "Wants a lake view" },
};

function plan(overrides: Partial<Parameters<typeof planLeadFromCall>[0]> = {}) {
  return planLeadFromCall({ hotelId: HOTEL, draft, call, contactPhone: "+919876543210", indexed: null, ...overrides });
}

describe("planLeadFromCall", () => {
  it("creates the lead, links the call and indexes the guest in one write", () => {
    const result = plan();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lead).toEqual({
      ...draft,
      phone: "+919876543210",
      contactId: "c1",
      campaignId: "cmp1",
      callId: "att_1",
      checkInDate: "2026-12-24",
      adults: 2,
      customerComments: "Wants a lake view",
    });
    expect(result.updates).toEqual({
      "leads/h1/lead1": result.lead,
      "calls/h1/att_1/leadId": "lead1",
      "calls/h1/att_1/updatedAt": NOW,
      "leadByContact/h1/c1": "lead1",
    });
  });

  it("uses the same index path the webhook reads", () => {
    const result = plan();
    expect(result.ok && Object.keys(result.updates)).toContain(`leadByContact/${HOTEL}/${call.contactId}`);
  });

  it("lets typed fields win over what the AI captured", () => {
    const result = plan({ draft: { ...draft, customerComments: "Called back about Diwali", phone: "+919811111111" } });
    expect(result.ok && result.lead.customerComments).toBe("Called back about Diwali");
    expect(result.ok && result.lead.phone).toBe("+919811111111");
  });

  it("ignores undefined draft fields instead of wiping captured details", () => {
    const result = plan({ draft: { ...draft, customerComments: undefined } });
    expect(result.ok && result.lead.customerComments).toBe("Wants a lake view");
    expect(result.ok && Object.values(result.lead).includes(undefined)).toBe(false);
  });

  it("leaves the index alone when the guest already has an open lead", () => {
    const result = plan({ indexed: { leadId: "older", status: "interested" } });
    expect(result.ok && result.updates).not.toHaveProperty("leadByContact/h1/c1");
    expect(result.ok && result.updates["calls/h1/att_1/leadId"]).toBe("lead1");
  });

  it("re-points the index when the indexed lead is closed or gone, as the webhook would", () => {
    for (const indexed of [
      { leadId: "older", status: "closed" as const },
      { leadId: "older", status: "booking_confirmed" as const },
      { leadId: "older", status: "not_interested" as const },
      { leadId: "missing" },
    ]) {
      const result = plan({ indexed });
      expect(result.ok && result.updates["leadByContact/h1/c1"]).toBe("lead1");
    }
  });

  it("rejects a call that already has a lead with 409", () => {
    expect(plan({ call: { ...call, leadId: "existing" } })).toMatchObject({ ok: false, status: 409 });
  });

  it("rejects a missing call with 404", () => {
    expect(plan({ call: null })).toMatchObject({ ok: false, status: 404 });
  });

  it("rejects a guest that does not match the call", () => {
    expect(plan({ draft: { ...draft, contactId: "someone-else" } })).toMatchObject({ ok: false, status: 422 });
  });

  it("needs a number from the form or the guest record", () => {
    expect(plan({ contactPhone: null })).toMatchObject({ ok: false, status: 422, message: expect.stringContaining("no longer exists") });
    expect(plan({ call: { ...call, contactId: undefined }, contactPhone: null })).toMatchObject({
      ok: false,
      status: 422,
      message: expect.stringContaining("no guest record"),
    });
  });

  it("links a call without a guest when the form gives the number, without indexing", () => {
    const result = plan({ call: { id: "test_1" }, contactPhone: null, draft: { ...draft, phone: "+919876543210" } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lead.contactId).toBeUndefined();
    expect(Object.keys(result.updates).some((k) => k.startsWith("leadByContact/"))).toBe(false);
  });
});

describe("leadCreateSchema", () => {
  it("accepts a call id in place of the phone number", () => {
    const parsed = leadCreateSchema.safeParse({ customerName: "Guest", callId: "att_1-x" });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ status: "new", callId: "att_1-x" });
  });

  it("still requires a phone number without a call", () => {
    const parsed = leadCreateSchema.safeParse({ customerName: "Guest" });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => i.path[0])).toContain("phone");
  });

  it("still validates a phone number when one is sent", () => {
    expect(leadCreateSchema.safeParse({ customerName: "Guest", phone: "" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ customerName: "Guest", phone: "12" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ customerName: "Guest", phone: "98765 43210" }).data?.phone).toBe("+919876543210");
  });

  it("reports the name and phone together for the new-lead form", () => {
    const parsed = leadCreateSchema.safeParse({ customerName: "", phone: "" });
    const paths = parsed.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("customerName");
    expect(paths).toContain("phone");
  });

  it("rejects call ids that are not safe database keys", () => {
    for (const callId of ["a/b", "a.b", "", "x".repeat(129)]) {
      expect(leadCreateSchema.safeParse({ customerName: "Guest", callId }).success).toBe(false);
    }
  });
});

describe("isLeadLocked", () => {
  it("locks staff out of a lead assigned to someone else", () => {
    expect(isLeadLocked({ manager: false, assignedTo: "u2", uid: "u1" })).toBe(true);
  });
  it("lets staff change their own or unassigned leads", () => {
    expect(isLeadLocked({ manager: false, assignedTo: "u1", uid: "u1" })).toBe(false);
    expect(isLeadLocked({ manager: false, uid: "u1" })).toBe(false);
  });
  it("never locks managers and admins", () => {
    expect(isLeadLocked({ manager: true, assignedTo: "u2", uid: "u1" })).toBe(false);
  });
});

describe("leadStatusChange", () => {
  it("does nothing for the current status", () => {
    for (const s of LEAD_STATUSES) expect(leadStatusChange(s, s)).toBe("none");
  });
  it("asks for a reservation reference before confirming a booking", () => {
    expect(leadStatusChange("booking_pending", "booking_confirmed")).toBe("confirm_booking");
    expect(leadStatusChange("new", "booking_confirmed")).toBe("confirm_booking");
  });
  it("confirms before leaving a confirmed booking", () => {
    expect(leadStatusChange("booking_confirmed", "closed")).toBe("undo_booking");
    expect(leadStatusChange("booking_confirmed", "booking_pending")).toBe("undo_booking");
  });
  it("saves other changes straight away", () => {
    expect(leadStatusChange("new", "interested")).toBe("save");
    expect(leadStatusChange("interested", "not_interested")).toBe("save");
  });
});
