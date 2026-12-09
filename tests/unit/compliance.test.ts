import { describe, expect, it } from "vitest";
import { COMPLIANCE_ITEMS, computeEligibility, isComplianceComplete, isValidTime, isWindowInside } from "@/lib/compliance";
import type { ComplianceChecklist } from "@/lib/domain/types";

const base = { phone: "+919876543210", consentStatus: "granted", dndStatus: "clear", suppressed: false } as const;

describe("computeEligibility", () => {
  it("allows a valid number with granted consent", () => {
    expect(computeEligibility(base)).toEqual({ eligible: true, reasons: [] });
  });

  it("requires explicitly granted consent", () => {
    expect(computeEligibility({ ...base, consentStatus: "unknown" }).reasons).toContain("no_consent");
    expect(computeEligibility({ ...base, consentStatus: "pending" }).reasons).toContain("no_consent");
    expect(computeEligibility({ ...base, consentStatus: "revoked" }).reasons).toEqual(["consent_revoked"]);
  });

  it("excludes NDNC-registered and suppressed numbers even with consent", () => {
    expect(computeEligibility({ ...base, dndStatus: "registered" }).reasons).toEqual(["dnd_registered"]);
    expect(computeEligibility({ ...base, suppressed: true }).reasons).toEqual(["suppressed"]);
  });

  it("flags invalid and international numbers", () => {
    expect(computeEligibility({ ...base, phone: "12345" }).reasons).toContain("invalid_phone");
    expect(computeEligibility({ ...base, phone: "+14155550100" }).reasons).toContain("international_number");
  });

  it("collects every reason", () => {
    const r = computeEligibility({ phone: "+14155550100", consentStatus: "revoked", dndStatus: "registered", suppressed: true });
    expect(r.eligible).toBe(false);
    expect(r.reasons).toHaveLength(4);
  });
});

describe("calling windows", () => {
  it("validates 24-hour times", () => {
    expect(isValidTime("09:00")).toBe(true);
    expect(isValidTime("23:59")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("9:00")).toBe(false);
  });

  it("keeps windows inside 09:00–21:00", () => {
    expect(isWindowInside("09:00", "21:00")).toBe(true);
    expect(isWindowInside("10:00", "19:30")).toBe(true);
    expect(isWindowInside("08:59", "12:00")).toBe(false);
    expect(isWindowInside("10:00", "21:01")).toBe(false);
    expect(isWindowInside("12:00", "12:00")).toBe(false);
    expect(isWindowInside("15:00", "11:00")).toBe(false);
  });
});

describe("isComplianceComplete", () => {
  const all = Object.fromEntries(COMPLIANCE_ITEMS.map((i) => [i.key, true])) as unknown as ComplianceChecklist;

  it("needs every item and an attestation time", () => {
    expect(isComplianceComplete({ ...all, verifiedAt: 1 })).toBe(true);
    expect(isComplianceComplete(all)).toBe(false);
    expect(isComplianceComplete({ ...all, dltRegistered: false, verifiedAt: 1 })).toBe(false);
    expect(isComplianceComplete(null)).toBe(false);
  });
});
