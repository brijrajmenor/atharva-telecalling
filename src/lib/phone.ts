/**
 * Indian phone number handling.
 *
 * National significant numbers in India are 10 digits. Mobile numbers start
 * with 6–9; geographic (landline) numbers start with 2–5 when written with
 * their STD code and no trunk prefix. We accept common input formats:
 *   98765 43210 · +91 98765-43210 · 0091 9876543210 · 09876543210 · 919876543210
 * and normalise to E.164 (+919876543210).
 */

export type PhoneParseResult =
  | { ok: true; e164: string; national: string; kind: "mobile" | "landline" }
  | { ok: false; reason: "empty" | "invalid" | "international"; message: string };

export function parseIndianPhone(input: string | null | undefined): PhoneParseResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, reason: "empty", message: "Phone number is required." };

  const hasPlus = raw.startsWith("+");
  let digits = raw.replace(/[^\d]/g, "");
  if (!digits) return { ok: false, reason: "invalid", message: "Phone number has no digits." };

  if (hasPlus || digits.startsWith("00")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (!digits.startsWith("91")) {
      return {
        ok: false,
        reason: "international",
        message: "Only Indian (+91) numbers can be called from this platform.",
      };
    }
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (digits.length !== 10) {
    return {
      ok: false,
      reason: "invalid",
      message: "Indian numbers must have 10 digits after the country code.",
    };
  }
  if (!/^[2-9]/.test(digits)) {
    return { ok: false, reason: "invalid", message: "Indian numbers cannot start with 0 or 1." };
  }
  if (/^(\d)\1{9}$/.test(digits)) {
    return { ok: false, reason: "invalid", message: "Number looks like a placeholder." };
  }

  return {
    ok: true,
    e164: `+91${digits}`,
    national: digits,
    kind: /^[6-9]/.test(digits) ? "mobile" : "landline",
  };
}

/** Database-safe key for a phone number (RTDB keys cannot contain "+"). */
export function phoneKey(e164: string): string {
  return e164.replace(/[^\d]/g, "");
}

/** +91 98•••••210 — keeps the country code, first two and last three digits. */
export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  const digits = e164.replace(/[^\d]/g, "");
  if (digits.length < 8) return "•••";
  const national = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  const cc = digits.length === 12 && digits.startsWith("91") ? "+91 " : "+";
  return `${cc}${national.slice(0, 2)}•••••${national.slice(-3)}`;
}

/** +91 98765 43210 */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  const parsed = parseIndianPhone(e164);
  if (!parsed.ok) return e164;
  const n = parsed.national;
  return `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
}
