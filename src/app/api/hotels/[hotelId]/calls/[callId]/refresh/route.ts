import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { ok } from "@/lib/server/http";
import { refreshCallFromSarvam } from "@/lib/server/webhook-processor";
import { HttpError } from "@/lib/server/http";
import { SarvamApiError, SarvamNotConfiguredError } from "@/lib/integrations/sarvam/client";

/** Post-call fetch: transcript, final agent variables and outcome from Sarvam's Analytics API. */
export const POST = hotelRoute<{ hotelId: string; callId: string }>(MANAGERS, async (_request, ctx, params) => {
  try {
    const call = await refreshCallFromSarvam(ctx.hotelId, assertKey(params.callId, "call"));
    return ok(call);
  } catch (error) {
    if (error instanceof SarvamApiError || error instanceof SarvamNotConfiguredError || error instanceof HttpError) throw error;
    throw new HttpError(422, error instanceof Error ? error.message : "Could not refresh this call.");
  }
});
