import type { WebhookEventRecord } from "@/lib/domain/types";
import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { ok } from "@/lib/server/http";

/** Recent webhook deliveries for this hotel (integration health). */
export const GET = hotelRoute<{ hotelId: string }>(ADMINS, async (_request, ctx) => {
  const snap = await adminDb().ref("webhookEvents").orderByChild("hotelId").equalTo(ctx.hotelId).limitToLast(50).get();
  const events = Object.entries((snap.val() ?? {}) as Record<string, WebhookEventRecord>)
    .map(([id, e]) => ({ id, ...e }))
    .sort((a, b) => b.receivedAt - a.receivedAt);
  return ok(events);
});
