import { describe, expect, it } from "vitest";
import { formatPhone, maskPhone, parseIndianPhone, phoneKey } from "@/lib/phone";

describe("parseIndianPhone", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["0091 9876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["(022) 2345 6789", "+912223456789"],
  ])("normalises %s to E.164", (input, e164) => {
    const r = parseIndianPhone(input);
    expect(r.ok && r.e164).toBe(e164);
  });

  it("classifies mobile and landline numbers", () => {
    expect(parseIndianPhone("9876543210")).toMatchObject({ ok: true, kind: "mobile" });
    expect(parseIndianPhone("2223456789")).toMatchObject({ ok: true, kind: "landline" });
  });

  it("rejects international numbers", () => {
    expect(parseIndianPhone("+1 415 555 0100")).toMatchObject({ ok: false, reason: "international" });
    expect(parseIndianPhone("0044 20 7946 0958")).toMatchObject({ ok: false, reason: "international" });
  });

  it.each(["", "   ", "abc", "12345", "98765432101234", "1234567890", "0123456789", "9999999999"])("rejects %j", (input) => {
    expect(parseIndianPhone(input).ok).toBe(false);
  });
});

describe("phone helpers", () => {
  it("builds database-safe keys", () => {
    expect(phoneKey("+919876543210")).toBe("919876543210");
  });

  it("masks all but the first two and last three digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91 98•••••210");
    expect(maskPhone(undefined)).toBe("—");
  });

  it("formats for display", () => {
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("not a number")).toBe("not a number");
  });
});
