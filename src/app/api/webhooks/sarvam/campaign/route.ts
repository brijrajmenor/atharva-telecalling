import { NextResponse } from "next/server";
import { z } from "zod";
import {
  campaignAttemptPayloadSchema,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySarvamSignature,
} from "@/lib/integrations/sarvam";
import { getWebhookSigningSecret } from "@/lib/server/env";
import { logger } from "@/lib/server/logger";
import { processCampaignAttempt } from "@/lib/server/webhook-processor";

const MAX_BODY_BYTES = 2_000_000;

function reply(status: number, body: Record<string, unknown>, headers?: HeadersInit) {
  return NextResponse.json(body, { status, headers });
}

/**
 * Receives Sarvam campaign attempt webhooks (one per dial attempt).
 * Configure it in Sarvam → Settings → Webhooks with a signing secret, then set
 * SARVAM_WEBHOOK_ID and SARVAM_WEBHOOK_SIGNING_SECRET. Unsigned deliveries are rejected.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return reply(413, { error: "payload too large" });

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return reply(413, { error: "payload too large" });

  const check = verifySarvamSignature({
    secret: getWebhookSigningSecret(),
    rawBody,
    signatureHeader: request.headers.get(SIGNATURE_HEADER),
    timestampHeader: request.headers.get(TIMESTAMP_HEADER),
  });
  if (!check.ok) {
    logger.warn("webhook.campaign.rejected", { reason: check.reason });
    // Missing secret is our misconfiguration: ask Sarvam to retry later instead of dropping the event.
    return check.reason === "no_secret"
      ? reply(503, { error: "webhook signing secret not configured" }, { "Retry-After": "300" })
      : reply(401, { error: "invalid signature" });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return reply(400, { error: "invalid JSON" });
  }
  const parsed = campaignAttemptPayloadSchema.safeParse(json);
  if (!parsed.success) {
    logger.warn("webhook.campaign.invalid_payload", { fields: Object.keys(z.flattenError(parsed.error).fieldErrors).join(",") });
    return reply(422, { error: "invalid payload" });
  }

  try {
    const result = await processCampaignAttempt(parsed.data);
    if (result.status === "in_progress") {
      return reply(503, { status: result.status }, { "Retry-After": "60" });
    }
    return reply(200, { status: result.status });
  } catch (error) {
    logger.error("webhook.campaign.failed", {
      attemptId: parsed.data.attempt_id,
      message: error instanceof Error ? error.message : String(error),
    });
    // Non-2xx so Sarvam redelivers; the event claim makes the retry safe.
    return reply(500, { error: "processing failed" });
  }
}
