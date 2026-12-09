import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { prepareLaunch } from "@/lib/server/campaigns";
import { ok } from "@/lib/server/http";

/**
 * Step 1 of a launch: checks the calling gate and compliance checklist, snapshots the
 * eligible contacts and creates the Sarvam campaign. The browser then calls
 * `launch/batch` until the response says `done`, so no single request runs long
 * (serverless hosts stop requests after about 60 seconds, and a short request also survives
 * a redeploy on Render).
 */
export const POST = hotelRoute<{ hotelId: string; campaignId: string }>(MANAGERS, { sensitive: true }, async (_request, ctx, params) => {
  const result = await prepareLaunch(ctx.hotelId, assertKey(params.campaignId, "campaign"), ctx.user.uid);
  return ok(result);
});
