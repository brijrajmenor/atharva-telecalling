import type {
  ComplianceChecklist,
  ConsentStatus,
  DndStatus,
  IneligibilityReason,
} from "@/lib/domain/types";
import { parseIndianPhone } from "@/lib/phone";

/**
 * TRAI's Telecom Commercial Communications Customer Preference Regulations
 * restrict commercial voice calls to 09:00–21:00. The hotel can narrow this
 * further in Settings; it can never widen it.
 */
export const LEGAL_CALLING_WINDOW = { start: "09:00", end: "21:00" } as const;
export const DEFAULT_CALLING_HOURS = { start: "10:00", end: "19:00" } as const;

export function minutesOfDay(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isValidTime(hhmm: string): boolean {
  return !Number.isNaN(minutesOfDay(hhmm));
}

/** True when [start, end] is a non-empty window inside `outer`. */
export function isWindowInside(
  start: string,
  end: string,
  outer: { start: string; end: string } = LEGAL_CALLING_WINDOW,
): boolean {
  const s = minutesOfDay(start);
  const e = minutesOfDay(end);
  const os = minutesOfDay(outer.start);
  const oe = minutesOfDay(outer.end);
  if ([s, e, os, oe].some(Number.isNaN)) return false;
  return s < e && s >= os && e <= oe;
}

export interface EligibilityInput {
  phone: string;
  consentStatus: ConsentStatus;
  dndStatus: DndStatus;
  suppressed: boolean;
}

/**
 * A contact may enter a campaign only when every reason list is empty.
 * Consent must be explicitly "granted"; unknown or pending consent is not enough.
 */
export function computeEligibility(input: EligibilityInput): {
  eligible: boolean;
  reasons: IneligibilityReason[];
} {
  const reasons: IneligibilityReason[] = [];
  const phone = parseIndianPhone(input.phone);
  if (!phone.ok) reasons.push(phone.reason === "international" ? "international_number" : "invalid_phone");
  if (input.consentStatus === "revoked") reasons.push("consent_revoked");
  else if (input.consentStatus !== "granted") reasons.push("no_consent");
  if (input.dndStatus === "registered") reasons.push("dnd_registered");
  if (input.suppressed) reasons.push("suppressed");
  return { eligible: reasons.length === 0, reasons };
}

export const COMPLIANCE_ITEMS: {
  key: keyof Omit<ComplianceChecklist, "verifiedBy" | "verifiedByName" | "verifiedAt" | "notes">;
  title: string;
  description: string;
}[] = [
  {
    key: "dltRegistered",
    title: "Registered on the DLT platform",
    description:
      "The hotel (principal entity) and its calling headers are registered with the operator's Distributed Ledger Technology platform as required by TRAI's TCCCPR.",
  },
  {
    key: "numberEligibilityVerified",
    title: "Calling number eligibility verified with Vobiz",
    description:
      "The Vobiz number used for outbound calls is permitted for this call category (TRAI assigns 140-series numbers to promotional calls and 160-series to service/transactional calls). Confirm with Vobiz before launching.",
  },
  {
    key: "consentPolicyConfirmed",
    title: "Consent is documented for every contact",
    description:
      "Every contact added to a campaign enquired about a stay or explicitly agreed to be called, and the method and date are recorded on the contact.",
  },
  {
    key: "ndncProcessConfirmed",
    title: "NDNC / DND scrubbing process in place",
    description:
      "Numbers are checked against the National Do Not Call registry (or covered by explicit consent) before import, and results are recorded on each contact. This app cannot query the registry itself.",
  },
  {
    key: "aiAndRecordingDisclosureConfirmed",
    title: "AI and recording disclosure in the agent greeting",
    description:
      "The Sarvam agent says it is an AI assistant calling on behalf of the hotel and mentions that the call may be recorded, before collecting any details.",
  },
  {
    key: "providerPoliciesReviewed",
    title: "Vobiz and Sarvam usage policies reviewed",
    description:
      "Acceptable-use, calling and data-retention policies of Vobiz and Sarvam have been reviewed, and recording retention is set in Sarvam's data retention settings.",
  },
];

export function isComplianceComplete(checklist: ComplianceChecklist | undefined | null): boolean {
  if (!checklist) return false;
  return COMPLIANCE_ITEMS.every((item) => checklist[item.key] === true) && !!checklist.verifiedAt;
}
