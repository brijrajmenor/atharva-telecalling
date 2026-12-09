import { randomBytes } from "node:crypto";
import { teamMemberSchema } from "@/lib/domain/schemas";
import type { HotelMember } from "@/lib/domain/types";
import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

/**
 * Adds a team member. Creates the Firebase Auth user if needed (with a random password they
 * never see); the browser then sends a password-reset email so they choose their own.
 */
export const POST = hotelRoute<{ hotelId: string }>(ADMINS, { sensitive: true }, async (request, ctx) => {
  const input = await parseJson(request, teamMemberSchema);
  const auth = adminAuth();
  const db = adminDb();
  const email = input.email.toLowerCase();

  let uid: string;
  let created = false;
  try {
    uid = (await auth.getUserByEmail(email)).uid;
  } catch {
    const user = await auth.createUser({
      email,
      displayName: input.displayName,
      password: randomBytes(24).toString("base64url"),
      emailVerified: false,
    });
    uid = user.uid;
    created = true;
  }

  if ((await db.ref(`hotelMembers/${ctx.hotelId}/${uid}`).get()).exists()) {
    throw new HttpError(409, "This person is already a member of this hotel.");
  }

  const now = Date.now();
  const member: HotelMember = {
    uid,
    email,
    displayName: input.displayName,
    role: input.role,
    addedAt: now,
    addedBy: ctx.user.uid,
  };
  await db.ref().update({
    [`hotelMembers/${ctx.hotelId}/${uid}`]: member,
    [`users/${uid}/email`]: email,
    [`users/${uid}/displayName`]: input.displayName,
    [`users/${uid}/hotels/${ctx.hotelId}`]: true,
    [`users/${uid}/updatedAt`]: now,
    ...(created ? { [`users/${uid}/createdAt`]: now, [`users/${uid}/defaultHotelId`]: ctx.hotelId } : {}),
  });
  return ok({ member, created }, { status: 201 });
});
