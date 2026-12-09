import { NextResponse } from "next/server";
import { instantOutboundPayloadSchema } from "@/lib/integrations/sarvam";
import { logger } from "@/lib/server/logger";
import { processInstantOutbound, verifyInstantToken } from "@/lib/server/webhook-processor";

const MAX_BODY_BYTES = 2_000_000;
const KEY = /^[A-Za-z0-9_-]{1,128}$/;

function reply(status: number, body: Record<string, unknown>, headers?: HeadersInit) {
  return NextResponse.json(body, { status, headers });
}

/**
 * Receives Sarvam Instant Outbound webhooks (test calls placed from this app).
 * Sarvam does not sign these, so each call carries a one-time random token in
 * webhook_config.metadata; we compare its hash with the one stored when the call was placed.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return reply(413, { error: "payload too large" });
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return reply(413, { error: "payload too large" });

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return reply(400, { error: "invalid JSON" });
  }
  const parsed = instantOutboundPayloadSchema.safeParse(json);
  if (!parsed.success) return reply(422, { error: "invalid payload" });

  const meta = (parsed.data.webhook_config?.metadata ?? {}) as Record<string, unknown>;
  const hotelId = typeof meta.hotelId === "string" ? meta.hotelId : "";
  const callId = typeof meta.callId === "string" ? meta.callId : "";
  const token = typeof meta.token === "string" ? meta.token : "";
  if (!KEY.test(hotelId) || !KEY.test(callId) || !token) {
    logger.warn("webhook.outbound.rejected", { reason: "missing_metadata" });
    return reply(401, { error: "unauthenticated" });
  }

  try {
    if (!(await verifyInstantToken(hotelId, callId, token))) {
      logger.warn("webhook.outbound.rejected", { reason: "bad_token", hotelId, callId });
      return reply(401, { error: "unauthenticated" });
    }
    const result = await processInstantOutbound(parsed.data, hotelId, callId);
    if (result.status === "in_progress") return reply(503, { status: result.status }, { "Retry-After": "60" });
    return reply(200, { status: result.status });
  } catch (error) {
    logger.error("webhook.outbound.failed", {
      hotelId,
      callId,
      message: error instanceof Error ? error.message : String(error),
    });
    return reply(500, { error: "processing failed" });
  }
}
