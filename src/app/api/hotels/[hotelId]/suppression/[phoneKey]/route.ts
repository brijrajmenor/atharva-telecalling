import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { removeSuppression } from "@/lib/server/contacts";
import { HttpError, ok } from "@/lib/server/http";

/** Admin-only. Removing a number does not restore consent; that must be re-recorded on the contact. */
export const DELETE = hotelRoute<{ hotelId: string; phoneKey: string }>(ADMINS, { sensitive: true }, async (_request, ctx, params) => {
  if (!/^\d{8,15}$/.test(params.phoneKey)) throw new HttpError(400, "Invalid number.");
  await removeSuppression(ctx.hotelId, params.phoneKey);
  return ok({ removed: true });
});
