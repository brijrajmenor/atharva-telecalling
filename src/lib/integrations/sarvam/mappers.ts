import { CALL_OUTCOME_VALUES } from "@/config/agent/output-variables";
import type {
  BookingRequirements,
  CallOutcome,
  CallStatus,
  CampaignStatus,
  LeadStatus,
  TranscriptTurn,
} from "@/lib/domain/types";
import type { SarvamCampaignStatus } from "./types";

/* ------------------------------------------------------------------ */
/* Status mapping                                                      */
/* ------------------------------------------------------------------ */

export function mapSarvamCampaignStatus(status: SarvamCampaignStatus | string): CampaignStatus {
  switch (status) {
    case "scheduled":
      return "scheduled";
    case "active":
      return "running";
    case "paused":
      return "paused";
    case "ended":
      return "completed";
    case "cancelled":
      return "stopped";
    default:
      return "failed";
  }
}

/** Campaign webhook: `connectivity_status` is connected | busy | no_answer | failed | null. */
export function mapConnectivityToCallStatus(
  connectivity: string | null | undefined,
  completion: string | null | undefined,
): CallStatus {
  switch (connectivity) {
    case "connected":
      return "connected";
    case "busy":
      return "busy";
    case "no_answer":
      return "no_answer";
    case "failed":
      return "failed";
    default:
      return completion === "completed" ? "connected" : "failed";
  }
}

/** Instant outbound webhook: `status` is connected | no_answer | busy | failed. */
export function mapInstantStatus(status: string): CallStatus {
  if (status === "connected" || status === "no_answer" || status === "busy") return status;
  return "failed";
}

/* ------------------------------------------------------------------ */
/* Transcript                                                          */
/* ------------------------------------------------------------------ */

const MAX_TURNS = 400;
const MAX_TURN_CHARS = 2000;

export function normalizeTranscript(
  turns: { role: string; en_text?: string | null; text?: string | null }[] | null | undefined,
): TranscriptTurn[] | undefined {
  if (!turns?.length) return undefined;
  return turns
    .slice(0, MAX_TURNS)
    .map((t) => ({
      role: t.role === "user" ? ("user" as const) : ("agent" as const),
      text: String(t.en_text ?? t.text ?? "").slice(0, MAX_TURN_CHARS),
    }))
    .filter((t) => t.text.trim().length > 0);
}

/* ------------------------------------------------------------------ */
/* Output variables → booking requirements                             */
/* ------------------------------------------------------------------ */

function str(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const s = String(value).trim();
  if (!s || /^(null|none|n\/a|na|unknown|not discussed|-)$/i.test(s)) return undefined;
  return s.slice(0, 500);
}

function int(value: unknown): number | undefined {
  const s = str(value);
  if (!s) return undefined;
  const match = /\d{1,3}/.exec(s);
  if (!match) return undefined;
  const n = Number(match[0]);
  return Number.isFinite(n) && n >= 0 && n <= 500 ? n : undefined;
}

export function extractBookingRequirements(vars: Record<string, unknown> | null | undefined): BookingRequirements {
  const v = vars ?? {};
  const out: BookingRequirements = {
    checkInDate: str(v.check_in_date),
    checkOutDate: str(v.check_out_date),
    adults: int(v.adults),
    children: int(v.children),
    rooms: int(v.rooms),
    roomPreference: str(v.room_preference),
    budgetPerNight: str(v.budget_per_night),
    purposeOfVisit: str(v.purpose_of_visit),
    specialRequirements: str(v.special_requirements),
    preferredLanguage: str(v.preferred_language),
    callbackTime: str(v.callback_time),
    customerComments: str(v.customer_comments),
  };
  // Drop undefined keys so RTDB writes stay clean.
  return Object.fromEntries(Object.entries(out).filter(([, val]) => val !== undefined)) as BookingRequirements;
}

export function hasBookingDetails(b: BookingRequirements): boolean {
  return Object.keys(b).some((k) => k !== "preferredLanguage" && k !== "customerComments");
}

/** "Qualified" = enough detail for reservations staff to quote: stay dates and party size. */
export function isQualified(b: BookingRequirements): boolean {
  return !!b.checkInDate && !!b.checkOutDate && (b.adults ?? 0) > 0;
}

/* ------------------------------------------------------------------ */
/* Outcome                                                             */
/* ------------------------------------------------------------------ */

const OPT_OUT_PATTERNS = [
  /\b(do not|don't|dont|never)\s+(call|contact|phone|ring)\s+(me|us|this number)\b/i,
  /\bremove (my|this) (number|name)\b/i,
  /\b(stop|quit) (calling|contacting)\b/i,
  /\bunsubscribe\b/i,
  /\bput (me|my number) on (the )?(dnd|do not disturb|do not call)\b/i,
];
const WRONG_NUMBER_PATTERNS = [/\bwrong number\b/i, /\bno one (by|named) that name\b/i, /\byou have the wrong\b/i];
const NOT_INTERESTED_PATTERNS = [/\bnot interested\b/i, /\bno,? thank(s| you)\b/i, /\bnot (planning|looking)\b/i];

/**
 * Returns the call outcome. Prefers Sarvam's post-call `call_outcome` output variable.
 * If the agent has no such variable configured, falls back to a conservative keyword
 * heuristic over what the customer said. Heuristic results are flagged for staff review.
 */
export function determineOutcome(opts: {
  connected: boolean;
  variables: Record<string, unknown> | null | undefined;
  transcript: TranscriptTurn[] | undefined;
}): { outcome: CallOutcome; source: "sarvam_output_variables" | "heuristic" | "none" } {
  if (!opts.connected) return { outcome: "no_conversation", source: "none" };

  const declared = str(opts.variables?.call_outcome)?.toLowerCase().replace(/[\s-]+/g, "_");
  if (declared && (CALL_OUTCOME_VALUES as readonly string[]).includes(declared)) {
    return { outcome: declared as CallOutcome, source: "sarvam_output_variables" };
  }

  const userText = (opts.transcript ?? [])
    .filter((t) => t.role === "user")
    .map((t) => t.text)
    .join(" \n ");
  if (!userText.trim()) return { outcome: "no_conversation", source: "heuristic" };
  if (OPT_OUT_PATTERNS.some((p) => p.test(userText))) return { outcome: "opted_out", source: "heuristic" };
  if (WRONG_NUMBER_PATTERNS.some((p) => p.test(userText))) return { outcome: "wrong_number", source: "heuristic" };
  if (NOT_INTERESTED_PATTERNS.some((p) => p.test(userText))) return { outcome: "not_interested", source: "heuristic" };
  return { outcome: "unknown", source: "heuristic" };
}

/** Whether an outcome should create or update a lead. */
export function outcomeCreatesLead(outcome: CallOutcome, booking: BookingRequirements): boolean {
  return (
    outcome === "interested" ||
    outcome === "callback_requested" ||
    outcome === "human_requested" ||
    (outcome === "unknown" && hasBookingDetails(booking))
  );
}

/**
 * Initial lead status for an AI-call outcome. Never returns `booking_confirmed`:
 * a booking is only confirmed by staff with a reservation reference.
 */
export function leadStatusFor(outcome: CallOutcome, booking: BookingRequirements): LeadStatus {
  if (outcome === "callback_requested") return "callback_requested";
  if (outcome === "human_requested") return "follow_up_required";
  if (outcome === "interested") return isQualified(booking) ? "qualified" : "interested";
  return "new";
}

/** Lead statuses that an automated update is allowed to move a lead from. */
export const AUTO_UPDATABLE_LEAD_STATUSES: LeadStatus[] = ["new", "interested", "callback_requested", "follow_up_required"];

/** Status progression rank — automation only ever moves a lead forward. */
const RANK: Partial<Record<LeadStatus, number>> = {
  new: 0,
  interested: 1,
  callback_requested: 1,
  follow_up_required: 1,
  qualified: 2,
};

export function mergeLeadStatus(current: LeadStatus, proposed: LeadStatus): LeadStatus {
  if (!AUTO_UPDATABLE_LEAD_STATUSES.includes(current)) return current;
  return (RANK[proposed] ?? 0) >= (RANK[current] ?? 0) ? proposed : current;
}

/** Parses an ISO 8601 timestamp to epoch ms. Sarvam sends UTC without offset in some fields. */
export function toEpoch(iso: string | null | undefined): number | undefined {
  if (!iso) return undefined;
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const ms = Date.parse(withZone);
  return Number.isNaN(ms) ? undefined : ms;
}
