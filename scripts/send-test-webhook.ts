/**
 * Sends a signed sample Sarvam campaign-attempt webhook to this app, to check the whole
 * receive → verify → store path (and deduplication) without placing a call.
 *
 *   npm run webhook:test -- --campaign <sarvam campaign id> [--contact <contact id>] [--outcome interested]
 *                            [--url http://localhost:3000] [--repeat 2] [--bad-signature]
 *
 * The Sarvam campaign id must belong to a campaign this app launched (it routes the event
 * through sarvamCampaignIndex). Signs with SARVAM_WEBHOOK_SIGNING_SECRET from .env.local,
 * exactly as Sarvam does: HMAC-SHA256 of "<timestamp>.<raw body>".
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { CALL_OUTCOME_VALUES } from "../src/config/agent/output-variables";
import { computeSignature, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "../src/lib/integrations/sarvam/webhooks";

const { values } = parseArgs({
  options: {
    campaign: { type: "string" },
    contact: { type: "string" },
    phone: { type: "string", default: "+919800000001" },
    outcome: { type: "string", default: "interested" },
    url: { type: "string" },
    repeat: { type: "string", default: "1" },
    "bad-signature": { type: "boolean", default: false },
  },
});

const secret = process.env.SARVAM_WEBHOOK_SIGNING_SECRET;
if (!values.campaign) {
  console.error("Usage: npm run webhook:test -- --campaign <sarvam campaign id> [--contact <contact id>] [--outcome interested]");
  process.exit(1);
}
if (!secret) {
  console.error("SARVAM_WEBHOOK_SIGNING_SECRET is not set in .env.local.");
  process.exit(1);
}
if (!(CALL_OUTCOME_VALUES as readonly string[]).includes(values.outcome!)) {
  console.error(`--outcome must be one of: ${CALL_OUTCOME_VALUES.join(", ")}`);
  process.exit(1);
}

const base = (values.url ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const endpoint = `${base}/api/webhooks/sarvam/campaign`;
const connected = values.outcome !== "no_conversation";
const now = new Date();
const start = new Date(now.getTime() - 150_000);

const payload = {
  app_id: "test-app",
  app_version: 1,
  attempt_id: `test-${randomUUID()}`,
  campaign_id: values.campaign,
  cohort_id: "test-cohort",
  completion_status: "completed",
  connectivity_status: connected ? "connected" : "no_answer",
  next_action_status: "completed",
  user_identifier: values.contact ?? null,
  user_phone_number: values.phone,
  agent_phone_number: "+911400000000",
  duration: connected ? 150 : 0,
  interaction_id: connected ? `test-interaction-${randomUUID()}` : null,
  retry_attempt: 0,
  start_datetime: start.toISOString(),
  end_datetime: now.toISOString(),
  output_agent_variables: connected
    ? {
        call_outcome: values.outcome,
        check_in_date: "2026-12-24",
        check_out_date: "2026-12-27",
        adults: "2",
        children: "1",
        rooms: "1",
        room_preference: "Lake view",
        budget_per_night: "8000",
        customer_comments: "Test webhook from scripts/send-test-webhook.ts",
      }
    : null,
  interaction_transcript: connected
    ? [
        { role: "agent", en_text: "Hello! This is a test transcript sent by the webhook test script." },
        { role: "user", en_text: "Understood, this is only a test." },
      ]
    : [],
  metadata: null,
};

async function send(n: number) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = values["bad-signature"] ? "sha256=0000" : computeSignature(secret!, timestamp, body);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", [SIGNATURE_HEADER]: signature, [TIMESTAMP_HEADER]: timestamp },
    body,
  });
  console.log(`#${n} ${res.status} ${await res.text()}`);
}

async function main() {
  console.log(`POST ${endpoint}\nattempt_id ${payload.attempt_id}`);
  const times = Math.max(1, Math.min(5, Number(values.repeat) || 1));
  // The same attempt_id is sent each time: every delivery after the first should say "duplicate".
  for (let i = 1; i <= times; i++) await send(i);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
