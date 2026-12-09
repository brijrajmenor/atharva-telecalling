import { describe, expect, it } from "vitest";
import { planInterestChange, type InterestOutcome } from "@/lib/call-lead";
import type { CallRecord, Lead } from "@/lib/domain/types";

const call = (over: Partial<CallRecord> = {}): CallRecord =>
  ({
    id: "c1",
    source: "campaign",
    campaignId: "camp",
    contactId: "g1",
    contactName: "Rasil Menor",
    phoneMasked: "+91 98•••••222",
    status: "dialing",
    outcome: "unknown",
    initiatedAt: 1,
    sarvam: {},
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }) as CallRecord;

const plan = (outcome: InterestOutcome, opts: { c?: CallRecord; lead?: Pick<Lead, "id" | "status" | "assignedTo"> | null; staff?: boolean; phone?: string | null } = {}) =>
  planInterestChange({
    hotelId: "h",
    call: opts.c ?? call(),
    outcome,
    lead: opts.lead ?? null,
    contactPhone: opts.phone === undefined ? "+919800000222" : opts.phone,
    actor: { uid: "u1", name: "Brijraj", manager: !opts.staff, staff: !!opts.staff },
    now: 100,
    newLeadId: "L-new",
    noteId: "n1",
  });

describe("planInterestChange", () => {
  it("records the interest, who set it, and marks the call connected", () => {
    const p = plan("interested");
    expect(p.ok && p.updates).toMatchObject({
      "calls/h/c1/outcome": "interested",
      "calls/h/c1/status": "connected",
      "calls/h/c1/outcomeSetBy": { uid: "u1", name: "Brijraj", at: 100 },
    });
  });

  it("creates a qualified lead from the call when the stay details are known", () => {
    const p = plan("interested", { c: call({ extracted: { checkInDate: "2026-12-23", checkOutDate: "2026-12-29", adults: 1 } }) });
    expect(p.ok && p.leadStatus).toBe("qualified");
    expect(p.ok && p.updates["leads/h/L-new"]).toMatchObject({ status: "qualified", source: "ai_call", phone: "+919800000222", checkInDate: "2026-12-23" });
    expect(p.ok && p.updates["calls/h/c1/leadId"]).toBe("L-new");
  });

  it("records interest on test calls without creating a lead", () => {
    const p = plan("interested", { c: call({ source: "test", contactId: undefined }), phone: null });
    expect(p.ok && p.leadId).toBeUndefined();
    expect(p.ok && p.note).toMatch(/Test calls don't create leads/);
  });

  it("closes the guest's open lead as not interested, and reopens it later", () => {
    const closed = plan("not_interested", { lead: { id: "L1", status: "qualified" } });
    expect(closed.ok && closed.updates["leads/h/L1/status"]).toBe("not_interested");
    const reopened = plan("callback_requested", { lead: { id: "L1", status: "not_interested" } });
    expect(reopened.ok && reopened.updates["leads/h/L1/status"]).toBe("callback_requested");
  });

  it("doesn't create a lead for a not-interested guest", () => {
    const p = plan("not_interested");
    expect(p.ok && Object.keys(p.updates).some((k) => k.startsWith("leads/"))).toBe(false);
  });

  it("never moves a lead backwards or past staff stages", () => {
    const q = plan("interested", { lead: { id: "L1", status: "qualified" } });
    expect(q.ok && q.leadStatus).toBe("qualified");
    const pending = plan("callback_requested", { lead: { id: "L1", status: "booking_pending" } });
    expect(pending.ok && pending.leadStatus).toBe("booking_pending");
  });

  it("refuses to undo a confirmed booking or change someone else's lead", () => {
    expect(plan("not_interested", { lead: { id: "L1", status: "booking_confirmed" } })).toMatchObject({ ok: false, status: 409 });
    expect(plan("interested", { lead: { id: "L1", status: "new", assignedTo: "someone" }, staff: true })).toMatchObject({ ok: false, status: 403 });
  });
});
