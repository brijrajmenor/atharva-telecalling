import { computeEligibility } from "@/lib/compliance";
import {
  CONSENT_STATUSES,
  CONTACT_SOURCES,
  SARVAM_LANGUAGES,
  type ConsentStatus,
  type ContactSource,
  type DndStatus,
  type IneligibilityReason,
  type SarvamLanguage,
} from "@/lib/domain/types";
import { parseIndianPhone, phoneKey } from "@/lib/phone";

/**
 * CSV import normalisation, shared by the browser preview and the server.
 * The server re-runs normaliseImportRow on every row; the preview is advisory.
 */

export const IMPORT_FIELDS = [
  { key: "fullName", label: "Full name", required: true },
  { key: "phone", label: "Phone number", required: true },
  { key: "email", label: "Email", required: false },
  { key: "preferredLanguage", label: "Preferred language", required: false },
  { key: "previousEnquiry", label: "Previous enquiry", required: false },
  { key: "source", label: "Customer source", required: false },
  { key: "consentStatus", label: "Consent status", required: false },
  { key: "dndStatus", label: "NDNC status", required: false },
  { key: "notes", label: "Notes", required: false },
] as const;
export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type RawImportRow = Partial<Record<ImportFieldKey, string>>;

const HEADER_ALIASES: Record<ImportFieldKey, string[]> = {
  fullName: ["name", "full name", "fullname", "customer name", "guest name", "customer", "guest"],
  phone: ["phone", "phone number", "mobile", "mobile number", "contact number", "number", "contact", "phone no", "mobile no"],
  email: ["email", "email address", "e-mail", "mail"],
  preferredLanguage: ["language", "preferred language", "lang"],
  previousEnquiry: ["previous enquiry", "enquiry", "inquiry", "previous inquiry", "enquiry details", "interest"],
  source: ["source", "customer source", "lead source", "channel"],
  consentStatus: ["consent", "consent status", "opt in", "opt-in", "optin", "permission"],
  dndStatus: ["dnd", "ndnc", "dnd status", "ndnc status"],
  notes: ["notes", "note", "remarks", "comments"],
};

const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

/** Suggests a column for each import field based on header names. */
export function autoMapColumns(headers: string[]): Partial<Record<ImportFieldKey, string>> {
  const mapping: Partial<Record<ImportFieldKey, string>> = {};
  const used = new Set<string>();
  for (const field of IMPORT_FIELDS) {
    // Normalise aliases the same way as headers, so "e-mail" matches an "E-mail" column.
    const aliases = HEADER_ALIASES[field.key].map(norm);
    const match = headers.find((h) => !used.has(h) && aliases.includes(norm(h)));
    if (match) {
      mapping[field.key] = match;
      used.add(match);
    }
  }
  return mapping;
}

const LANGUAGE_CODES: Record<string, SarvamLanguage> = {
  en: "English",
  eng: "English",
  hi: "Hindi",
  hin: "Hindi",
  bn: "Bengali",
  gu: "Gujarati",
  kn: "Kannada",
  ml: "Malayalam",
  mr: "Marathi",
  or: "Odia",
  od: "Odia",
  pa: "Punjabi",
  ta: "Tamil",
  te: "Telugu",
  as: "Assamese",
  sa: "Sanskrit",
  hinglish: "Hindi",
  oriya: "Odia",
};

export function normaliseLanguage(value: string | undefined): SarvamLanguage | undefined {
  if (!value?.trim()) return undefined;
  const v = norm(value);
  const exact = SARVAM_LANGUAGES.find((l) => l.toLowerCase() === v);
  return exact ?? LANGUAGE_CODES[v];
}

export function normaliseConsent(value: string | undefined): ConsentStatus | undefined {
  if (!value?.trim()) return undefined;
  const v = norm(value);
  if ((CONSENT_STATUSES as readonly string[]).includes(v)) return v as ConsentStatus;
  if (["yes", "y", "true", "1", "opted in", "opt in", "given", "agreed"].includes(v)) return "granted";
  if (["withdrawn", "opted out", "opt out", "revoke", "no consent withdrawn"].includes(v)) return "revoked";
  if (["no", "n", "false", "0"].includes(v)) return "unknown";
  return undefined;
}

export function normaliseDnd(value: string | undefined): DndStatus | undefined {
  if (!value?.trim()) return undefined;
  const v = norm(value);
  if (["registered", "yes", "y", "true", "1", "dnd", "ndnc", "on dnd", "blocked"].includes(v)) return "registered";
  if (["clear", "no", "n", "false", "0", "not registered", "not on dnd", "scrubbed"].includes(v)) return "clear";
  if (["not checked", "unknown", "pending"].includes(v)) return "not_checked";
  return undefined;
}

export function normaliseSource(value: string | undefined): ContactSource | undefined {
  if (!value?.trim()) return undefined;
  const v = norm(value).replace(/ /g, "_");
  if ((CONTACT_SOURCES as readonly string[]).includes(v)) return v as ContactSource;
  if (/web|site|form|online/.test(v)) return "website_enquiry";
  if (/phone|call/.test(v)) return "phone_enquiry";
  if (/walk/.test(v)) return "walk_in";
  if (/ota|booking|makemytrip|mmt|goibibo|agoda|expedia|airbnb/.test(v)) return "ota";
  if (/past|guest|repeat|previous/.test(v)) return "past_guest";
  if (/event|expo|exhibition|wedding/.test(v)) return "event";
  if (/ref/.test(v)) return "referral";
  return "other";
}

export interface ImportDefaults {
  consentStatus: ConsentStatus;
  consentMethod?: string;
  source: ContactSource;
}

export interface NormalisedImportRow {
  fullName: string;
  phone: string;
  email?: string;
  preferredLanguage?: SarvamLanguage;
  previousEnquiry?: string;
  source: ContactSource;
  consentStatus: ConsentStatus;
  consentMethod?: string;
  dndStatus: DndStatus;
  notes?: string;
}

export type RowResult =
  | { ok: true; value: NormalisedImportRow; warnings: string[] }
  | { ok: false; errors: string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normaliseImportRow(raw: RawImportRow, defaults: ImportDefaults): RowResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const fullName = (raw.fullName ?? "").trim().replace(/\s+/g, " ");
  if (!fullName) errors.push("Name is missing.");
  if (fullName.length > 120) errors.push("Name is longer than 120 characters.");

  const phone = parseIndianPhone(raw.phone);
  if (!phone.ok) errors.push(phone.message);

  const email = raw.email?.trim().toLowerCase();
  if (email && !EMAIL.test(email)) warnings.push("Email looks invalid and will be skipped.");

  const language = normaliseLanguage(raw.preferredLanguage);
  if (raw.preferredLanguage?.trim() && !language) warnings.push(`Unknown language "${raw.preferredLanguage}" ignored.`);

  const consentFromRow = normaliseConsent(raw.consentStatus);
  if (raw.consentStatus?.trim() && !consentFromRow) warnings.push(`Unrecognised consent value "${raw.consentStatus}".`);

  const dnd = normaliseDnd(raw.dndStatus);

  if (errors.length || !phone.ok) return { ok: false, errors };

  return {
    ok: true,
    warnings,
    value: {
      fullName,
      phone: phone.e164,
      email: email && EMAIL.test(email) ? email : undefined,
      preferredLanguage: language,
      previousEnquiry: raw.previousEnquiry?.trim().slice(0, 500) || undefined,
      source: normaliseSource(raw.source) ?? defaults.source,
      consentStatus: consentFromRow ?? defaults.consentStatus,
      consentMethod: consentFromRow ? "Recorded in imported file" : defaults.consentMethod,
      dndStatus: dnd ?? "not_checked",
      notes: raw.notes?.trim().slice(0, 2000) || undefined,
    },
  };
}

export type PreviewStatus = "new" | "update" | "duplicate_existing" | "duplicate_in_file" | "invalid";

export interface PreviewRow {
  index: number;
  raw: RawImportRow;
  status: PreviewStatus;
  value?: NormalisedImportRow;
  errors: string[];
  warnings: string[];
  eligible: boolean;
  ineligibleReasons: IneligibilityReason[];
}

/** Classifies every row for the import preview. */
export function buildImportPreview(opts: {
  rows: RawImportRow[];
  defaults: ImportDefaults;
  existingPhoneKeys: Set<string>;
  suppressedPhoneKeys: Set<string>;
  duplicateStrategy: "skip" | "update";
}): PreviewRow[] {
  const seen = new Set<string>();
  return opts.rows.map((raw, index) => {
    const result = normaliseImportRow(raw, opts.defaults);
    if (!result.ok) {
      return { index, raw, status: "invalid", errors: result.errors, warnings: [], eligible: false, ineligibleReasons: [] };
    }
    const key = phoneKey(result.value.phone);
    const suppressed = opts.suppressedPhoneKeys.has(key);
    const { eligible, reasons } = computeEligibility({
      phone: result.value.phone,
      consentStatus: result.value.consentStatus,
      dndStatus: result.value.dndStatus,
      suppressed,
    });
    let status: PreviewStatus = "new";
    if (seen.has(key)) status = "duplicate_in_file";
    else if (opts.existingPhoneKeys.has(key)) status = opts.duplicateStrategy === "update" ? "update" : "duplicate_existing";
    seen.add(key);
    return {
      index,
      raw,
      status,
      value: result.value,
      errors: [],
      warnings: suppressed ? [...result.warnings, "Number is on the suppression list — it will never be called."] : result.warnings,
      eligible,
      ineligibleReasons: reasons,
    };
  });
}
