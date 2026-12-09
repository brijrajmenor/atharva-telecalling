import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Webhook verification and payload validation.
 *
 * Campaign webhooks sent through a stored webhook config (`webhook_id`) carry:
 *   Sarvam-Signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>" with the signing secret>
 *   Sarvam-Timestamp: <unix seconds>
 * The signing secret is used in full, including its `whsec_` prefix. Deliveries older than
 * five minutes are rejected to prevent replay.
 *
 * Instant-outbound webhooks only support an inline URL and are NOT signed. We authenticate
 * those with a per-call random token carried in `webhook_config.metadata` and compared
 * against a hash stored on the call record.
 */

export const SIGNATURE_HEADER = "sarvam-signature";
export const TIMESTAMP_HEADER = "sarvam-timestamp";
export const MAX_SIGNATURE_AGE_SEC = 5 * 60;

export type SignatureCheck =
  | { ok: true }
  | { ok: false; reason: "missing_headers" | "stale_timestamp" | "bad_signature" | "no_secret" };

export function computeSignature(secret: string, timestamp: string, rawBody: string | Buffer): string {
  const hmac = createHmac("sha256", secret);
  hmac.update(`${timestamp}.`);
  hmac.update(rawBody);
  return `sha256=${hmac.digest("hex")}`;
}

export function verifySarvamSignature(opts: {
  secret: string | undefined;
  rawBody: string | Buffer;
  signatureHeader: string | null;
  timestampHeader: string | null;
  nowSec?: number;
}): SignatureCheck {
  if (!opts.secret) return { ok: false, reason: "no_secret" };
  if (!opts.signatureHeader || !opts.timestampHeader) return { ok: false, reason: "missing_headers" };

  const ts = Number(opts.timestampHeader);
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_SIGNATURE_AGE_SEC) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const expected = Buffer.from(computeSignature(opts.secret, opts.timestampHeader, opts.rawBody));
  const received = Buffer.from(opts.signatureHeader.trim());
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Payload schemas (from "Campaign webhook payload" and                */
/* "Instant outbound webhook payload" docs). Unknown fields pass.     */
/* ------------------------------------------------------------------ */

const variables = z.record(z.string(), z.unknown()).nullish();

const campaignTranscriptTurn = z.object({
  role: z.string(),
  en_text: z.string().nullish(),
});

export const campaignAttemptPayloadSchema = z.looseObject({
  app_id: z.string(),
  app_version: z.number().int().nullish(),
  attempt_id: z.string().min(1),
  campaign_id: z.string().min(1),
  cohort_id: z.string().nullish(),
  completion_status: z.string(),
  connectivity_status: z.string().nullish(),
  next_action_status: z.string().nullish(),
  failure_reason: z.string().nullish(),
  user_identifier: z.string().nullish(),
  user_phone_number: z.string(),
  agent_phone_number: z.string().nullish(),
  duration: z.number().nullish(),
  interaction_id: z.string().nullish(),
  retry_attempt: z.number().int().nullish(),
  executed_at: z.string().nullish(),
  start_datetime: z.string().nullish(),
  end_datetime: z.string().nullish(),
  initial_agent_variables: variables,
  final_agent_variables: variables,
  output_agent_variables: variables,
  interaction_transcript: z.array(campaignTranscriptTurn).nullish(),
  metadata: variables,
});
export type CampaignAttemptPayload = z.infer<typeof campaignAttemptPayloadSchema>;

export const instantOutboundPayloadSchema = z.looseObject({
  attempt_id: z.string().min(1),
  status: z.string(),
  channel_info: z
    .looseObject({
      channel_type: z.string().nullish(),
      channel_provider: z.string().nullish(),
      agent_phone_number: z.string().nullish(),
    })
    .nullish(),
  app_id: z.string().nullish(),
  app_version: z.number().int().nullish(),
  duration: z.number().nullish(),
  interaction_id: z.string().nullish(),
  failure_reason: z.string().nullish(),
  final_agent_variables: variables,
  output_agent_variables: variables,
  webhook_config: z
    .looseObject({ url: z.string().nullish(), metadata: variables })
    .nullish(),
  interaction_transcript: z
    .array(z.looseObject({ role: z.string(), en_text: z.string().nullish(), text: z.string().nullish() }))
    .nullish(),
});
export type InstantOutboundPayload = z.infer<typeof instantOutboundPayloadSchema>;
