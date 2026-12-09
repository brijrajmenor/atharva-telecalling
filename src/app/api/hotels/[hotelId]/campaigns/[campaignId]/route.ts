import { campaignInputSchema } from "@/lib/domain/schemas";
import type { Campaign } from "@/lib/domain/types";
import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { loadCampaign, pushCampaignEdits, toCampaignRecord } from "@/lib/server/campaigns";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

type Params = { hotelId: string; campaignId: string };

/**
 * Edit a campaign.
 *  - draft: saved locally.
 *  - scheduled / paused: pushed to Sarvam first (Sarvam only allows edits in these states).
 *  - running: rejected — pause first (Pause → Edit → Save → Resume).
 */
export const PUT = hotelRoute<Params>(MANAGERS, async (request, ctx, params) => {
  const campaignId = assertKey(params.campaignId, "campaign");
  const existing = await loadCampaign(ctx.hotelId, campaignId);
  if (!["draft", "scheduled", "paused"].includes(existing.status)) {
    throw new HttpError(409, existing.status === "running" ? "Pause the campaign before editing it." : "This campaign can no longer be edited.");
  }
  const input = await parseJson(request, campaignInputSchema);
  if (existing.status !== "draft") {
    // Contacts are already queued on Sarvam; selection changes would not apply.
    input.contactSelection = {
      mode: existing.contactSelection.mode,
      sources: existing.contactSelection.sources,
      languages: existing.contactSelection.languages,
      contactIds: existing.contactSelection.contactIds ? Object.keys(existing.contactSelection.contactIds) : undefined,
    };
  }

  // The offer is baked into every guest record already queued on Sarvam, so it cannot change.
  if (existing.status !== "draft") input.offer = existing.offer;

  const now = Date.now();
  const updated: Campaign = clean({
    ...existing,
    ...toCampaignRecord(input),
    updatedAt: now,
  });
  if (existing.status !== "draft") await pushCampaignEdits(ctx.hotelId, updated);
  updated.history = { ...(existing.history ?? {}), [newKey()]: { at: now, by: ctx.user.uid, action: "edited" } };
  await adminDb().ref(`campaigns/${ctx.hotelId}/${campaignId}`).set(updated);
  return ok(updated);
});

export const DELETE = hotelRoute<Params>(MANAGERS, async (_request, ctx, params) => {
  const campaignId = assertKey(params.campaignId, "campaign");
  const existing = await loadCampaign(ctx.hotelId, campaignId);
  if (existing.status !== "draft") throw new HttpError(409, "Only drafts can be deleted. Stop the campaign instead.");
  await adminDb().ref(`campaigns/${ctx.hotelId}/${campaignId}`).remove();
  return ok({ deleted: true });
});
