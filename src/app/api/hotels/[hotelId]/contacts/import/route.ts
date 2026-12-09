import { contactImportSchema } from "@/lib/domain/schemas";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { importContacts } from "@/lib/server/contacts";
import { ok, parseJson } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

/** Bulk import. Every row is re-validated here; the browser preview is advisory only. */
export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, contactImportSchema);
  const summary = await importContacts(ctx.hotelId, input, ctx.user.uid);
  logger.info("contacts.imported", {
    hotelId: ctx.hotelId,
    created: summary.created,
    updated: summary.updated,
    invalid: summary.invalid.length,
  });
  return ok(summary);
});
