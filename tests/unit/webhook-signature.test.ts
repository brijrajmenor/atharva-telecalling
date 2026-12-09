import { describe, expect, it } from "vitest";
import {
  campaignAttemptPayloadSchema,
  computeSignature,
  instantOutboundPayloadSchema,
  MAX_SIGNATURE_AGE_SEC,
  verifySarvamSignature,
} from "@/lib/integrations/sarvam/webhooks";

const secret = "whsec_test_secret";
const body = JSON.stringify({ attempt_id: "a1", campaign_id: "c1" });
const now = 1_800_000_000;
const ts = String(now);

describe("verifySarvamSignature", () => {
  it("accepts a correct signature", () => {
    const sig = computeSignature(secret, ts, body);
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifySarvamSignature({ secret, rawBody: body, signatureHeader: sig, timestampHeader: ts, nowSec: now })).toEqual({ ok: true });
  });

  it("signs timestamp and body together", () => {
    expect(computeSignature(secret, ts, body)).not.toBe(computeSignature(secret, String(now + 1), body));
  });

  it("rejects a tampered body", () => {
    const sig = computeSignature(secret, ts, body);
    const r = verifySarvamSignature({ secret, rawBody: `${body} `, signatureHeader: sig, timestampHeader: ts, nowSec: now });
    expect(r).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects the wrong secret", () => {
    const sig = computeSignature("whsec_other", ts, body);
    expect(verifySarvamSignature({ secret, rawBody: body, signatureHeader: sig, timestampHeader: ts, nowSec: now }).ok).toBe(false);
  });

  it("rejects stale or future timestamps (replay protection)", () => {
    const old = String(now - MAX_SIGNATURE_AGE_SEC - 1);
    const sig = computeSignature(secret, old, body);
    expect(verifySarvamSignature({ secret, rawBody: body, signatureHeader: sig, timestampHeader: old, nowSec: now })).toEqual({
      ok: false,
      reason: "stale_timestamp",
    });
    const future = String(now + MAX_SIGNATURE_AGE_SEC + 1);
    expect(
      verifySarvamSignature({ secret, rawBody: body, signatureHeader: computeSignature(secret, future, body), timestampHeader: future, nowSec: now }).ok,
    ).toBe(false);
  });

  it("rejects missing headers and a missing secret", () => {
    expect(verifySarvamSignature({ secret, rawBody: body, signatureHeader: null, timestampHeader: ts, nowSec: now })).toEqual({
      ok: false,
      reason: "missing_headers",
    });
    expect(verifySarvamSignature({ secret: undefined, rawBody: body, signatureHeader: "x", timestampHeader: ts, nowSec: now })).toEqual({
      ok: false,
      reason: "no_secret",
    });
  });
});

describe("payload schemas", () => {
  it("parses a campaign attempt and keeps unknown fields", () => {
    const parsed = campaignAttemptPayloadSchema.parse({
      app_id: "app",
      attempt_id: "a1",
      campaign_id: "c1",
      completion_status: "completed",
      user_phone_number: "+919876543210",
      future_field: 1,
    });
    expect(parsed.attempt_id).toBe("a1");
    expect((parsed as Record<string, unknown>).future_field).toBe(1);
  });

  it("rejects a campaign attempt without an attempt id", () => {
    expect(campaignAttemptPayloadSchema.safeParse({ app_id: "a", campaign_id: "c", completion_status: "x", user_phone_number: "1" }).success).toBe(false);
  });

  it("parses an instant outbound payload", () => {
    expect(instantOutboundPayloadSchema.safeParse({ attempt_id: "a1", status: "completed", webhook_config: { metadata: { callId: "x" } } }).success).toBe(true);
  });
});
