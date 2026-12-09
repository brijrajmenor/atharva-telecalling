import "server-only";
import { isComplianceComplete } from "@/lib/compliance";
import type { campaignInputSchema } from "@/lib/domain/schemas";
import type { z } from "zod";
import type {
  AgentConfiguration,
  Campaign,
  CampaignLaunchProgress,
  CampaignStatus,
  Contact,
  HotelSettings,
} from "@/lib/domain/types";
import { phoneKey } from "@/lib/phone";
import { selectContacts } from "@/lib/audience";

export { selectContacts };
import {
  checkAgentReadiness,
  createCampaign as sarvamCreateCampaign,
  getCampaign as sarvamGetCampaign,
  findCohortByName,
  mapSarvamCampaignStatus,
  streamCohort,
  toCohortName,
  toCohortUser,
  updateCampaign as sarvamUpdateCampaign,
  updateCampaignStatus as sarvamUpdateCampaignStatus,
  type SarvamCampaignAppConfig,
  type SarvamCreateCampaignRequest,
} from "@/lib/integrations/sarvam";
import { getSarvamEnv, isCallingEnabled } from "./env";
import { adminDb, increment } from "./firebase-admin";
import { HttpError } from "./http";
import { logger } from "./logger";
import { clean, newKey } from "./contacts";
import { settledValue } from "./settled";

const TERMINAL: CampaignStatus[] = ["completed", "stopped", "failed"];
type CampaignInputParsed = z.output<typeof campaignInputSchema>;

/** Maps validated form input to the stored campaign shape. */
export function toCampaignRecord(
  input: CampaignInputParsed,
): Omit<Campaign, "id" | "status" | "createdAt" | "updatedAt" | "createdBy"> {
  return {
    name: input.name,
    description: input.description,
    offer: input.offer,
    agentConfigId: input.agentConfigId,
    contactSelection: clean({
      mode: input.contactSelection.mode,
      sources: input.contactSelection.mode === "filtered" ? input.contactSelection.sources : undefined,
      languages: input.contactSelection.mode === "filtered" ? input.contactSelection.languages : undefined,
      contactIds:
        input.contactSelection.mode === "selected" && input.contactSelection.contactIds?.length
          ? Object.fromEntries(input.contactSelection.contactIds.map((id) => [id, true as const]))
          : undefined,
    }),
    language: input.language,
    schedule: input.schedule,
    attemptsPerSecond: input.attemptsPerSecond,
    maxRetries: input.maxRetries,
    retryIntervalMinutes: input.retryIntervalMinutes,
    retryOn: input.retryOn,
  };
}

export async function loadCampaign(hotelId: string, campaignId: string): Promise<Campaign> {
  const campaign = (await adminDb().ref(`campaigns/${hotelId}/${campaignId}`).get()).val() as Campaign | null;
  if (!campaign) throw new HttpError(404, "Campaign not found.");
  return campaign;
}

function historyEntry(action: string, by: string, note?: string) {
  return { [`history/${newKey()}`]: clean({ at: Date.now(), by, action, note }) };
}

function buildAppConfig(campaign: Campaign, agent: AgentConfiguration, hotelId: string): SarvamCampaignAppConfig {
  const env = getSarvamEnv();
  if (!env?.SARVAM_WEBHOOK_ID) {
    throw new HttpError(
      503,
      "SARVAM_WEBHOOK_ID is not set. Create a webhook in Sarvam (Settings → Webhooks) pointing to /api/webhooks/sarvam/campaign and add its ID and signing secret to the server environment.",
    );
  }
  return {
    app_id: agent.sarvam.appId!,
    app_version: agent.sarvam.appVersion!,
    app_type: "agent",
    attempts_per_second: campaign.attemptsPerSecond,
    connection_configs: [
      { connection_id: agent.sarvam.connectionId!, phone_numbers: agent.sarvam.agentPhoneNumbers!, weight: 1 },
    ],
    retry_config: {
      max_retries: campaign.maxRetries,
      retry_interval_minutes: campaign.retryIntervalMinutes,
      retry_on: {
        no_answer: { enabled: campaign.retryOn.noAnswer },
        busy: { enabled: campaign.retryOn.busy },
        failed: { enabled: campaign.retryOn.failed },
      },
    },
    phone_rotation: { agent: (agent.sarvam.agentPhoneNumbers?.length ?? 0) > 1 },
    // Signed deliveries via the stored webhook config; metadata routes the event to this campaign.
    webhook_config: { webhook_id: env.SARVAM_WEBHOOK_ID, metadata: { hotelId, campaignId: campaign.id } },
  };
}

function toSarvamSchedule(campaign: Campaign) {
  return {
    timezone: campaign.schedule.timezone,
    allowed_start_time: campaign.schedule.allowedStartTime,
    allowed_end_time: campaign.schedule.allowedEndTime,
    allowed_days: campaign.schedule.allowedDays,
  };
}

/** Every precondition for dialing real customers. Throws a user-readable error when one fails. */
export async function assertCanDial(hotelId: string, opts: { forCampaign: boolean }) {
  if (!isCallingEnabled()) {
    throw new HttpError(
      403,
      "Outbound calling is switched off on the server (OUTBOUND_CALLING_ENABLED is not \"true\"). Turn it on only after the compliance checklist is verified.",
    );
  }
  if (!getSarvamEnv()) throw new HttpError(503, "Sarvam credentials are not configured on the server.");
  if (opts.forCampaign) {
    const settings = (await adminDb().ref(`settings/${hotelId}`).get()).val() as HotelSettings | null;
    if (!isComplianceComplete(settings?.compliance)) {
      throw new HttpError(
        403,
        "The compliance checklist for this hotel has not been verified by an admin. Complete it in Settings → Compliance before launching campaigns.",
      );
    }
  }
}

/** Contacts per upload request. Well under Sarvam's 1000 limit and quick on serverless functions. */
export const LAUNCH_BATCH_SIZE = 500;
/** Sarvam's start time cannot be edited after creation, so leave room to finish uploading first. */
const UPLOAD_BUFFER_MS = 5 * 60_000;
/** A batch upload holds the lock this long; a crashed request frees it automatically. */
const BATCH_LOCK_MS = 90_000;

/** Server-only upload job at campaignLaunchJobs/{hotelId}/{campaignId}. */
interface LaunchJob {
  sarvamCampaignId: string;
  contactIds: string[];
  batchSize: number;
  totalBatches: number;
  nextBatch: number;
  lock?: { batch: number; until: number; token: string } | null;
  /** Batches whose request reached Sarvam at least once (checked before re-sending). */
  sent?: Record<string, true>;
}

export interface LaunchProgressResult {
  status: CampaignStatus;
  totalBatches: number;
  nextBatch: number;
  queued: number;
  uploaded: number;
  skipped: number;
  excluded?: number;
  startsAt: string;
  done: boolean;
}

function cohortNameFor(campaignName: string, batch: number, total: number) {
  return toCohortName(total > 1 ? `${campaignName.slice(0, 40)} part ${batch + 1}` : campaignName);
}

/**
 * Step 1 of a launch: checks every gate, snapshots the eligible contacts and creates the
 * Sarvam campaign. Contacts are uploaded afterwards by `uploadLaunchBatch`, one request per batch.
 */
export async function prepareLaunch(hotelId: string, campaignId: string, actorUid: string): Promise<LaunchProgressResult> {
  const db = adminDb();
  await assertCanDial(hotelId, { forCampaign: true });

  // Claim the draft so two clicks cannot create two Sarvam campaigns. A null first pass is the
  // SDK's empty local cache; returning null makes it retry against the server value.
  const claim = await db.ref(`campaigns/${hotelId}/${campaignId}/status`).transaction((status: CampaignStatus | null) => {
    if (status === null) return null;
    if (status === "draft" || status === "failed") return "launching";
    return undefined;
  });
  if (!claim.committed || claim.snapshot.val() !== "launching") {
    throw new HttpError(409, claim.snapshot.val() === null ? "Campaign not found." : "This campaign has already been launched.");
  }

  const ref = db.ref(`campaigns/${hotelId}/${campaignId}`);
  let sarvamCampaignId: string | undefined;
  try {
    // The contact list does not depend on the campaign, so read it alongside the campaign and
    // agent. It is awaited only after their checks pass, so errors keep their original order.
    const contactsRead = db.ref(`contacts/${hotelId}`).get();
    void contactsRead.catch(() => undefined);
    const campaign = (await ref.get()).val() as Campaign;
    const agent = (await db.ref(`agentConfigurations/${hotelId}/${campaign.agentConfigId}`).get()).val() as AgentConfiguration | null;
    const readiness = checkAgentReadiness(agent);
    if (!readiness.ready) {
      throw new HttpError(422, `The agent configuration is missing: ${readiness.missing.join(", ")}.`);
    }
    if (Date.parse(campaign.schedule.endAt) <= Date.now() + UPLOAD_BUFFER_MS) {
      throw new HttpError(422, "The campaign end time has passed or is too close. Edit the schedule first.");
    }

    const contacts = Object.values(((await contactsRead).val() ?? {}) as Record<string, Contact>);
    const { included, excluded } = selectContacts(campaign, contacts);
    if (!included.length) {
      throw new HttpError(
        422,
        "No eligible contacts match this campaign. Contacts need recorded consent, a valid Indian number, and must not be suppressed or on the NDNC registry.",
      );
    }

    const startMs = Math.max(Date.parse(campaign.schedule.startAt), Date.now() + UPLOAD_BUFFER_MS);
    const body: SarvamCreateCampaignRequest = {
      name: campaign.name,
      description: campaign.description ?? null,
      app_config: buildAppConfig(campaign, agent!, hotelId),
      start_timestamp: new Date(startMs).toISOString(),
      end_timestamp: new Date(campaign.schedule.endAt).toISOString(),
      allowed_schedule: toSarvamSchedule(campaign),
    };
    const created = await sarvamCreateCampaign(body);
    sarvamCampaignId = created.campaign_id;

    const totalBatches = Math.ceil(included.length / LAUNCH_BATCH_SIZE);
    const now = Date.now();
    const job: LaunchJob = {
      sarvamCampaignId,
      contactIds: included.map((c) => c.id),
      batchSize: LAUNCH_BATCH_SIZE,
      totalBatches,
      nextBatch: 0,
    };
    const launch: CampaignLaunchProgress = {
      totalBatches,
      nextBatch: 0,
      queued: included.length,
      uploaded: 0,
      skipped: 0,
      startsAt: new Date(startMs).toISOString(),
      startedAt: now,
    };
    await db.ref().update({
      [`sarvamCampaignIndex/${sarvamCampaignId}`]: { hotelId, campaignId },
      [`campaignLaunchJobs/${hotelId}/${campaignId}`]: job,
      [`campaigns/${hotelId}/${campaignId}/launch`]: launch,
      [`campaigns/${hotelId}/${campaignId}/pendingExclusions`]: null,
      [`campaigns/${hotelId}/${campaignId}/sarvam`]: { campaignId: sarvamCampaignId, rawStatus: created.status, lastSyncedAt: now },
      [`campaigns/${hotelId}/${campaignId}/stats`]: { contactsQueued: 0, contactsExcluded: excluded },
      [`campaigns/${hotelId}/${campaignId}/updatedAt`]: now,
      ...prefixKeys(`campaigns/${hotelId}/${campaignId}`, historyEntry("launch_started", actorUid, `${included.length} eligible contacts, ${excluded} excluded`)),
    });
    logger.info("campaign.launch.prepared", { hotelId, campaignId, queued: included.length, excluded, totalBatches });
    return { status: "launching", ...launch, excluded, done: false };
  } catch (error) {
    await failLaunch(hotelId, campaignId, actorUid, error, sarvamCampaignId);
    throw error;
  }
}

function prefixKeys(prefix: string, obj: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [`${prefix}/${k}`, v]));
}

async function failLaunch(hotelId: string, campaignId: string, actorUid: string, error: unknown, sarvamCampaignId?: string) {
  const message = error instanceof Error ? error.message : "Launch failed.";
  // If Sarvam created the campaign but a later step failed, cancel it so nothing dials unexpectedly.
  if (sarvamCampaignId) {
    try {
      await sarvamUpdateCampaignStatus(sarvamCampaignId, "cancel");
    } catch (cancelError) {
      logger.error("campaign.launch.cancel_failed", {
        hotelId,
        campaignId,
        message: cancelError instanceof Error ? cancelError.message : "unknown",
      });
    }
  }
  await adminDb()
    .ref()
    .update({
      [`campaignLaunchJobs/${hotelId}/${campaignId}`]: null,
      [`campaigns/${hotelId}/${campaignId}/status`]: sarvamCampaignId ? "failed" : "draft",
      [`campaigns/${hotelId}/${campaignId}/updatedAt`]: Date.now(),
      [`campaigns/${hotelId}/${campaignId}/sarvam/lastError`]: message.slice(0, 500),
      ...(sarvamCampaignId ? { [`campaigns/${hotelId}/${campaignId}/sarvam/campaignId`]: sarvamCampaignId } : {}),
      ...prefixKeys(`campaigns/${hotelId}/${campaignId}`, historyEntry("launch_failed", actorUid, message.slice(0, 300))),
    });
}

/**
 * Step 2 of a launch, called repeatedly by the browser until `done`: uploads the next batch
 * of contacts as one Sarvam cohort. Each contact's eligibility is checked again at upload
 * time, so anyone who opted out after the launch started is never sent to Sarvam.
 */
export async function uploadLaunchBatch(hotelId: string, campaignId: string, actorUid: string): Promise<LaunchProgressResult> {
  const db = adminDb();
  // Both checks read the database, so run them together; errors keep their original order.
  const [campaignRead, dialCheck] = await Promise.allSettled([
    loadCampaign(hotelId, campaignId),
    assertCanDial(hotelId, { forCampaign: true }),
  ]);
  const campaign = settledValue(campaignRead);
  if (campaign.status !== "launching" || !campaign.launch) {
    throw new HttpError(409, "This campaign has no contact upload in progress.");
  }
  settledValue(dialCheck);

  const jobRef = db.ref(`campaignLaunchJobs/${hotelId}/${campaignId}`);
  const token = newKey();
  const tx = await jobRef.transaction((job: LaunchJob | null) => {
    if (job === null) return null;
    if (job.nextBatch >= job.totalBatches) return undefined;
    if (job.lock && job.lock.until > Date.now()) return undefined;
    return { ...job, lock: { batch: job.nextBatch, until: Date.now() + BATCH_LOCK_MS, token } };
  });
  const job = tx.snapshot.val() as LaunchJob | null;
  if (!job) throw new HttpError(409, "The upload job for this campaign no longer exists. Stop the campaign and launch it again.");
  if (!tx.committed || job.lock?.token !== token) {
    if (job.nextBatch >= job.totalBatches) return finalizeLaunch(hotelId, campaignId, actorUid);
    throw new HttpError(409, "Another upload for this campaign is in progress. Try again in a minute.");
  }

  const batch = job.lock.batch;
  const prefix = `campaigns/${hotelId}/${campaignId}`;
  try {
    const ids = job.contactIds.slice(batch * job.batchSize, (batch + 1) * job.batchSize);
    // The agent is only needed if someone is still eligible, but reading it alongside the
    // contact checks saves a round trip in the usual case. A failed read surfaces only if used.
    const agentRead = (async () =>
      (await db.ref(`agentConfigurations/${hotelId}/${campaign.agentConfigId}`).get()).val() as AgentConfiguration)();
    void agentRead.catch(() => undefined);
    const contacts = (await Promise.all(ids.map((id) => db.ref(`contacts/${hotelId}/${id}`).get()))).map(
      (s) => s.val() as Contact | null,
    );
    const suppressed = await Promise.all(
      contacts.map((c) => (c ? db.ref(`suppressionList/${hotelId}/${phoneKey(c.phone)}`).get().then((s) => s.exists()) : true)),
    );
    const eligibleNow = contacts.filter((c, i): c is Contact => !!c && c.eligible === true && !suppressed[i]);

    let accepted = 0;
    const updates: Record<string, unknown> = {};
    if (eligibleNow.length) {
      const agent = await agentRead;
      const name = cohortNameFor(campaign.name, batch, job.totalBatches);
      let cohort = job.sent?.[String(batch)] ? await findCohortByName(job.sarvamCampaignId, name) : null;
      if (!cohort) {
        await jobRef.child(`sent/${batch}`).set(true);
        cohort = await streamCohort(
          job.sarvamCampaignId,
          name,
          eligibleNow.map((c) => toCohortUser(c, agent, campaign.language, campaign.offer)),
        );
      }
      accepted = cohort.result?.valid_records ?? eligibleNow.length;
      updates[`${prefix}/sarvam/cohorts/${cohort.cohort_id.replace(/[.#$/[\]]/g, "_")}`] = {
        name: cohort.name,
        size: accepted,
        createdAt: Date.now(),
      };
      for (const c of eligibleNow) updates[`contactCampaigns/${hotelId}/${c.id}/${campaignId}`] = true;
    }

    const next = batch + 1;
    Object.assign(updates, {
      [`campaignLaunchJobs/${hotelId}/${campaignId}/nextBatch`]: next,
      [`campaignLaunchJobs/${hotelId}/${campaignId}/lock`]: null,
      [`${prefix}/launch/nextBatch`]: next,
      [`${prefix}/launch/uploaded`]: increment(accepted),
      [`${prefix}/launch/skipped`]: increment(ids.length - eligibleNow.length),
      [`${prefix}/launch/lastError`]: null,
      [`${prefix}/stats/contactsQueued`]: increment(accepted),
      [`${prefix}/updatedAt`]: Date.now(),
    });
    await db.ref().update(updates);
    logger.info("campaign.launch.batch", { hotelId, campaignId, batch, accepted, skipped: ids.length - eligibleNow.length });

    if (next >= job.totalBatches) return finalizeLaunch(hotelId, campaignId, actorUid);
    const launch = (await db.ref(`${prefix}/launch`).get()).val() as CampaignLaunchProgress;
    return { status: "launching", ...launch, done: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    await db.ref().update({
      [`campaignLaunchJobs/${hotelId}/${campaignId}/lock`]: null,
      [`${prefix}/launch/lastError`]: message.slice(0, 300),
    });
    throw error;
  }
}

/** Marks the launch complete and adopts Sarvam's campaign status. */
async function finalizeLaunch(hotelId: string, campaignId: string, actorUid: string): Promise<LaunchProgressResult> {
  const db = adminDb();
  const prefix = `campaigns/${hotelId}/${campaignId}`;
  const campaign = await loadCampaign(hotelId, campaignId);
  const launch = campaign.launch!;
  const sarvamId = campaign.sarvam?.campaignId;
  if (campaign.status !== "launching") {
    return { status: campaign.status, ...launch, done: true };
  }
  if (!launch.uploaded) {
    await failLaunch(hotelId, campaignId, actorUid, new Error("No contacts were still eligible when the upload ran."), sarvamId);
    throw new HttpError(422, "No contacts were still eligible when the upload ran, so the Sarvam campaign was cancelled.");
  }
  let status: CampaignStatus = "scheduled";
  let rawStatus: string | undefined;
  if (sarvamId) {
    try {
      const remote = await sarvamGetCampaign(sarvamId);
      status = mapSarvamCampaignStatus(remote.status);
      rawStatus = remote.status;
    } catch (error) {
      logger.warn("campaign.launch.status_read_failed", { hotelId, campaignId, message: error instanceof Error ? error.message : "unknown" });
    }
  }
  const now = Date.now();
  await db.ref().update({
    [`campaignLaunchJobs/${hotelId}/${campaignId}`]: null,
    [`${prefix}/status`]: status,
    [`${prefix}/launchedAt`]: now,
    [`${prefix}/updatedAt`]: now,
    [`${prefix}/launch/completedAt`]: now,
    [`${prefix}/sarvam/lastSyncedAt`]: now,
    [`${prefix}/sarvam/lastError`]: null,
    ...(rawStatus ? { [`${prefix}/sarvam/rawStatus`]: rawStatus } : {}),
    ...prefixKeys(prefix, historyEntry("launched", actorUid, `${launch.uploaded} contacts queued in Sarvam${launch.skipped ? `, ${launch.skipped} skipped as no longer eligible` : ""}`)),
  });
  logger.info("campaign.launched", { hotelId, campaignId, uploaded: launch.uploaded, skipped: launch.skipped });
  return { status, ...launch, completedAt: now, done: true } as LaunchProgressResult;
}

export async function applyCampaignAction(
  hotelId: string,
  campaignId: string,
  action: "pause" | "resume" | "stop" | "clear_exclusions",
  actorUid: string,
): Promise<CampaignStatus> {
  const campaign = await loadCampaign(hotelId, campaignId);
  if (action === "clear_exclusions") {
    const count = Object.keys(campaign.pendingExclusions ?? {}).length;
    await adminDb().ref(`campaigns/${hotelId}/${campaignId}`).update({
      pendingExclusions: null,
      updatedAt: Date.now(),
      ...historyEntry("exclusions_handled", actorUid, `${count} ${count === 1 ? "number" : "numbers"} marked as excluded in Sarvam`),
    });
    return campaign.status;
  }
  if (campaign.status === "launching" && !campaign.sarvam?.campaignId && action === "stop") {
    // The launch request died before Sarvam created anything: nothing can dial, so return to draft.
    await adminDb()
      .ref()
      .update({
        [`campaignLaunchJobs/${hotelId}/${campaignId}`]: null,
        ...prefixKeys(`campaigns/${hotelId}/${campaignId}`, {
          status: "draft",
          launch: null,
          updatedAt: Date.now(),
          ...historyEntry("launch_reset", actorUid, "Interrupted launch returned to draft"),
        }),
      });
    return "draft";
  }
  if (campaign.status === "draft") {
    if (action !== "stop") throw new HttpError(409, "Draft campaigns are not running.");
    await adminDb().ref(`campaigns/${hotelId}/${campaignId}`).update({
      status: "stopped",
      updatedAt: Date.now(),
      ...historyEntry("stopped", actorUid, "Draft discarded before launch"),
    });
    return "stopped";
  }
  if (TERMINAL.includes(campaign.status)) throw new HttpError(409, "This campaign has already finished.");
  const sarvamId = campaign.sarvam?.campaignId;
  if (!sarvamId) throw new HttpError(409, "This campaign has no Sarvam campaign attached.");

  const allowed: Record<string, CampaignStatus[]> = {
    pause: ["running"],
    resume: ["paused"],
    stop: ["launching", "scheduled", "running", "paused"],
  };
  if (!allowed[action].includes(campaign.status)) {
    throw new HttpError(409, `You can't ${action} a campaign that is ${campaign.status}.`);
  }
  if (action === "resume") await assertCanDial(hotelId, { forCampaign: true });

  const result = await sarvamUpdateCampaignStatus(sarvamId, action === "stop" ? "cancel" : action);
  const status = mapSarvamCampaignStatus(result.status);
  await adminDb()
    .ref()
    .update({
      ...prefixKeys(`campaigns/${hotelId}/${campaignId}`, {
        status,
        updatedAt: Date.now(),
        "sarvam/rawStatus": result.status,
        "sarvam/lastSyncedAt": Date.now(),
        ...historyEntry(action === "stop" ? "stopped" : `${action}d`, actorUid),
      }),
      // A stopped launch has nothing left to upload.
      ...(action === "stop" ? { [`campaignLaunchJobs/${hotelId}/${campaignId}`]: null } : {}),
    });
  return status;
}

export async function syncCampaign(hotelId: string, campaignId: string): Promise<CampaignStatus> {
  const campaign = await loadCampaign(hotelId, campaignId);
  const sarvamId = campaign.sarvam?.campaignId;
  if (!sarvamId) throw new HttpError(409, "This campaign has not been launched on Sarvam.");
  const remote = await sarvamGetCampaign(sarvamId);
  const status = mapSarvamCampaignStatus(remote.status);
  await adminDb().ref(`campaigns/${hotelId}/${campaignId}`).update({
    status,
    updatedAt: Date.now(),
    "sarvam/rawStatus": remote.status,
    "sarvam/lastSyncedAt": Date.now(),
  });
  return status;
}

/** Pushes schedule/name/retry edits to Sarvam (allowed only while scheduled or paused). */
export async function pushCampaignEdits(hotelId: string, campaign: Campaign): Promise<void> {
  const sarvamId = campaign.sarvam?.campaignId;
  if (!sarvamId) return;
  const agent = (await adminDb().ref(`agentConfigurations/${hotelId}/${campaign.agentConfigId}`).get()).val() as AgentConfiguration | null;
  const readiness = checkAgentReadiness(agent);
  if (!readiness.ready) throw new HttpError(422, `The agent configuration is missing: ${readiness.missing.join(", ")}.`);
  await sarvamUpdateCampaign(sarvamId, {
    name: campaign.name,
    description: campaign.description ?? null,
    end_timestamp: new Date(campaign.schedule.endAt).toISOString(),
    allowed_schedule: toSarvamSchedule(campaign),
    app_config: buildAppConfig(campaign, agent!, hotelId),
  });
}
