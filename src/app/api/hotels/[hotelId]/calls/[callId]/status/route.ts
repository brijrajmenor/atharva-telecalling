import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { ok } from "@/lib/server/http";
import { HttpError } from "@/lib/server/http";
import { adminDb } from "@/lib/server/firebase-admin";
import { clean } from "@/lib/server/contacts";
import { CALL_STATUSES, type CallStatus } from "@/lib/domain/types";

/** Update a call's status manually (admin/manager only). */
export const PATCH = hotelRoute<{ hotelId: string; callId: string }>(
  MANAGERS,
  { sensitive: true },
  async (_request, ctx, params) => {
    const callId = assertKey(params.callId, "call");
    const body = await _request.json();
    const status = body?.status;

    if (!CALL_STATUSES.includes(status as CallStatus)) {
      throw new HttpError(400, `Invalid status. Must be one of: ${CALL_STATUSES.join(", ")}.`);
    }

    const now = Date.now();
    const updates = clean({
      [`calls/${ctx.hotelId}/${callId}/status`]: status,
      [`calls/${ctx.hotelId}/${callId}/updatedAt`]: now,
    });

    await adminDb().ref().update(updates);

    return ok({ status, updatedAt: now });
  },
);