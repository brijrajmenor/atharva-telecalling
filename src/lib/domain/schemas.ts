import { z } from "zod";
import { isValidTime, isWindowInside, LEGAL_CALLING_WINDOW } from "@/lib/compliance";
import { parseIndianPhone } from "@/lib/phone";
import {
  CONSENT_STATUSES,
  CONTACT_SOURCES,
  DND_STATUSES,
  LEAD_STATUSES,
  ROLES,
  SARVAM_LANGUAGES,
  SUPPRESSION_REASONS,
  WEEKDAYS,
} from "./types";

/**
 * Input schemas shared by forms (client) and route handlers (server).
 * The server always re-validates; client validation is for feedback only.
 */

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const indianPhoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required.")
  .transform((value, ctx) => {
    const parsed = parseIndianPhone(value);
    if (!parsed.ok) {
      ctx.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    return parsed.e164;
  });

export const languageSchema = z.enum(SARVAM_LANGUAGES);

/* ---------------- Contacts ---------------- */

export const contactInputSchema = z.object({
  fullName: trimmed(120).min(1, "Name is required."),
  phone: indianPhoneSchema,
  email: z
    .union([z.literal(""), z.email("Enter a valid email address.").max(200)])
    .optional()
    .transform((v) => (v ? v.toLowerCase() : undefined)),
  preferredLanguage: languageSchema.optional(),
  previousEnquiry: optionalText(500),
  source: z.enum(CONTACT_SOURCES),
  consentStatus: z.enum(CONSENT_STATUSES),
  consentMethod: optionalText(200),
  consentCapturedAt: z.number().int().positive().optional(),
  dndStatus: z.enum(DND_STATUSES),
  notes: optionalText(2000),
});
export type ContactInput = z.input<typeof contactInputSchema>;

export const contactUpdateSchema = contactInputSchema.partial();

export const contactImportSchema = z.object({
  duplicateStrategy: z.enum(["skip", "update"]),
  /** Applied when a row has no consent column value. */
  defaultConsent: z.object({
    status: z.enum(CONSENT_STATUSES),
    method: optionalText(200),
  }),
  defaultSource: z.enum(CONTACT_SOURCES),
  rows: z
    .array(
      z.object({
        fullName: z.string().max(200),
        phone: z.string().max(40),
        email: z.string().max(200).optional(),
        preferredLanguage: z.string().max(40).optional(),
        previousEnquiry: z.string().max(1000).optional(),
        source: z.string().max(40).optional(),
        consentStatus: z.string().max(40).optional(),
        dndStatus: z.string().max(40).optional(),
        notes: z.string().max(2000).optional(),
      }),
    )
    .min(1)
    .max(5000),
});
export type ContactImportInput = z.infer<typeof contactImportSchema>;

/* ---------------- Suppression ---------------- */

export const suppressionInputSchema = z.object({
  phone: indianPhoneSchema,
  reason: z.enum(SUPPRESSION_REASONS),
  note: optionalText(500),
});

/* ---------------- Agent configuration ---------------- */

export const agentConfigSchema = z.object({
  label: trimmed(80).min(1, "Give this configuration a name."),
  agentName: trimmed(40).min(1, "Agent name is required."),
  hotelName: trimmed(120).min(1, "Hotel name is required."),
  hotelIntroduction: trimmed(2000),
  primaryLanguage: languageSchema,
  supportedLanguages: z.array(languageSchema).min(1, "Pick at least one language."),
  voice: trimmed(80),
  speakingStyle: trimmed(600),
  greeting: trimmed(800).min(1, "Greeting is required."),
  conversationInstructions: trimmed(4000),
  questions: z.array(trimmed(240)).max(20),
  facilities: z.array(trimmed(200)).max(40),
  roomCategories: z
    .array(
      z.object({
        name: trimmed(80).min(1),
        description: optionalText(400),
        rateGuidance: optionalText(200),
      }),
    )
    .max(20),
  pricingInformation: trimmed(2000),
  faqs: z.array(z.object({ question: trimmed(300).min(1), answer: trimmed(1000).min(1) })).max(30),
  escalationInstructions: trimmed(1500),
  sarvam: z.object({
    appId: optionalText(120),
    appVersion: z.number().int().min(1).optional(),
    connectionId: optionalText(120),
    agentPhoneNumbers: z.array(indianPhoneSchema).max(20).optional(),
  }),
});
export type AgentConfigInput = z.input<typeof agentConfigSchema>;

/* ---------------- Campaigns ---------------- */

const timeSchema = z.string().refine(isValidTime, "Use 24-hour HH:MM.");

export const campaignScheduleSchema = z
  .object({
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    timezone: z.string().min(1).max(64),
    allowedStartTime: timeSchema,
    allowedEndTime: timeSchema,
    allowedDays: z.array(z.enum(WEEKDAYS)).min(1, "Pick at least one day."),
  })
  .refine((s) => Date.parse(s.endAt) > Date.parse(s.startAt), {
    message: "End must be after start.",
    path: ["endAt"],
  })
  .refine((s) => isWindowInside(s.allowedStartTime, s.allowedEndTime, LEGAL_CALLING_WINDOW), {
    message: "Calling hours must fall within 09:00–21:00 (TRAI) and end after they start.",
    path: ["allowedEndTime"],
  });

export const campaignInputSchema = z.object({
  /** Sarvam allows letters, digits, spaces, hyphens and underscores, max 50. */
  name: trimmed(50)
    .min(3, "Use at least 3 characters.")
    .regex(/^[\w\- ]+$/, "Use letters, numbers, spaces, hyphens or underscores."),
  description: optionalText(150),
  /** Approved offer the agent may mention on this campaign's calls (sent as the campaign_offer variable). */
  offer: optionalText(300),
  agentConfigId: z.string().min(1, "Choose an agent configuration."),
  contactSelection: z.object({
    mode: z.enum(["all_eligible", "filtered", "selected"]),
    sources: z.array(z.enum(CONTACT_SOURCES)).optional(),
    languages: z.array(languageSchema).optional(),
    contactIds: z.array(z.string().min(1).max(128)).max(20000).optional(),
  }),
  language: z.union([z.literal("contact_preference"), languageSchema]),
  schedule: campaignScheduleSchema,
  /** Sarvam allows 0.1–500; we cap at 5 to protect number reputation. */
  attemptsPerSecond: z.number().min(0.1).max(5),
  maxRetries: z.number().int().min(0).max(20),
  retryIntervalMinutes: z.number().int().min(5).max(1440),
  retryOn: z.object({ noAnswer: z.boolean(), busy: z.boolean(), failed: z.boolean() }),
});
export type CampaignInput = z.input<typeof campaignInputSchema>;

export const campaignActionSchema = z.object({
  action: z.enum(["pause", "resume", "stop", "clear_exclusions"]),
});

/* ---------------- Leads ---------------- */

export const leadUpdateSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  assignedTo: z.string().max(128).nullable().optional(),
  checkInDate: optionalText(60),
  checkOutDate: optionalText(60),
  adults: z.number().int().min(0).max(500).optional(),
  children: z.number().int().min(0).max(500).optional(),
  rooms: z.number().int().min(0).max(500).optional(),
  roomPreference: optionalText(200),
  budgetPerNight: optionalText(120),
  purposeOfVisit: optionalText(200),
  specialRequirements: optionalText(1000),
  preferredLanguage: optionalText(40),
  customerComments: optionalText(2000),
  /** Required when status becomes booking_confirmed. */
  bookingReference: optionalText(80),
});

export const leadCreateSchema = z
  .object({
    customerName: trimmed(120).min(1, "Name is required."),
    /** May be left out only with callId: the number then comes from the call's guest record. */
    phone: indianPhoneSchema.optional(),
    contactId: z.string().max(128).optional(),
    status: z.enum(LEAD_STATUSES).default("new"),
    customerComments: optionalText(2000),
    /** The call this lead comes from. The server links the call and the lead both ways. */
    callId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,128}$/, "Invalid call.")
      .optional(),
  })
  .refine((v) => v.phone !== undefined || v.callId !== undefined, { path: ["phone"], message: "Phone number is required." });

export const leadNoteSchema = z.object({ text: trimmed(2000).min(1, "Write a note first.") });

export const followUpSchema = z.object({
  leadId: z.string().min(1).max(128),
  dueAt: z.number().int().positive(),
  assignedTo: z.string().max(128).optional(),
  note: optionalText(500),
});

export const followUpUpdateSchema = z.object({
  status: z.enum(["open", "done", "cancelled"]),
});

/* ---------------- Calls ---------------- */

export const testCallSchema = z.object({
  agentConfigId: z.string().min(1),
  phone: indianPhoneSchema,
  recipientName: trimmed(120).min(1, "Who are you calling?"),
  agentPhoneNumber: indianPhoneSchema.optional(),
});

/* ---------------- Settings & team ---------------- */

export const complianceSchema = z.object({
  dltRegistered: z.boolean(),
  numberEligibilityVerified: z.boolean(),
  consentPolicyConfirmed: z.boolean(),
  ndncProcessConfirmed: z.boolean(),
  aiAndRecordingDisclosureConfirmed: z.boolean(),
  providerPoliciesReviewed: z.boolean(),
  notes: optionalText(2000),
});

export const settingsPatchSchema = z.object({
  callingHours: z
    .object({ start: timeSchema, end: timeSchema })
    .refine((v) => isWindowInside(v.start, v.end), "Calling hours must be within 09:00–21:00.")
    .optional(),
  recording: z.object({ accessEnabled: z.boolean(), retentionNote: optionalText(500) }).optional(),
  vobiz: z
    .object({
      phoneNumber: z.union([z.literal(""), indianPhoneSchema]).optional(),
      connectionLabel: optionalText(120),
      status: z.enum(["not_configured", "configured_in_sarvam", "verified"]),
      notes: optionalText(1000),
    })
    .optional(),
});

export const hotelSchema = z.object({
  name: trimmed(120).min(1, "Hotel name is required."),
  city: optionalText(80),
  timezone: z.string().min(1).max(64).default("Asia/Kolkata"),
  contactPhone: z.union([z.literal(""), indianPhoneSchema]).optional(),
});

export const teamMemberSchema = z.object({
  email: z.email("Enter a valid email address."),
  displayName: trimmed(80).min(1, "Name is required."),
  role: z.enum(ROLES),
});

export const teamRoleSchema = z.object({ role: z.enum(ROLES) });
