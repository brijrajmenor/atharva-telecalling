import { hotelSchema, settingsPatchSchema } from "@/lib/domain/schemas";
import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { clean } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { ok, parseJson } from "@/lib/server/http";
import { z } from "zod";

const bodySchema = settingsPatchSchema.extend({ hotel: hotelSchema.optional() });

export const PATCH = hotelRoute<{ hotelId: string }>(ADMINS, { sensitive: true }, async (request, ctx) => {
  const input = await parseJson(request, bodySchema);
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  const s = `settings/${ctx.hotelId}`;
  if (input.callingHours) updates[`${s}/callingHours`] = input.callingHours;
  if (input.recording) updates[`${s}/recording`] = clean(input.recording);
  if (input.vobiz) {
    updates[`${s}/vobiz`] = clean({
      ...input.vobiz,
      phoneNumber: input.vobiz.phoneNumber || undefined,
      verifiedAt: input.vobiz.status === "verified" ? now : undefined,
    });
  }
  if (input.hotel) {
    const h = `hotels/${ctx.hotelId}`;
    updates[`${h}/name`] = input.hotel.name;
    updates[`${h}/city`] = input.hotel.city ?? null;
    updates[`${h}/timezone`] = input.hotel.timezone;
    updates[`${h}/contactPhone`] = input.hotel.contactPhone || null;
    updates[`${h}/updatedAt`] = now;
  }
  updates[`${s}/updatedAt`] = now;
  updates[`${s}/updatedBy`] = ctx.user.uid;
  await adminDb().ref().update(updates);
  return ok({ saved: true });
});

export type SettingsPatchBody = z.input<typeof bodySchema>;
