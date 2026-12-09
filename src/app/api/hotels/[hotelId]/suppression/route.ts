import { suppressionInputSchema } from "@/lib/domain/schemas";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { addSuppression } from "@/lib/server/contacts";
import { ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, suppressionInputSchema);
  await addSuppression(ctx.hotelId, input.phone, input.reason, ctx.user.uid, input.note);
  return ok({ suppressed: true }, { status: 201 });
});
