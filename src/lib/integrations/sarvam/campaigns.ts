import "server-only";
import { requireSarvamEnv, sarvamRequest, workspacePath } from "./client";
import type {
  SarvamCampaign,
  SarvamCampaignAction,
  SarvamCohort,
  SarvamCohortUserRecord,
  SarvamCreateCampaignRequest,
  SarvamPaginated,
  SarvamUpdateCampaignRequest,
} from "./types";

/**
 * Campaign operations — Campaigns & Cohorts service (base path /scheduling).
 *   POST  /v1/orgs/{org}/workspaces/{ws}/campaigns                       Create Campaign
 *   GET   /v1/orgs/{org}/workspaces/{ws}/campaigns                       List Campaigns
 *   GET   /v1/orgs/{org}/workspaces/{ws}/campaigns/{id}                  Get Campaign
 *   PATCH /v1/orgs/{org}/workspaces/{ws}/campaigns/{id}                  Update Campaign (paused/scheduled only)
 *   PUT   /v1/orgs/{org}/workspaces/{ws}/campaigns/{id}/status           pause | resume | cancel
 *   POST  /v1/orgs/{org}/workspaces/{ws}/campaigns/{id}/cohorts/stream   Stream Cohort (≤1000 users)
 *   GET   /v1/orgs/{org}/workspaces/{ws}/campaigns/{id}/cohorts          List Cohorts (search by name)
 *
 * Not used: cohorts/upload with cohort_category=stop_file (exclude cohort). It needs a
 * "cohort transformation file" whose JSON format is not documented, so exclusions from a
 * running campaign are flagged in the app and applied in the Sarvam dashboard instead.
 */

export const COHORT_STREAM_LIMIT = 1000;

function campaignsPath() {
  return `${workspacePath(requireSarvamEnv())}/campaigns`;
}

export function createCampaign(body: SarvamCreateCampaignRequest) {
  return sarvamRequest<SarvamCampaign>({
    service: "scheduling",
    path: campaignsPath(),
    method: "POST",
    body,
    retry: false,
  });
}

export function getCampaign(campaignId: string) {
  return sarvamRequest<SarvamCampaign>({
    service: "scheduling",
    path: `${campaignsPath()}/${encodeURIComponent(campaignId)}`,
  });
}

export function listCampaigns(params: { limit?: number; offset?: number } = {}) {
  return sarvamRequest<SarvamPaginated<SarvamCampaign>>({
    service: "scheduling",
    path: campaignsPath(),
    query: { limit: params.limit ?? 10, offset: params.offset ?? 0 },
  });
}

export function updateCampaign(campaignId: string, body: SarvamUpdateCampaignRequest) {
  return sarvamRequest<SarvamCampaign>({
    service: "scheduling",
    path: `${campaignsPath()}/${encodeURIComponent(campaignId)}`,
    method: "PATCH",
    body,
  });
}

export function updateCampaignStatus(campaignId: string, action: SarvamCampaignAction) {
  return sarvamRequest<SarvamCampaign>({
    service: "scheduling",
    path: `${campaignsPath()}/${encodeURIComponent(campaignId)}/status`,
    method: "PUT",
    body: { action },
  });
}

/** Cohort names: 1–50 chars of letters, numbers, spaces, underscores and hyphens. */
export function toCohortName(name: string): string {
  const cleaned = name.replace(/[^\w\- ]+/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "Cohort").slice(0, 50);
}

/**
 * Streams one batch of users (at most 1000, the documented per-request maximum) as a cohort.
 * Not retried automatically: a retry after an ambiguous failure could queue the same people
 * twice. Callers check `findCohortByName` before re-sending a batch.
 */
export async function streamCohort(campaignId: string, name: string, users: SarvamCohortUserRecord[]): Promise<SarvamCohort> {
  if (users.length === 0 || users.length > COHORT_STREAM_LIMIT) {
    throw new Error(`A cohort stream must contain 1-${COHORT_STREAM_LIMIT} users (got ${users.length}).`);
  }
  return sarvamRequest<SarvamCohort>({
    service: "scheduling",
    path: `${campaignsPath()}/${encodeURIComponent(campaignId)}/cohorts/stream`,
    method: "POST",
    body: { name: toCohortName(name), users },
    retry: false,
  });
}

/** GET .../campaigns/{id}/cohorts?search= — used to detect a batch that was already accepted. */
export function listCohorts(campaignId: string, params: { search?: string; limit?: number; offset?: number } = {}) {
  return sarvamRequest<SarvamPaginated<SarvamCohort>>({
    service: "scheduling",
    path: `${campaignsPath()}/${encodeURIComponent(campaignId)}/cohorts`,
    query: { search: params.search, limit: params.limit ?? 100, offset: params.offset ?? 0 },
  });
}

export async function findCohortByName(campaignId: string, name: string): Promise<SarvamCohort | null> {
  const wanted = toCohortName(name);
  const page = await listCohorts(campaignId, { search: wanted, limit: 100 });
  return page.items.find((c) => c.name === wanted && c.cohort_category !== "stop_file") ?? null;
}
