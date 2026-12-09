import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type {
  CallOutcome,
  CallRecord,
  Campaign,
  Contact,
  Lead,
  LeadStatus,
  WebhookEventRecord,
} from "@/lib/domain/types";
import { OPEN_LEAD_STATUSES } from "@/lib/domain/types";
import {
  determineOutcome,
  extractBookingRequirements,
  normalizeAgentVariables,
  leadStatusFor,
  mapConnectivityToCallStatus,
  mapInstantStatus,
  mergeLeadStatus,
  normalizeTranscript,
  outcomeCreatesLead,
  toEpoch,
  type CampaignAttemptPayload,
  type InstantOutboundPayload,
} from "@/lib/integrations/sarvam";
import { maskPhone, phoneKey } from "@/lib/phone";
import { buildSuppressionUpdates, clean, newKey } from "./contacts";
import { adminDb, increment } from "./firebase-admin";
import { logger } from "./logger";

/**
 * Webhook processing pipeline (both event kinds):
 *   1. origin verified by the route (HMAC signature or per-call token)
 *   2. payload validated by the route (zod)
 *   3. claim the event id → duplicates and concurrent redeliveries are no-ops
 *   4. normalise into call / lead / suppression / stats writes
 *   5. apply everything in ONE multi-path update, so a retry after a failure never double-counts
 */

export type ProcessResult =
  | { status: "processed"; callId: string; hotelId: string }
  | { status: "duplicate" }
  | { status: "in_progress" }
  | { status: "ignored"; reason: string };

const STALE_CLAIM_MS = 2 * 60_000;

export function safeKey(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type ClaimResult = "claimed" | "duplicate" | "in_progress";

async function claimEvent(eventKey: string, kind: WebhookEventRecord["kind"]): Promise<ClaimResult> {
  const now = Date.now();
  let outcome: ClaimResult = "claimed";
  const tx = await adminDb()
    .ref(`webhookEvents/${eventKey}`)
    .transaction((current: WebhookEventRecord | null) => {
      if (current === null) {
        outcome = "claimed";
        return { kind, status: "processing", receivedAt: now, attempts: 1 } satisfies WebhookEventRecord;
      }
      if (current.status === "processed" || current.status === "ignored") {
        outcome = "duplicate";
        return undefined;
      }
      if (current.status === "processing" && now - current.receivedAt < STALE_CLAIM_MS) {
        outcome = "in_progress";
        return undefined;
      }
      outcome = "claimed";
      // A failed or stale claim is retried; RTDB drops the old error when set to null.
      return { ...current, status: "processing", receivedAt: now, attempts: (current.attempts ?? 0) + 1, error: null } as unknown as WebhookEventRecord;
    });
  return tx.committed ? "claimed" : outcome;
}

async function markEvent(eventKey: string, patch: Partial<WebhookEventRecord>) {
  await adminDb().ref(`webhookEvents/${eventKey}`).update(clean({ ...patch }));
}

/** Lead create/update writes for an AI call outcome. */
async function buildLeadUpdates(opts: {
  hotelId: string;
  contact: Contact | null;
  call: CallRecord;
  outcome: CallOutcome;
  phone: string;
}): Promise<{ updates: Record<string, unknown>; leadId?: string; status?: LeadStatus; newlyQualified: boolean }> {
  const { hotelId, contact, call, outcome, phone } = opts;
  const booking = call.extracted ?? {};
  if (!outcomeCreatesLead(outcome, booking)) return { updates: {}, newlyQualified: false };

  const db = adminDb();
  const now = Date.now();
  const proposed = leadStatusFor(outcome, booking);

  let existing: Lead | null = null;
  if (contact) {
    const leadId = (await db.ref(`leadByContact/${hotelId}/${contact.id}`).get()).val() as string | null;
    if (leadId) existing = (await db.ref(`leads/${hotelId}/${leadId}`).get()).val() as Lead | null;
  }

  if (existing && OPEN_LEAD_STATUSES.includes(existing.status)) {
    const status = mergeLeadStatus(existing.status, proposed);
    const prefix = `leads/${hotelId}/${existing.id}`;
    const updates: Record<string, unknown> = {
      [`${prefix}/status`]: status,
      [`${prefix}/callId`]: call.id,
      [`${prefix}/campaignId`]: call.campaignId ?? existing.campaignId ?? null,
      [`${prefix}/updatedAt`]: now,
    };
    for (const [k, v] of Object.entries(booking)) updates[`${prefix}/${k}`] = v;
    return { updates, leadId: existing.id, status, newlyQualified: status === "qualified" && existing.status !== "qualified" };
  }

  const leadId = newKey();
  const lead: Lead = clean({
    id: leadId,
    contactId: contact?.id,
    customerName: contact?.fullName ?? call.contactName ?? "Unknown caller",
    phone,
    status: proposed,
    source: "ai_call" as const,
    campaignId: call.campaignId,
    callId: call.id,
    ...booking,
    createdAt: now,
    updatedAt: now,
  });
  const updates: Record<string, unknown> = { [`leads/${hotelId}/${leadId}`]: lead };
  if (contact) updates[`leadByContact/${hotelId}/${contact.id}`] = leadId;
  return { updates, leadId, status: proposed, newlyQualified: proposed === "qualified" };
}

/* ------------------------------------------------------------------ */
/* Campaign attempt                                                    */
/* ------------------------------------------------------------------ */

export async function processCampaignAttempt(payload: CampaignAttemptPayload): Promise<ProcessResult> {
  const eventKey = `cmp_${safeKey(payload.attempt_id)}`;
  const claim = await claimEvent(eventKey, "campaign_attempt");
  if (claim === "duplicate") return { status: "duplicate" };
  if (claim === "in_progress") return { status: "in_progress" };

  const db = adminDb();
  try {
    // Route the event: signed metadata first, then the Sarvam campaign index.
    const meta = (payload.metadata ?? {}) as Record<string, unknown>;
    let hotelId = typeof meta.hotelId === "string" ? meta.hotelId : undefined;
    let campaignId = typeof meta.campaignId === "string" ? meta.campaignId : undefined;
    if (!hotelId || !campaignId) {
      const idx = (await db.ref(`sarvamCampaignIndex/${safeKey(payload.campaign_id)}`).get()).val() as
        | { hotelId: string; campaignId: string }
        | null;
      hotelId = idx?.hotelId;
      campaignId = idx?.campaignId;
    }
    if (!hotelId || !campaignId) {
      await markEvent(eventKey, { status: "ignored", error: "Unknown campaign", processedAt: Date.now() });
      return { status: "ignored", reason: "unknown campaign" };
    }

    const campaign = (await db.ref(`campaigns/${hotelId}/${campaignId}`).get()).val() as Campaign | null;
    if (!campaign || campaign.sarvam?.campaignId !== payload.campaign_id) {
      await markEvent(eventKey, { status: "ignored", hotelId, error: "Campaign mismatch", processedAt: Date.now() });
      return { status: "ignored", reason: "campaign mismatch" };
    }

    const contactId = payload.user_identifier ? safeKey(payload.user_identifier) : undefined;
    const contact = contactId
      ? ((await db.ref(`contacts/${hotelId}/${contactId}`).get()).val() as Contact | null)
      : null;

    const status = mapConnectivityToCallStatus(payload.connectivity_status, payload.completion_status);
    const connected = status === "connected";
    const transcript = normalizeTranscript(payload.interaction_transcript);
    const variables = normalizeAgentVariables({ ...(payload.final_agent_variables ?? {}), ...(payload.output_agent_variables ?? {}) });
    const { outcome, source } = determineOutcome({ connected, variables, transcript });
    const extracted = connected ? extractBookingRequirements(variables) : undefined;

    const now = Date.now();
    const callId = `att_${safeKey(payload.attempt_id)}`;
    const call: CallRecord = clean({
      id: callId,
      source: "campaign" as const,
      campaignId,
      contactId: contact?.id,
      contactName: contact?.fullName,
      phoneMasked: maskPhone(payload.user_phone_number),
      status,
      outcome,
      extractionSource: source,
      durationSec: payload.duration ?? undefined,
      startedAt: toEpoch(payload.start_datetime),
      endedAt: toEpoch(payload.end_datetime),
      initiatedAt: toEpoch(payload.executed_at) ?? now,
      retryAttempt: payload.retry_attempt ?? undefined,
      language: typeof variables.preferred_language === "string" ? variables.preferred_language : undefined,
      transcript,
      extracted: extracted && Object.keys(extracted).length ? extracted : undefined,
      sarvam: clean({
        attemptId: payload.attempt_id,
        interactionId: payload.interaction_id ?? undefined,
        campaignId: payload.campaign_id,
        cohortId: payload.cohort_id ?? undefined,
        appId: payload.app_id,
        appVersion: payload.app_version ?? undefined,
        agentPhoneNumber: payload.agent_phone_number ?? undefined,
        failureReason: payload.failure_reason ?? undefined,
        nextActionStatus: payload.next_action_status ?? undefined,
        completionStatus: payload.completion_status,
        connectivityStatus: payload.connectivity_status ?? undefined,
      }),
      createdAt: now,
      updatedAt: now,
    });

    const lead = await buildLeadUpdates({ hotelId, contact, call, outcome, phone: payload.user_phone_number });
    if (lead.leadId) call.leadId = lead.leadId;

    const updates: Record<string, unknown> = {
      [`calls/${hotelId}/${callId}`]: call,
      ...lead.updates,
    };

    // Honour opt-outs and wrong numbers immediately, across all future campaigns.
    if (outcome === "opted_out" || outcome === "wrong_number") {
      Object.assign(
        updates,
        await buildSuppressionUpdates(hotelId, payload.user_phone_number, {
          reason: outcome === "opted_out" ? "opt_out" : "wrong_number",
          source: "call",
          callId,
          contactId: contact?.id,
          createdBy: "system:sarvam-webhook",
          note: source === "heuristic" ? "Detected from transcript keywords — please verify." : undefined,
        }),
      );
    }

    const s = `campaigns/${hotelId}/${campaignId}/stats`;
    updates[`${s}/attempts`] = increment(1);
    // Retries dial the same guest again, so progress counts each guest once per campaign.
    const dialledRef = `campaignDialled/${hotelId}/${campaignId}/${contact?.id ?? phoneKey(payload.user_phone_number)}`;
    if (!(await db.ref(dialledRef).get()).exists()) {
      updates[dialledRef] = call.initiatedAt;
      updates[`${s}/guestsDialled`] = increment(1);
    }
    updates[`${s}/${connected ? "connected" : "notConnected"}`] = increment(1);
    if (outcome === "interested") updates[`${s}/interested`] = increment(1);
    if (outcome === "callback_requested") updates[`${s}/callbacks`] = increment(1);
    if (outcome === "opted_out") updates[`${s}/optOuts`] = increment(1);
    if (lead.newlyQualified) updates[`${s}/qualified`] = increment(1);
    if (payload.duration) updates[`${s}/totalDurationSec`] = increment(Math.round(payload.duration));
    updates[`${s}/lastEventAt`] = now;

    if (contact) {
      const c = `contacts/${hotelId}/${contact.id}`;
      updates[`${c}/lastContactedAt`] = call.initiatedAt;
      updates[`${c}/callCount`] = increment(1);
      updates[`${c}/lastOutcome`] = connected ? outcome : "no_conversation";
    }

    updates[`webhookEvents/${eventKey}/status`] = "processed";
    updates[`webhookEvents/${eventKey}/processedAt`] = now;
    updates[`webhookEvents/${eventKey}/hotelId`] = hotelId;
    updates[`webhookEvents/${eventKey}/callId`] = callId;

    await db.ref().update(updates);
    logger.info("webhook.campaign.processed", { hotelId, campaignId, callId, outcome, connected });
    return { status: "processed", callId, hotelId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markEvent(eventKey, { status: "failed", error: message.slice(0, 500) });
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Post-call refresh from the Analytics API                            */
/* ------------------------------------------------------------------ */

/**
 * Re-reads a call from Sarvam's Analytics API: finds the interaction (via the attempt if needed),
 * pulls the transcript and final agent variables, and re-runs extraction. Used when a webhook was
 * missed, arrived before post-call extraction finished, or had no transcript. Campaign statistics
 * are not changed here (they are counted once, from the webhook).
 */
export async function refreshCallFromSarvam(hotelId: string, callId: string): Promise<CallRecord> {
  const { findAttempt, getInteraction } = await import("@/lib/integrations/sarvam/calls");
  const db = adminDb();
  const ref = db.ref(`calls/${hotelId}/${callId}`);
  const call = (await ref.get()).val() as CallRecord | null;
  if (!call) throw new Error("Call not found.");
  const appId = call.sarvam.appId;
  if (!appId) throw new Error("This call has no Sarvam agent id, so it cannot be looked up.");

  let interactionId = call.sarvam.interactionId;
  const updates: Record<string, unknown> = {};
  let status = call.status;

  if (!interactionId && call.sarvam.attemptId) {
    const attempt = await findAttempt(appId, call.sarvam.attemptId, new Date(call.initiatedAt));
    if (attempt) {
      interactionId = attempt.interaction_id ?? undefined;
      status = mapConnectivityToCallStatus(attempt.connectivity_status, null);
      updates.status = status;
      if (attempt.duration_in_seconds != null) updates.durationSec = attempt.duration_in_seconds;
      if (attempt.failure_reason) updates["sarvam/failureReason"] = attempt.failure_reason;
    }
  }
  if (!interactionId) {
    await ref.update({ ...updates, updatedAt: Date.now() });
    return { ...call, ...(updates as Partial<CallRecord>) };
  }

  const interaction = await getInteraction(appId, interactionId);
  const transcript = normalizeTranscript(
    (interaction?.translate_transcript?.length ? interaction.translate_transcript : interaction?.original_transcript)?.map((t) => ({
      role: t.role,
      text: t.text,
    })),
  );
  const variables = normalizeAgentVariables(interaction?.agent_variables);
  const connected = status === "connected" || (interaction?.duration_in_seconds ?? 0) > 0;
  const { outcome, source } = determineOutcome({ connected, variables, transcript: transcript ?? call.transcript });
  const extracted = connected ? extractBookingRequirements(variables) : undefined;

  const now = Date.now();
  Object.assign(updates, {
    status: connected ? "connected" : status,
    outcome,
    extractionSource: source,
    "sarvam/interactionId": interactionId,
    durationSec: interaction?.duration_in_seconds ?? call.durationSec ?? null,
    startedAt: toEpoch(interaction?.start_datetime) ?? call.startedAt ?? null,
    endedAt: toEpoch(interaction?.end_datetime) ?? call.endedAt ?? null,
    language: interaction?.language_name ?? call.language ?? null,
    updatedAt: now,
  });
  if (transcript?.length) updates.transcript = transcript;
  if (extracted && Object.keys(extracted).length) updates.extracted = extracted;

  const multi: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(updates)) multi[`calls/${hotelId}/${callId}/${k}`] = v;

  if (call.source === "campaign" && !call.leadId) {
    const contact = call.contactId
      ? ((await db.ref(`contacts/${hotelId}/${call.contactId}`).get()).val() as Contact | null)
      : null;
    if (contact) {
      const lead = await buildLeadUpdates({
        hotelId,
        contact,
        call: { ...call, extracted: extracted ?? call.extracted },
        outcome,
        phone: contact.phone,
      });
      Object.assign(multi, lead.updates);
      if (lead.leadId) multi[`calls/${hotelId}/${callId}/leadId`] = lead.leadId;
    }
  }
  await db.ref().update(multi);
  return (await ref.get()).val() as CallRecord;
}

/* ------------------------------------------------------------------ */
/* Instant outbound (test calls)                                       */
/* ------------------------------------------------------------------ */

export async function verifyInstantToken(hotelId: string, callId: string, token: string): Promise<boolean> {
  const stored = (await adminDb().ref(`callWebhookTokens/${safeKey(hotelId)}/${safeKey(callId)}`).get()).val() as string | null;
  if (!stored) return false;
  const a = Buffer.from(stored);
  const b = Buffer.from(hashToken(token));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function processInstantOutbound(
  payload: InstantOutboundPayload,
  hotelId: string,
  callId: string,
): Promise<ProcessResult> {
  const db = adminDb();
  const existing = (await db.ref(`calls/${hotelId}/${callId}`).get()).val() as CallRecord | null;
  if (!existing || existing.sarvam.attemptId !== payload.attempt_id) {
    return { status: "ignored", reason: "unknown call" };
  }

  const eventKey = `out_${safeKey(payload.attempt_id)}`;
  const claim = await claimEvent(eventKey, "instant_outbound");
  if (claim === "duplicate") return { status: "duplicate" };
  if (claim === "in_progress") return { status: "in_progress" };

  try {
    const status = mapInstantStatus(payload.status);
    const connected = status === "connected";
    const transcript = normalizeTranscript(payload.interaction_transcript);
    const variables = normalizeAgentVariables({ ...(payload.final_agent_variables ?? {}), ...(payload.output_agent_variables ?? {}) });
    const { outcome, source } = determineOutcome({ connected, variables, transcript });
    const extracted = connected ? extractBookingRequirements(variables) : undefined;
    const now = Date.now();
    const prefix = `calls/${hotelId}/${callId}`;

    const updates: Record<string, unknown> = {
      [`${prefix}/status`]: status,
      [`${prefix}/outcome`]: outcome,
      [`${prefix}/extractionSource`]: source,
      [`${prefix}/durationSec`]: payload.duration ?? null,
      [`${prefix}/endedAt`]: connected ? now : null,
      [`${prefix}/transcript`]: transcript ?? null,
      [`${prefix}/extracted`]: extracted && Object.keys(extracted).length ? extracted : null,
      [`${prefix}/sarvam/interactionId`]: payload.interaction_id ?? null,
      [`${prefix}/sarvam/failureReason`]: payload.failure_reason ?? null,
      [`${prefix}/sarvam/appVersion`]: payload.app_version ?? existing.sarvam.appVersion ?? null,
      [`${prefix}/updatedAt`]: now,
      [`callWebhookTokens/${hotelId}/${callId}`]: null,
      [`webhookEvents/${eventKey}/status`]: "processed",
      [`webhookEvents/${eventKey}/processedAt`]: now,
      [`webhookEvents/${eventKey}/hotelId`]: hotelId,
      [`webhookEvents/${eventKey}/callId`]: callId,
    };
    await db.ref().update(updates);
    logger.info("webhook.outbound.processed", { hotelId, callId, status });
    return { status: "processed", callId, hotelId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markEvent(eventKey, { status: "failed", error: message.slice(0, 500) });
    throw error;
  }
}
