import { describe, expect, it } from "vitest";
import {
  determineOutcome,
  extractBookingRequirements,
  leadStatusFor,
  mapConnectivityToCallStatus,
  mergeLeadStatus,
  normalizeTranscript,
  outcomeCreatesLead,
  toEpoch,
} from "@/lib/integrations/sarvam/mappers";
import { LEAD_STATUSES, CALL_OUTCOMES } from "@/lib/domain/types";

describe("call status", () => {
  it("maps Sarvam connectivity", () => {
    expect(mapConnectivityToCallStatus("connected", "completed")).toBe("connected");
    expect(mapConnectivityToCallStatus("busy", "completed")).toBe("busy");
    expect(mapConnectivityToCallStatus("no_answer", null)).toBe("no_answer");
    expect(mapConnectivityToCallStatus(undefined, "failed")).toBe("failed");
  });
});

describe("normalizeTranscript", () => {
  it("maps roles, prefers English text and drops empty turns", () => {
    expect(
      normalizeTranscript([
        { role: "agent", en_text: "Hello" },
        { role: "user", text: "Hi" },
        { role: "user", en_text: "  " },
      ]),
    ).toEqual([
      { role: "agent", text: "Hello" },
      { role: "user", text: "Hi" },
    ]);
    expect(normalizeTranscript(null)).toBeUndefined();
  });
});

describe("extractBookingRequirements", () => {
  it("reads output variables and ignores placeholders", () => {
    expect(
      extractBookingRequirements({
        check_in_date: "2026-12-24",
        check_out_date: "null",
        adults: "2 adults",
        children: "N/A",
        rooms: 1,
        budget_per_night: "₹8,000",
        callback_time: "not discussed",
      }),
    ).toEqual({ checkInDate: "2026-12-24", adults: 2, rooms: 1, budgetPerNight: "₹8,000" });
  });

  it("returns an empty object for nothing", () => {
    expect(extractBookingRequirements(undefined)).toEqual({});
  });
});

describe("determineOutcome", () => {
  const user = (text: string) => [{ role: "user" as const, text }];

  it("is no_conversation when the call didn't connect", () => {
    expect(determineOutcome({ connected: false, variables: { call_outcome: "interested" }, transcript: undefined })).toEqual({
      outcome: "no_conversation",
      source: "none",
    });
  });

  it("trusts Sarvam's call_outcome variable", () => {
    expect(determineOutcome({ connected: true, variables: { call_outcome: "Callback Requested" }, transcript: undefined })).toEqual({
      outcome: "callback_requested",
      source: "sarvam_output_variables",
    });
  });

  it("falls back to a conservative heuristic, opt-outs first", () => {
    expect(determineOutcome({ connected: true, variables: {}, transcript: user("Please don't call me again, not interested") }).outcome).toBe("opted_out");
    expect(determineOutcome({ connected: true, variables: {}, transcript: user("Sorry, wrong number") }).outcome).toBe("wrong_number");
    expect(determineOutcome({ connected: true, variables: {}, transcript: user("No thank you") }).outcome).toBe("not_interested");
    expect(determineOutcome({ connected: true, variables: { call_outcome: "maybe" }, transcript: user("Tell me more") })).toEqual({
      outcome: "unknown",
      source: "heuristic",
    });
  });
});

describe("lead rules", () => {
  it("never confirms a booking automatically", () => {
    for (const outcome of CALL_OUTCOMES) {
      expect(leadStatusFor(outcome, { checkInDate: "2026-12-24", checkOutDate: "2026-12-27", adults: 2 })).not.toBe("booking_confirmed");
    }
    for (const current of LEAD_STATUSES) {
      for (const proposed of LEAD_STATUSES.filter((s) => s !== "booking_confirmed")) {
        expect(mergeLeadStatus(current, proposed) === "booking_confirmed").toBe(current === "booking_confirmed");
      }
    }
  });

  it("marks interested guests with dates and party size as qualified", () => {
    expect(leadStatusFor("interested", { checkInDate: "a", checkOutDate: "b", adults: 2 })).toBe("qualified");
    expect(leadStatusFor("interested", { checkInDate: "a" })).toBe("interested");
    expect(leadStatusFor("human_requested", {})).toBe("follow_up_required");
  });

  it("only moves leads forward and never overrides staff decisions", () => {
    expect(mergeLeadStatus("new", "qualified")).toBe("qualified");
    expect(mergeLeadStatus("qualified", "interested")).toBe("qualified");
    expect(mergeLeadStatus("booking_pending", "qualified")).toBe("booking_pending");
    expect(mergeLeadStatus("not_interested", "interested")).toBe("not_interested");
  });

  it("creates leads only for interest or captured details", () => {
    expect(outcomeCreatesLead("interested", {})).toBe(true);
    expect(outcomeCreatesLead("not_interested", { adults: 2 })).toBe(false);
    expect(outcomeCreatesLead("opted_out", {})).toBe(false);
    expect(outcomeCreatesLead("unknown", { checkInDate: "2026-12-24" })).toBe(true);
    expect(outcomeCreatesLead("unknown", { customerComments: "hi" })).toBe(false);
  });
});

describe("toEpoch", () => {
  it("treats offset-less timestamps as UTC", () => {
    expect(toEpoch("2026-12-09T10:00:00")).toBe(Date.parse("2026-12-09T10:00:00Z"));
    expect(toEpoch("2026-12-09T15:30:00+05:30")).toBe(Date.parse("2026-12-09T10:00:00Z"));
    expect(toEpoch("garbage")).toBeUndefined();
  });
});
