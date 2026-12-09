import { teamRoleSchema } from "@/lib/domain/schemas";
import type { HotelMember } from "@/lib/domain/types";
import { ADMINS, assertKey, hotelRoute } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

type Params = { hotelId: string; uid: string };

async function adminCount(hotelId: string): Promise<number> {
  const members = ((await adminDb().ref(`hotelMembers/${hotelId}`).get()).val() ?? {}) as Record<string, HotelMember>;
  return Object.values(members).filter((m) => m.role === "admin").length;
}

export const PATCH = hotelRoute<Params>(ADMINS, async (request, ctx, params) => {
  const uid = assertKey(params.uid, "member");
  const ref = adminDb().ref(`hotelMembers/${ctx.hotelId}/${uid}`);
  const member = (await ref.get()).val() as HotelMember | null;
  if (!member) throw new HttpError(404, "Member not found.");
  const { role } = await parseJson(request, teamRoleSchema);
  if (member.role === "admin" && role !== "admin" && (await adminCount(ctx.hotelId)) <= 1) {
    throw new HttpError(409, "A hotel needs at least one admin.");
  }
  await ref.update({ role });
  return ok({ role });
});

export const DELETE = hotelRoute<Params>(ADMINS, async (_request, ctx, params) => {
  const uid = assertKey(params.uid, "member");
  const db = adminDb();
  const member = (await db.ref(`hotelMembers/${ctx.hotelId}/${uid}`).get()).val() as HotelMember | null;
  if (!member) throw new HttpError(404, "Member not found.");
  if (member.role === "admin" && (await adminCount(ctx.hotelId)) <= 1) {
    throw new HttpError(409, "A hotel needs at least one admin.");
  }
  await db.ref().update({
    [`hotelMembers/${ctx.hotelId}/${uid}`]: null,
    [`users/${uid}/hotels/${ctx.hotelId}`]: null,
  });
  return ok({ removed: true });
});
