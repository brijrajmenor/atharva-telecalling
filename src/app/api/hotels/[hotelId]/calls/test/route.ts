import { randomBytes } from "node:crypto";
import { testCallSchema } from "@/lib/domain/schemas";
import type { AgentConfiguration, CallRecord } from "@/lib/domain/types";
import { checkAgentReadiness, placeInstantOutbound } from "@/lib/integrations/sarvam";
import { maskPhone, phoneKey } from "@/lib/phone";
import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { assertCanDial } from "@/lib/server/campaigns";
import { clean, newKey } from "@/lib/server/contacts";
import { getAppBaseUrl } from "@/lib/server/env";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { settledValue } from "@/lib/server/settled";
import { hashToken } from "@/lib/server/webhook-processor";

/**
 * Places a single test call through Sarvam's Instant Outbound API, typically to a staff
 * member's own phone, to hear the agent end to end before launching a campaign.
 * Admin-only, like the rest of AI agent setup.
 */
export const POST = hotelRoute<{ hotelId: string }>(ADMINS, { sensitive: true }, async (request, ctx) => {
  const input = await parseJson(request, testCallSchema);
  await assertCanDial(ctx.hotelId, { forCampaign: false });
  const db = adminDb();

  // Both reads run together; the checks below keep their order (suppression first).
  const [suppressionRead, agentRead] = await Promise.allSettled([
    db.ref(`suppressionList/${ctx.hotelId}/${phoneKey(input.phone)}`).get(),
    (async () => db.ref(`agentConfigurations/${ctx.hotelId}/${input.agentConfigId}`).get())(),
  ]);
  if (settledValue(suppressionRead).exists()) {
    throw new HttpError(422, "This number is on the suppression list and cannot be called.");
  }

  const agent = settledValue(agentRead).val() as AgentConfiguration | null;
  const readiness = checkAgentReadiness(agent);
  if (!readiness.ready) throw new HttpError(422, `The agent configuration is missing: ${readiness.missing.join(", ")}.`);
  const fromNumber = input.agentPhoneNumber ?? agent!.sarvam.agentPhoneNumbers![0];
  if (!agent!.sarvam.agentPhoneNumbers!.includes(fromNumber)) {
    throw new HttpError(422, "The calling number must be one of the agent's configured numbers.");
  }

  const callId = newKey();
  const token = randomBytes(24).toString("base64url");
  const baseUrl = getAppBaseUrl();
  const webhookUrl = baseUrl?.startsWith("https://") ? `${baseUrl}/api/webhooks/sarvam/outbound` : null;

  // Store the token hash first so an early webhook can always be verified.
  await db.ref(`callWebhookTokens/${ctx.hotelId}/${callId}`).set(hashToken(token));

  const result = await placeInstantOutbound({
    app_config: {
      app_id: agent!.sarvam.appId!,
      app_version: agent!.sarvam.appVersion!,
      app_type: "agent",
      connection_config: { connection_id: agent!.sarvam.connectionId!, agent_phone_number: fromNumber },
      agent_variables: {
        customer_name: input.recipientName,
        hotel_name: agent!.hotelName,
        agent_name: agent!.agentName,
        previous_enquiry: "This is an internal test call.",
      },
      app_overrides: { initial_language_name: agent!.primaryLanguage },
    },
    user_config: { user_phone_number: input.phone },
    webhook_config: webhookUrl
      ? { url: webhookUrl, metadata: { hotelId: ctx.hotelId, callId, token } }
      : null,
  });

  const now = Date.now();
  const call: CallRecord = clean({
    id: callId,
    source: "test" as const,
    contactName: input.recipientName,
    phoneMasked: maskPhone(input.phone),
    status: "dialing" as const,
    outcome: "unknown" as const,
    initiatedAt: now,
    sarvam: clean({
      attemptId: result.attempt_id,
      appId: agent!.sarvam.appId,
      appVersion: agent!.sarvam.appVersion,
      agentPhoneNumber: fromNumber,
    }),
    createdAt: now,
    updatedAt: now,
  });
  await db.ref(`calls/${ctx.hotelId}/${callId}`).set(call);
  logger.info("call.test.placed", { hotelId: ctx.hotelId, callId, webhook: !!webhookUrl });

  return ok({
    callId,
    attemptId: result.attempt_id,
    webhook: webhookUrl ? "configured" : "not_configured",
  });
});
