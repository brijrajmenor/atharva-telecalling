import { describe, expect, it } from "vitest";
import { autoMapColumns, buildImportPreview, normaliseConsent, normaliseDnd, normaliseImportRow, normaliseLanguage, normaliseSource } from "@/lib/csv";

const defaults = { consentStatus: "unknown", source: "other" } as const;

describe("autoMapColumns", () => {
  it("matches common header spellings, each column once", () => {
    expect(autoMapColumns(["Guest Name", "Mobile_No", "E-mail", "Lang", "NDNC", "Opt-In", "Remarks", "Extra"])).toEqual({
      fullName: "Guest Name",
      phone: "Mobile_No",
      email: "E-mail",
      preferredLanguage: "Lang",
      dndStatus: "NDNC",
      consentStatus: "Opt-In",
      notes: "Remarks",
    });
  });
});

describe("value normalisers", () => {
  it("reads languages by name or code", () => {
    expect(normaliseLanguage("hindi")).toBe("Hindi");
    expect(normaliseLanguage("gu")).toBe("Gujarati");
    expect(normaliseLanguage("Klingon")).toBeUndefined();
  });

  it("reads consent conservatively", () => {
    expect(normaliseConsent("Yes")).toBe("granted");
    expect(normaliseConsent("opted out")).toBe("revoked");
    expect(normaliseConsent("no")).toBe("unknown");
    expect(normaliseConsent("maybe")).toBeUndefined();
  });

  it("reads NDNC status", () => {
    expect(normaliseDnd("DND")).toBe("registered");
    expect(normaliseDnd("scrubbed")).toBe("clear");
    expect(normaliseDnd("pending")).toBe("not_checked");
  });

  it("groups free-text sources", () => {
    expect(normaliseSource("Website form")).toBe("website_enquiry");
    expect(normaliseSource("MakeMyTrip")).toBe("ota");
    expect(normaliseSource("wedding expo")).toBe("event");
    expect(normaliseSource("billboard")).toBe("other");
  });
});

describe("normaliseImportRow", () => {
  it("normalises a good row and applies defaults", () => {
    const r = normaliseImportRow({ fullName: "  Asha   Rao ", phone: "098765 43210", email: "ASHA@Example.com" }, defaults);
    expect(r).toMatchObject({ ok: true, value: { fullName: "Asha Rao", phone: "+919876543210", email: "asha@example.com", consentStatus: "unknown", dndStatus: "not_checked" } });
  });

  it("records where consent came from", () => {
    const r = normaliseImportRow({ fullName: "A", phone: "9876543210", consentStatus: "yes" }, { ...defaults, consentMethod: "Website form" });
    expect(r.ok && r.value.consentMethod).toBe("Recorded in imported file");
  });

  it("rejects rows without a name or a valid number", () => {
    expect(normaliseImportRow({ fullName: "", phone: "9876543210" }, defaults).ok).toBe(false);
    expect(normaliseImportRow({ fullName: "A", phone: "+44 20 7946 0958" }, defaults).ok).toBe(false);
  });

  it("warns, but keeps the row, for a bad email", () => {
    const r = normaliseImportRow({ fullName: "A", phone: "9876543210", email: "nope" }, defaults);
    expect(r.ok && r.value.email).toBeUndefined();
    expect(r.ok && r.warnings.length).toBe(1);
  });
});

describe("buildImportPreview", () => {
  const rows = [
    { fullName: "New guest", phone: "9876500001", consentStatus: "yes" },
    { fullName: "Existing", phone: "9876500002", consentStatus: "yes" },
    { fullName: "Twice", phone: "9876500001" },
    { fullName: "Bad", phone: "123" },
    { fullName: "Opted out", phone: "9876500003", consentStatus: "yes" },
  ];
  const opts = {
    rows,
    defaults,
    existingPhoneKeys: new Set(["919876500002"]),
    suppressedPhoneKeys: new Set(["919876500003"]),
  };

  it("classifies new, existing, in-file duplicates and invalid rows", () => {
    const preview = buildImportPreview({ ...opts, duplicateStrategy: "skip" });
    expect(preview.map((p) => p.status)).toEqual(["new", "duplicate_existing", "duplicate_in_file", "invalid", "new"]);
    expect(buildImportPreview({ ...opts, duplicateStrategy: "update" })[1].status).toBe("update");
  });

  it("never marks a suppressed number as callable", () => {
    const opted = buildImportPreview({ ...opts, duplicateStrategy: "skip" })[4];
    expect(opted.eligible).toBe(false);
    expect(opted.ineligibleReasons).toContain("suppressed");
    expect(opted.warnings.join(" ")).toMatch(/suppression list/);
  });

  it("requires consent before a guest is callable", () => {
    const preview = buildImportPreview({ ...opts, duplicateStrategy: "skip" });
    expect(preview[0].eligible).toBe(true);
    expect(preview[2].ineligibleReasons).toContain("no_consent");
  });
});
