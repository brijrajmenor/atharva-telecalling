/**
 * Domain model for Netcreators Voice, the hotel outbound calling platform.
 *
 * All records live in Firebase Realtime Database, scoped by hotel:
 *   /hotels/{hotelId}
 *   /hotelMembers/{hotelId}/{uid}
 *   /contacts/{hotelId}/{contactId}
 *   /campaigns/{hotelId}/{campaignId}
 *   /calls/{hotelId}/{callId}
 *   /leads/{hotelId}/{leadId}
 *   /followUps/{hotelId}/{followUpId}
 *   /agentConfigurations/{hotelId}/{configId}
 *   /suppressionList/{hotelId}/{phoneKey}
 *   /settings/{hotelId}
 * Server-only (never readable by clients):
 *   /contactPhoneIndex/{hotelId}/{phoneKey} -> contactId
 *   /leadByContact/{hotelId}/{contactId}    -> leadId
 *   /sarvamCampaignIndex/{sarvamCampaignId} -> { hotelId, campaignId }
 *   /webhookEvents/{eventKey}
 *
 * Timestamps are epoch milliseconds (number) unless noted.
 */

/* ------------------------------------------------------------------ */
/* Roles & membership                                                  */
/* ------------------------------------------------------------------ */

export const ROLES = ["admin", "manager", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  staff: "Reservations staff",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Full access, including AI agent, settings, team, and call minutes and cost.",
  manager: "Runs campaigns and manages contacts and leads.",
  staff: "Works assigned leads and follow-ups. Can view campaigns, calls and contacts.",
};

export interface UserProfile {
  email: string;
  displayName: string;
  hotels?: Record<string, true>;
  defaultHotelId?: string;
  /** Set by the bootstrap script. Only platform admins may create new hotels. */
  platformAdmin?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface HotelMember {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  addedAt: number;
  addedBy: string;
}

export interface Hotel {
  id: string;
  name: string;
  city?: string;
  timezone: string;
  contactPhone?: string;
  /** Hotels created by the seed script carry demo data and are labelled in the UI. */
  demo?: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------------------------------------------ */
/* Languages                                                           */
/* ------------------------------------------------------------------ */

/** Languages accepted by Sarvam as `initial_language_name` (LanguageName enum). */
export const SARVAM_LANGUAGES = [
  "English",
  "Hindi",
  "Bengali",
  "Gujarati",
  "Kannada",
  "Malayalam",
  "Marathi",
  "Odia",
  "Punjabi",
  "Tamil",
  "Telugu",
  "Assamese",
  "Sanskrit",
] as const;
export type SarvamLanguage = (typeof SARVAM_LANGUAGES)[number];

/* ------------------------------------------------------------------ */
/* Contacts                                                            */
/* ------------------------------------------------------------------ */

export const CONSENT_STATUSES = ["granted", "pending", "revoked", "unknown"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const CONSENT_LABELS: Record<ConsentStatus, string> = {
  granted: "Consent given",
  pending: "Awaiting consent",
  revoked: "Consent withdrawn",
  unknown: "Not recorded",
};

/** NDNC / DND registry status as recorded by the hotel (this app cannot query the TRAI registry). */
export const DND_STATUSES = ["not_checked", "clear", "registered"] as const;
export type DndStatus = (typeof DND_STATUSES)[number];

export const DND_LABELS: Record<DndStatus, string> = {
  not_checked: "Not checked",
  clear: "Not on NDNC",
  registered: "On NDNC registry",
};

export const CONTACT_SOURCES = [
  "website_enquiry",
  "phone_enquiry",
  "walk_in",
  "ota",
  "past_guest",
  "event",
  "referral",
  "other",
] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const CONTACT_SOURCE_LABELS: Record<ContactSource, string> = {
  website_enquiry: "Website enquiry",
  phone_enquiry: "Phone enquiry",
  walk_in: "Walk-in",
  ota: "Online travel agent",
  past_guest: "Past guest",
  event: "Event / exhibition",
  referral: "Referral",
  other: "Other",
};

export interface ConsentRecord {
  status: ConsentStatus;
  /** How consent was captured, e.g. "Website enquiry form checkbox". */
  method?: string;
  capturedAt?: number;
  recordedBy?: string;
  recordedAt?: number;
}

export type IneligibilityReason =
  | "no_consent"
  | "consent_revoked"
  | "suppressed"
  | "dnd_registered"
  | "invalid_phone"
  | "international_number";

export const INELIGIBILITY_LABELS: Record<IneligibilityReason, string> = {
  no_consent: "No recorded consent",
  consent_revoked: "Consent withdrawn",
  suppressed: "On suppression list",
  dnd_registered: "On NDNC registry",
  invalid_phone: "Invalid phone number",
  international_number: "Non-Indian number",
};

export interface Contact {
  id: string;
  fullName: string;
  /** E.164, e.g. +919876543210 */
  phone: string;
  email?: string;
  preferredLanguage?: SarvamLanguage;
  previousEnquiry?: string;
  source: ContactSource;
  consent: ConsentRecord;
  dndStatus: DndStatus;
  /** Denormalised for fast filtering; recomputed by the server on every write. */
  eligible: boolean;
  ineligibleReasons?: IneligibilityReason[];
  notes?: string;
  tags?: string[];
  lastContactedAt?: number;
  callCount?: number;
  lastOutcome?: CallOutcome;
  demo?: boolean;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
}

/* ------------------------------------------------------------------ */
/* Suppression list                                                    */
/* ------------------------------------------------------------------ */

export const SUPPRESSION_REASONS = [
  "opt_out",
  "dnd_registered",
  "wrong_number",
  "complaint",
  "manual",
] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

export const SUPPRESSION_REASON_LABELS: Record<SuppressionReason, string> = {
  opt_out: "Asked not to be called",
  dnd_registered: "On NDNC registry",
  wrong_number: "Wrong number",
  complaint: "Complaint",
  manual: "Added manually",
};

export interface SuppressionEntry {
  phone: string;
  reason: SuppressionReason;
  source: "call" | "manual" | "import";
  note?: string;
  callId?: string;
  contactId?: string;
  createdAt: number;
  createdBy: string;
}

/* ------------------------------------------------------------------ */
/* Agent configuration                                                 */
/* ------------------------------------------------------------------ */

export interface RoomCategory {
  name: string;
  description?: string;
  /** Free text, e.g. "From ₹6,500 + taxes, breakfast included". Leave empty if staff must confirm. */
  rateGuidance?: string;
}

export interface Faq {
  question: string;
  answer: string;
}

export interface AgentConfiguration {
  id: string;
  /** Internal label, e.g. "Reservations — English/Hindi". */
  label: string;
  agentName: string;
  hotelName: string;
  hotelIntroduction: string;
  primaryLanguage: SarvamLanguage;
  supportedLanguages: SarvamLanguage[];
  /** Voice display name as shown in the Sarvam voice catalog (configured in Sarvam). */
  voice: string;
  speakingStyle: string;
  greeting: string;
  conversationInstructions: string;
  questions: string[];
  facilities: string[];
  roomCategories: RoomCategory[];
  pricingInformation: string;
  faqs: Faq[];
  escalationInstructions: string;
  /** Sarvam identifiers, copied from the Sarvam dashboard after the agent is built there. */
  sarvam: {
    appId?: string;
    appVersion?: number;
    connectionId?: string;
    agentPhoneNumbers?: string[];
    /** Last time an admin confirmed the Sarvam agent matches this configuration. */
    syncedAt?: number;
  };
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
}

/* ------------------------------------------------------------------ */
/* Campaigns                                                           */
/* ------------------------------------------------------------------ */

export const CAMPAIGN_STATUSES = [
  "draft",
  "launching",
  "scheduled",
  "running",
  "paused",
  "completed",
  "stopped",
  "failed",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  draft: "Draft",
  launching: "Launching",
  scheduled: "Scheduled",
  running: "Running",
  paused: "Paused",
  completed: "Completed",
  stopped: "Stopped",
  failed: "Failed",
};

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface CampaignSchedule {
  /** ISO 8601 with offset */
  startAt: string;
  endAt: string;
  timezone: string;
  /** "HH:MM" 24h */
  allowedStartTime: string;
  allowedEndTime: string;
  allowedDays: Weekday[];
}

export type CampaignLanguageMode = "contact_preference" | SarvamLanguage;

export interface ContactSelection {
  mode: "all_eligible" | "filtered" | "selected";
  sources?: ContactSource[];
  languages?: SarvamLanguage[];
  contactIds?: Record<string, true>;
}

export interface CampaignStats {
  contactsQueued?: number;
  contactsExcluded?: number;
  /** Every dial attempt reported by Sarvam, retries included. */
  attempts?: number;
  /** Distinct guests dialled at least once. Progress is this against contactsQueued. */
  guestsDialled?: number;
  connected?: number;
  notConnected?: number;
  interested?: number;
  qualified?: number;
  callbacks?: number;
  optOuts?: number;
  totalDurationSec?: number;
  lastEventAt?: number;
}

export interface CampaignHistoryEntry {
  at: number;
  by: string;
  action: string;
  note?: string;
}

/**
 * Contacts are sent to Sarvam in batches, one batch per request, so no single serverless
 * invocation runs long. Progress is public to hotel members; the job itself is server-only.
 */
export interface CampaignLaunchProgress {
  totalBatches: number;
  /** Index of the next batch to upload; equals totalBatches when done. */
  nextBatch: number;
  /** Eligible contacts in the launch snapshot. */
  queued: number;
  /** Contacts Sarvam accepted. */
  uploaded: number;
  /** Contacts dropped at upload time because they became ineligible after the snapshot. */
  skipped: number;
  /** Earliest time Sarvam may start dialing (ISO). */
  startsAt: string;
  startedAt: number;
  completedAt?: number;
  lastError?: string;
}

/** A guest already queued in this campaign who has since opted out or been suppressed. */
export interface PendingExclusion {
  phoneMasked: string;
  contactId?: string;
  reason: SuppressionReason;
  at: number;
}

export interface Campaign {
  id: string;
  name: string;
  description?: string;
  /** Approved offer text the agent may repeat on calls. Fixed once guests are queued on Sarvam. */
  offer?: string;
  agentConfigId: string;
  contactSelection: ContactSelection;
  language: CampaignLanguageMode;
  schedule: CampaignSchedule;
  attemptsPerSecond: number;
  maxRetries: number;
  retryIntervalMinutes: number;
  retryOn: { noAnswer: boolean; busy: boolean; failed: boolean };
  status: CampaignStatus;
  sarvam?: {
    campaignId?: string;
    rawStatus?: string;
    cohorts?: Record<string, { name: string; size: number; createdAt: number }>;
    lastSyncedAt?: number;
    lastError?: string;
  };
  stats?: CampaignStats;
  launch?: CampaignLaunchProgress;
  /** Keyed by phone key. Must be excluded in the Sarvam dashboard (see docs/SARVAM-INTEGRATION.md). */
  pendingExclusions?: Record<string, PendingExclusion>;
  history?: Record<string, CampaignHistoryEntry>;
  demo?: boolean;
  launchedAt?: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
}

/* ------------------------------------------------------------------ */
/* Calls                                                               */
/* ------------------------------------------------------------------ */

/** Where the call record's state came from. */
export const CALL_STATUSES = [
  "dialing", // initiated by this app, no result from Sarvam yet (real-time, app-side)
  "connected", // post-call: answered and a conversation took place
  "no_answer",
  "busy",
  "failed",
] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  dialing: "Awaiting result",
  connected: "Connected",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
};

/** Business outcome of a call (derived from Sarvam output variables). */
export const CALL_OUTCOMES = [
  "interested",
  "callback_requested",
  "human_requested",
  "not_interested",
  "opted_out",
  "wrong_number",
  "no_conversation",
  "unknown",
] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  interested: "Interested",
  callback_requested: "Callback requested",
  human_requested: "Wants a person",
  not_interested: "Not interested",
  opted_out: "Opted out",
  wrong_number: "Wrong number",
  no_conversation: "No conversation",
  unknown: "Needs review",
};

export interface TranscriptTurn {
  role: "agent" | "user";
  text: string;
}

export interface BookingRequirements {
  checkInDate?: string;
  checkOutDate?: string;
  adults?: number;
  children?: number;
  rooms?: number;
  roomPreference?: string;
  budgetPerNight?: string;
  purposeOfVisit?: string;
  specialRequirements?: string;
  preferredLanguage?: string;
  callbackTime?: string;
  customerComments?: string;
}

export interface CallRecord {
  id: string;
  source: "campaign" | "test";
  campaignId?: string;
  contactId?: string;
  contactName?: string;
  phoneMasked: string;
  status: CallStatus;
  outcome: CallOutcome;
  /** "sarvam_output_variables" | "heuristic" | "none" */
  extractionSource?: "sarvam_output_variables" | "heuristic" | "none";
  durationSec?: number;
  startedAt?: number;
  endedAt?: number;
  /** When the dial was requested (app-side) or executed (Sarvam). */
  initiatedAt: number;
  retryAttempt?: number;
  language?: string;
  transcript?: TranscriptTurn[];
  extracted?: BookingRequirements;
  leadId?: string;
  /** Set when staff recorded the guest's interest on the call page, overriding the AI's outcome. */
  outcomeSetBy?: { uid: string; name?: string; at: number };
  sarvam: {
    attemptId?: string;
    interactionId?: string;
    campaignId?: string;
    cohortId?: string;
    appId?: string;
    appVersion?: number;
    agentPhoneNumber?: string;
    failureReason?: string;
    nextActionStatus?: string;
    completionStatus?: string;
    connectivityStatus?: string;
  };
  demo?: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------------------------------------------ */
/* Leads & follow-ups                                                  */
/* ------------------------------------------------------------------ */

export const LEAD_STATUSES = [
  "new",
  "interested",
  "qualified",
  "callback_requested",
  "follow_up_required",
  "booking_pending",
  "booking_confirmed",
  "not_interested",
  "closed",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  interested: "Interested",
  qualified: "Qualified",
  callback_requested: "Callback requested",
  follow_up_required: "Follow-up required",
  booking_pending: "Booking pending",
  booking_confirmed: "Booking confirmed",
  not_interested: "Not interested",
  closed: "Closed",
};

export const OPEN_LEAD_STATUSES: LeadStatus[] = [
  "new",
  "interested",
  "qualified",
  "callback_requested",
  "follow_up_required",
  "booking_pending",
];

export interface LeadNote {
  text: string;
  by: string;
  byName: string;
  at: number;
}

export interface Lead extends BookingRequirements {
  id: string;
  contactId?: string;
  customerName: string;
  phone: string;
  status: LeadStatus;
  source: "ai_call" | "manual";
  campaignId?: string;
  /** Call whose transcript produced this lead. */
  callId?: string;
  assignedTo?: string;
  nextFollowUpAt?: number;
  notes?: Record<string, LeadNote>;
  /** Booking confirmation is a deliberate staff action, recorded with who/when/reference. */
  bookingConfirmation?: { reference: string; confirmedBy: string; confirmedAt: number };
  demo?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface FollowUp {
  id: string;
  leadId: string;
  /** Copied from the lead when the follow-up is created, so lists don't need to load leads. Absent on older records. */
  customerName?: string;
  dueAt: number;
  assignedTo?: string;
  note?: string;
  status: "open" | "done" | "cancelled";
  createdAt: number;
  createdBy: string;
  completedAt?: number;
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export interface ComplianceChecklist {
  /** Hotel is registered as a telemarketer / principal entity on the DLT platform. */
  dltRegistered: boolean;
  /** The calling number series is appropriate for the call category (e.g. 140 promotional / 160 service). */
  numberEligibilityVerified: boolean;
  /** Contacts in campaigns have documented consent. */
  consentPolicyConfirmed: boolean;
  /** NDNC scrubbing is performed before upload (or contacts have explicit consent overriding preferences). */
  ndncProcessConfirmed: boolean;
  /** Agent states it is an AI assistant and discloses recording at call start. */
  aiAndRecordingDisclosureConfirmed: boolean;
  /** Vobiz / Sarvam policies reviewed. */
  providerPoliciesReviewed: boolean;
  verifiedBy?: string;
  verifiedByName?: string;
  verifiedAt?: number;
  notes?: string;
}

export interface HotelSettings {
  compliance?: ComplianceChecklist;
  /** Hotel policy window — always within the legal 09:00–21:00 window. */
  callingHours?: { start: string; end: string };
  recording?: { accessEnabled: boolean; retentionNote?: string };
  vobiz?: {
    phoneNumber?: string;
    connectionLabel?: string;
    status?: "not_configured" | "configured_in_sarvam" | "verified";
    verifiedAt?: number;
    notes?: string;
  };
  updatedAt?: number;
  updatedBy?: string;
}

/* ------------------------------------------------------------------ */
/* Webhook events (server-only audit)                                  */
/* ------------------------------------------------------------------ */

export interface WebhookEventRecord {
  kind: "campaign_attempt" | "instant_outbound";
  status: "processing" | "processed" | "failed" | "ignored";
  receivedAt: number;
  processedAt?: number;
  hotelId?: string;
  callId?: string;
  attempts: number;
  error?: string;
}
