import { leadNoteSchema } from "@/lib/domain/schemas";
import { ALL_ROLES, assertKey, hotelRoute } from "@/lib/server/auth";
import { newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string; leadId: string }>(ALL_ROLES, async (request, ctx, params) => {
  const leadId = assertKey(params.leadId, "lead");
  const ref = adminDb().ref(`leads/${ctx.hotelId}/${leadId}`);
  if (!(await ref.child("id").get()).exists()) throw new HttpError(404, "Lead not found.");
  const { text } = await parseJson(request, leadNoteSchema);
  const now = Date.now();
  await ref.update({
    [`notes/${newKey()}`]: { text, by: ctx.user.uid, byName: ctx.member.displayName, at: now },
    updatedAt: now,
  });
  return ok({ added: true }, { status: 201 });
});
