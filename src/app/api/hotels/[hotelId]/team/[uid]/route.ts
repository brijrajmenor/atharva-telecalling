import { teamRoleSchema } from "@/lib/domain/schemas";
import type { HotelMember } from "@/lib/domain/types";
import { ADMINS, assertKey, hotelRoute } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

type Params = { hotelId: string; uid: string };

/** One read of the hotel's team gives both the member and the admin count. */
async function loadTeam(hotelId: string, uid: string) {
  const members = ((await adminDb().ref(`hotelMembers/${hotelId}`).get()).val() ?? {}) as Record<string, HotelMember>;
  // hasOwn, so ids like "constructor" never resolve to inherited properties.
  const member = Object.hasOwn(members, uid) ? members[uid] : undefined;
  if (!member) throw new HttpError(404, "Member not found.");
  const adminCount = Object.values(members).filter((m) => m.role === "admin").length;
  return { member, adminCount };
}

export const PATCH = hotelRoute<Params>(ADMINS, { sensitive: true }, async (request, ctx, params) => {
  const uid = assertKey(params.uid, "member");
  const { member, adminCount } = await loadTeam(ctx.hotelId, uid);
  const { role } = await parseJson(request, teamRoleSchema);
  if (member.role === "admin" && role !== "admin" && adminCount <= 1) {
    throw new HttpError(409, "A hotel needs at least one admin.");
  }
  await adminDb().ref(`hotelMembers/${ctx.hotelId}/${uid}`).update({ role });
  return ok({ role });
});

export const DELETE = hotelRoute<Params>(ADMINS, { sensitive: true }, async (_request, ctx, params) => {
  const uid = assertKey(params.uid, "member");
  const { member, adminCount } = await loadTeam(ctx.hotelId, uid);
  if (member.role === "admin" && adminCount <= 1) {
    throw new HttpError(409, "A hotel needs at least one admin.");
  }
  await adminDb().ref().update({
    [`hotelMembers/${ctx.hotelId}/${uid}`]: null,
    [`users/${uid}/hotels/${ctx.hotelId}`]: null,
  });
  return ok({ removed: true });
});
