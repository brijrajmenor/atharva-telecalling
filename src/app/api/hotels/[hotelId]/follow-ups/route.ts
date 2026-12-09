import { followUpSchema } from "@/lib/domain/schemas";
import type { FollowUp, FollowUpRecordStatus } from "@/lib/server/follow-ups";
import { nextOpenFollowUp } from "@/lib/server/follow-ups";
import { ALL_ROLES, hotelRoute } from "@/lib/server/auth";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(ALL_ROLES, async (request, ctx) => {
  const input = await parseJson(request, followUpSchema);
  const db = adminDb();
  if (!(await db.ref(`leads/${ctx.hotelId}/${input.leadId}/id`).get()).exists()) {
    throw new HttpError(404, "Lead not found.");
  }
  const id = newKey();
  const now = Date.now();
  const status: FollowUpRecordStatus = "open";
  const followUp: FollowUp = clean({
    id,
    leadId: input.leadId,
    dueAt: input.dueAt,
    assignedTo: input.assignedTo ?? ctx.user.uid,
    note: input.note,
    status,
    createdAt: now,
    createdBy: ctx.user.uid,
  });
  await db.ref(`followUps/${ctx.hotelId}/${id}`).set(followUp);
  await db.ref(`leads/${ctx.hotelId}/${input.leadId}/nextFollowUpAt`).set(await nextOpenFollowUp(ctx.hotelId, input.leadId));
  return ok(followUp, { status: 201 });
});
