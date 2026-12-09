import { followUpUpdateSchema } from "@/lib/domain/schemas";
import type { FollowUp } from "@/lib/domain/types";
import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { nextOpenFollowUp } from "@/lib/server/follow-ups";
import { HttpError, ok, parseJson } from "@/lib/server/http";

export const PATCH = hotelRoute<{ hotelId: string; followUpId: string }>(ALL_ROLES, async (request, ctx, params) => {
  const id = assertKey(params.followUpId, "follow-up");
  const db = adminDb();
  const ref = db.ref(`followUps/${ctx.hotelId}/${id}`);
  const followUp = (await ref.get()).val() as FollowUp | null;
  if (!followUp) throw new HttpError(404, "Follow-up not found.");
  if (ctx.member.role === "staff" && followUp.assignedTo && followUp.assignedTo !== ctx.user.uid) {
    throw new HttpError(403, "This follow-up is assigned to someone else.");
  }
  const { status } = await parseJson(request, followUpUpdateSchema);
  await ref.update({ status, completedAt: status === "open" ? null : Date.now() });
  await db.ref(`leads/${ctx.hotelId}/${followUp.leadId}/nextFollowUpAt`).set(await nextOpenFollowUp(ctx.hotelId, followUp.leadId));
  return ok({ status });
});
