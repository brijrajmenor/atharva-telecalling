import { followUpSchema } from "@/lib/domain/schemas";
import { ALL_ROLES, hotelRoute } from "@/lib/server/auth";
import { createFollowUp } from "@/lib/server/follow-ups";
import { ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(ALL_ROLES, async (request, ctx) => {
  const input = await parseJson(request, followUpSchema);
  const followUp = await createFollowUp(ctx.hotelId, input, ctx.user.uid);
  return ok(followUp, { status: 201 });
});
