import { describe, expect, it } from "vitest";
import {
  determineOutcome,
  extractBookingRequirements,
  leadStatusFor,
  normalizeAgentVariables,
  outcomeCreatesLead,
  parseDeclaredOutcome,
} from "@/lib/integrations/sarvam/mappers";
import type { TranscriptTurn } from "@/lib/domain/types";

const turns = (pairs: [TranscriptTurn["role"], string][]): TranscriptTurn[] => pairs.map(([role, text]) => ({ role, text }));

/** A real Hotel Atharva call (Dec 2026): Hindi with Gujarati and Telugu slips, no call_outcome returned. */
const ATHARVA_CALL = turns([
  ["agent", "Hi, this is Aisha calling on behalf of Hotel Atharva."],
  ["user", "Yes."],
  ["agent", "Am I speaking with Rasil Menor, please?"],
  ["user", "Yes, yes."],
  ["agent", "So, I was wondering, are you planning a stay at Atharva, or maybe still looking at your trip?"],
  ["user", "Yeah."],
  ["agent", "Could you please tell me which dates you are planning your stay?"],
  ["user", "जी आप हिंदी में बोलेंगे।"],
  ["agent", "जी, बिल्कुल। आप अपनी stay के लिए कौन सी dates प्लान कर रहे हैं?"],
  ["user", "23 23 ડિસેમ્બર."],
  ["agent", "ठीक है, तेईस दिसंबर। और check-out किस तारीख़ को करेंगे?"],
  ["user", "आपका कुछ पैकेज है क्या?"],
  ["agent", "क्या आप मुझे check-out की तारीख़ बता सकते हैं?"],
  ["user", "ఉన్నత ఇస్తారు."],
  ["user", "29।"],
  ["user", "हाँ ठीक है।"],
  ["agent", "अच्छा, तो आपके साथ और कितने adults और बच्चे रुकने वाले हैं?"],
  ["user", "एक एडल्ट और।"],
  ["user", "नहीं।"],
  ["agent", "तो आपको कुल कितने rooms चाहिए होंगे?"],
  ["user", "वन रूम।"],
  ["user", "अब लेना चाहेंगे?"],
  ["user", "लेजर।"],
  ["user", "नहीं फिलहाल तो नहीं।"],
  ["user", "हम्म, करेक्ट।"],
]);

describe("Atharva call that came out 'unknown'", () => {
  it("is interested from the guest's own words when Sarvam returns no variables", () => {
    expect(determineOutcome({ connected: true, variables: {}, transcript: ATHARVA_CALL })).toEqual({
      outcome: "interested",
      source: "heuristic",
    });
  });

  it("is interested, and a qualified lead, when Sarvam extracted the stay but no call_outcome", () => {
    const variables = { "Check In Date": "2026-12-23", check_out_date: "2026-12-29", adults: "1", rooms: "1", purpose_of_visit: "leisure" };
    const { outcome } = determineOutcome({ connected: true, variables, transcript: ATHARVA_CALL });
    const booking = extractBookingRequirements(variables);
    expect(outcome).toBe("interested");
    expect(outcomeCreatesLead(outcome, booking)).toBe(true);
    expect(leadStatusFor(outcome, booking)).toBe("qualified");
  });
});

describe("parseDeclaredOutcome", () => {
  it("accepts close wording from the agent", () => {
    expect(parseDeclaredOutcome("Interested.")).toBe("interested");
    expect(parseDeclaredOutcome("Hot lead")).toBe("interested");
    expect(parseDeclaredOutcome("interested_in_booking")).toBe("interested");
    expect(parseDeclaredOutcome("Not Interested")).toBe("not_interested");
    expect(parseDeclaredOutcome("call back later")).toBe("callback_requested");
    expect(parseDeclaredOutcome("Opted-out")).toBe("opted_out");
    expect(parseDeclaredOutcome("voicemail")).toBe("no_conversation");
    expect(parseDeclaredOutcome("maybe")).toBeUndefined();
    expect(parseDeclaredOutcome("")).toBeUndefined();
  });

  it("reads a call_outcome typed with spaces or wrapped in an object", () => {
    expect(normalizeAgentVariables({ "Call Outcome": { value: "interested" } })).toEqual({ call_outcome: "interested" });
    expect(determineOutcome({ connected: true, variables: { "Call Outcome": "Hot Lead" }, transcript: undefined })).toEqual({
      outcome: "interested",
      source: "sarvam_output_variables",
    });
  });
});

describe("fallback safety", () => {
  it("still lets opt-outs and wrong numbers win over booking details", () => {
    const variables = { check_in_date: "2026-12-23", check_out_date: "2026-12-29", adults: "2" };
    const said = (text: string) => turns([["user", text]]);
    expect(determineOutcome({ connected: true, variables, transcript: said("Please don't call me again") }).outcome).toBe("opted_out");
    expect(determineOutcome({ connected: true, variables, transcript: said("Sorry, wrong number") }).outcome).toBe("wrong_number");
  });

  it("does not count the agent's own questions as booking signals", () => {
    const t = turns([
      ["agent", "Which dates in December, how many adults and how many rooms would you like to book?"],
      ["user", "Hmm, okay."],
    ]);
    expect(determineOutcome({ connected: true, variables: {}, transcript: t }).outcome).toBe("unknown");
  });

  it("needs two kinds of booking signal, not one", () => {
    expect(determineOutcome({ connected: true, variables: {}, transcript: turns([["user", "Maybe in December"]]) }).outcome).toBe("unknown");
    expect(
      determineOutcome({ connected: true, variables: {}, transcript: turns([["user", "December 23, two adults"]]) }).outcome,
    ).toBe("interested");
  });
});
