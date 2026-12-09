import "server-only";
import { requireSarvamEnv, sarvamRequest, workspacePath } from "./client";
import type {
  SarvamInteraction,
  SarvamInteractionTranscript,
  SarvamOutboundRequest,
  SarvamOutboundResponse,
  SarvamPaginated,
} from "./types";

/**
 * Call operations.
 *
 * Instant outbound (base path /outbounds):
 *   POST /v1/orgs/{org}/workspaces/{ws}/outbounds        → { attempt_id }
 *
 * Analytics (base path /analytics), agent-scoped by app_id, X-API-Key only:
 *   GET /v1/{org}/{ws}/{app_id}/interactions                    List interactions
 *   GET /v1/{org}/{ws}/{app_id}/transcripts/{interaction_id}    Get transcript
 *   GET /v1/{org}/{ws}/{app_id}/recordings/{interaction_id}     Get recording (audio)
 * List responses are cached by Sarvam for 60 s and rate-limited per key (429 + Retry-After).
 */

export function placeInstantOutbound(body: SarvamOutboundRequest) {
  return sarvamRequest<SarvamOutboundResponse>({
    service: "outbounds",
    path: `${workspacePath(requireSarvamEnv())}/outbounds`,
    method: "POST",
    body,
    retry: false,
  });
}

function analyticsPath(appId: string) {
  const env = requireSarvamEnv();
  return `/v1/${encodeURIComponent(env.SARVAM_ORG_ID)}/${encodeURIComponent(env.SARVAM_WORKSPACE_ID)}/${encodeURIComponent(appId)}`;
}

/** Interaction IDs look like `20261007/<id>`; the slash may be sent as-is. */
function interactionSegment(interactionId: string) {
  if (!/^\d{8}\/.+$/.test(interactionId)) {
    throw new Error("Invalid interaction id format. Expected <YYYYMMDD>/<id>.");
  }
  const [date, ...rest] = interactionId.split("/");
  return `${date}/${encodeURIComponent(rest.join("/"))}`;
}

/** Fetches a single interaction (with transcript) by id. */
export async function getInteraction(appId: string, interactionId: string): Promise<SarvamInteraction | null> {
  const day = interactionId.slice(0, 8);
  const start = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}T00:00:00Z`;
  // The interaction date prefix is in UTC; allow a 2-day window to cover timezone edges.
  const end = new Date(Date.parse(start) + 2 * 86_400_000 - 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const startWithSlack = new Date(Date.parse(start) - 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");

  const page = await sarvamRequest<SarvamPaginated<SarvamInteraction>>({
    service: "analytics",
    path: `${analyticsPath(appId)}/interactions`,
    query: {
      start_datetime: startWithSlack,
      end_datetime: end,
      limit: 1,
      include_transcript: true,
      filter_conditions: JSON.stringify([{ field: "interaction_id", operator: "equals", value: interactionId }]),
    },
  });
  return page.items[0] ?? null;
}

export interface SarvamAttempt {
  attempt_id?: string | null;
  interaction_id?: string | null;
  connectivity_status?: string | null;
  failure_reason?: string | null;
  duration_in_seconds?: number | null;
  attempted_at?: string | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  agent_variables?: Record<string, unknown> | null;
}

/** Looks up one attempt by id (used when the webhook never arrived). */
export async function findAttempt(appId: string, attemptId: string, since: Date): Promise<SarvamAttempt | null> {
  const fmt = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const page = await sarvamRequest<SarvamPaginated<SarvamAttempt>>({
    service: "analytics",
    path: `${analyticsPath(appId)}/attempts`,
    query: {
      start_datetime: fmt(new Date(since.getTime() - 3_600_000)),
      end_datetime: fmt(new Date()),
      limit: 1,
      filter_conditions: JSON.stringify([{ field: "attempt_id", operator: "equals", value: attemptId }]),
    },
  });
  return page.items[0] ?? null;
}

export function getTranscript(appId: string, interactionId: string) {
  return sarvamRequest<SarvamInteractionTranscript>({
    service: "analytics",
    path: `${analyticsPath(appId)}/transcripts/${interactionSegment(interactionId)}`,
  });
}

/** Returns the raw upstream Response so the audio can be streamed without buffering. */
export function getRecording(appId: string, interactionId: string) {
  return sarvamRequest<Response>({
    service: "analytics",
    path: `${analyticsPath(appId)}/recordings/${interactionSegment(interactionId)}`,
    raw: true,
    timeoutMs: 60_000,
  });
}
