import type { CallRecord, HotelSettings } from "@/lib/domain/types";
import { getRecording } from "@/lib/integrations/sarvam";
import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { settledValue } from "@/lib/server/settled";

/**
 * Streams a call recording from Sarvam to an authorised manager. Nothing is stored by this app;
 * retention is governed by Sarvam's data-retention settings. Access must be enabled per hotel
 * (Settings → Recordings) so the hotel decides whether staff may listen to recordings.
 */
export const GET = hotelRoute<{ hotelId: string; callId: string }>(MANAGERS, async (_request, ctx, params) => {
  const db = adminDb();
  // Both reads run together; errors are still reported in order (403, then a bad id, then 404).
  const [settingsRead, callRead] = await Promise.allSettled([
    db.ref(`settings/${ctx.hotelId}`).get(),
    (async () => db.ref(`calls/${ctx.hotelId}/${assertKey(params.callId, "call")}`).get())(),
  ]);
  const settings = settledValue(settingsRead).val() as HotelSettings | null;
  if (!settings?.recording?.accessEnabled) {
    throw new HttpError(403, "Recording access is turned off for this hotel. An admin can enable it in Settings → Recordings.");
  }
  const call = settledValue(callRead).val() as CallRecord | null;
  if (!call) throw new HttpError(404, "Call not found.");
  if (!call.sarvam.appId || !call.sarvam.interactionId) {
    throw new HttpError(404, "No recording is available for this call.");
  }

  const upstream = await getRecording(call.sarvam.appId, call.sarvam.interactionId);
  logger.info("call.recording.accessed", { hotelId: ctx.hotelId, callId: call.id, by: ctx.user.uid });
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "audio/wav",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
    },
  });
});
