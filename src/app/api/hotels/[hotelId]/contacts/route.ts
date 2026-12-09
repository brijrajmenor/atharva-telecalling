import { contactInputSchema } from "@/lib/domain/schemas";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { createContact } from "@/lib/server/contacts";
import { ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, contactInputSchema);
  const contact = await createContact(ctx.hotelId, input, ctx.user.uid);
  return ok(contact, { status: 201 });
});
