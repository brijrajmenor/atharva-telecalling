import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { syncCampaign } from "@/lib/server/campaigns";
import { ok } from "@/lib/server/http";

/** Pulls the current campaign status from Sarvam (e.g. scheduled → active → ended). */
export const POST = hotelRoute<{ hotelId: string; campaignId: string }>(ALL_ROLES, async (_request, ctx, params) => {
  const status = await syncCampaign(ctx.hotelId, assertKey(params.campaignId, "campaign"));
  return ok({ status });
});
