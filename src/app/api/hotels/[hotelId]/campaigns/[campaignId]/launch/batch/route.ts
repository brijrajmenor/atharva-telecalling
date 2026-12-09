import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { uploadLaunchBatch } from "@/lib/server/campaigns";
import { ok } from "@/lib/server/http";

/**
 * Step 2 of a launch: uploads the next batch of contacts to Sarvam as one cohort.
 * Safe to retry: a batch is locked while it uploads, and a batch that may already have
 * reached Sarvam is looked up by cohort name before it is sent again.
 */
export const POST = hotelRoute<{ hotelId: string; campaignId: string }>(MANAGERS, { sensitive: true }, async (_request, ctx, params) => {
  const result = await uploadLaunchBatch(ctx.hotelId, assertKey(params.campaignId, "campaign"), ctx.user.uid);
  return ok(result);
});
