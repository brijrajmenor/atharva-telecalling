import { contactUpdateSchema } from "@/lib/domain/schemas";
import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { deleteContact, updateContact } from "@/lib/server/contacts";
import { ok, parseJson } from "@/lib/server/http";

type Params = { hotelId: string; contactId: string };

export const PATCH = hotelRoute<Params>(MANAGERS, async (request, ctx, params) => {
  const patch = await parseJson(request, contactUpdateSchema);
  const contact = await updateContact(ctx.hotelId, assertKey(params.contactId, "contact"), patch, ctx.user.uid);
  return ok(contact);
});

export const DELETE = hotelRoute<Params>(MANAGERS, async (_request, ctx, params) => {
  await deleteContact(ctx.hotelId, assertKey(params.contactId, "contact"));
  return ok({ deleted: true });
});
