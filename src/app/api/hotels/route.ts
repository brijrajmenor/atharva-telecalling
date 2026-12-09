import { hotelSchema } from "@/lib/domain/schemas";
import type { Hotel, HotelMember } from "@/lib/domain/types";
import { requireUser } from "@/lib/server/auth";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { handleRouteError, HttpError, ok, parseJson } from "@/lib/server/http";

/**
 * Creates a hotel (a property with its own contacts, campaigns, agents and team).
 * Restricted to platform admins (users/{uid}/platformAdmin, set by scripts/bootstrap-admin).
 * The creator becomes the hotel's first admin.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request, { sensitive: true });
    const db = adminDb();
    const isPlatformAdmin = (await db.ref(`users/${user.uid}/platformAdmin`).get()).val() === true;
    if (!isPlatformAdmin) throw new HttpError(403, "Only platform admins can add hotels.");

    const input = await parseJson(request, hotelSchema);
    const id = newKey();
    const now = Date.now();
    const hotel: Hotel = clean({
      id,
      name: input.name,
      city: input.city,
      timezone: input.timezone,
      contactPhone: input.contactPhone || undefined,
      createdAt: now,
      updatedAt: now,
    });
    const member: HotelMember = {
      uid: user.uid,
      email: user.email ?? "",
      displayName: user.name ?? user.email ?? "Admin",
      role: "admin",
      addedAt: now,
      addedBy: user.uid,
    };
    await db.ref().update({
      [`hotels/${id}`]: hotel,
      [`hotelMembers/${id}/${user.uid}`]: member,
      [`users/${user.uid}/hotels/${id}`]: true,
      [`settings/${id}/callingHours`]: { start: "10:00", end: "19:00" },
      [`settings/${id}/updatedAt`]: now,
    });
    return ok(hotel, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "/api/hotels");
  }
}
