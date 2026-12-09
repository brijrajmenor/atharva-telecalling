import { campaignActionSchema } from "@/lib/domain/schemas";
import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { applyCampaignAction } from "@/lib/server/campaigns";
import { ok, parseJson } from "@/lib/server/http";

/** pause | resume | stop — mapped to Sarvam's PUT /campaigns/{id}/status (stop = cancel, terminal). */
export const POST = hotelRoute<{ hotelId: string; campaignId: string }>(MANAGERS, { sensitive: true }, async (request, ctx, params) => {
  const { action } = await parseJson(request, campaignActionSchema);
  const status = await applyCampaignAction(ctx.hotelId, assertKey(params.campaignId, "campaign"), action, ctx.user.uid);
  return ok({ status });
});
