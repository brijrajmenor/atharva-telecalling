import "server-only";
import type { HotelMember, Role } from "@/lib/domain/types";
import { adminAuth, adminDb } from "./firebase-admin";
import { HttpError, handleRouteError } from "./http";

export interface AuthedUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface HotelContext {
  user: AuthedUser;
  hotelId: string;
  member: HotelMember;
}

const HOTEL_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Verifies the Firebase ID token sent as `Authorization: Bearer <token>`. */
export async function requireUser(request: Request): Promise<AuthedUser> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new HttpError(401, "Sign in to continue.");
  try {
    const decoded = await adminAuth().verifyIdToken(match[1], true);
    return { uid: decoded.uid, email: decoded.email, name: decoded.name };
  } catch {
    throw new HttpError(401, "Your session has expired. Sign in again.");
  }
}

/** Loads the caller's membership for a hotel and checks their role. */
export async function requireHotelRole(request: Request, hotelId: string, roles: readonly Role[]): Promise<HotelContext> {
  if (!HOTEL_ID_PATTERN.test(hotelId)) throw new HttpError(400, "Invalid hotel.");
  const user = await requireUser(request);
  const snap = await adminDb().ref(`hotelMembers/${hotelId}/${user.uid}`).get();
  const member = snap.val() as HotelMember | null;
  if (!member) throw new HttpError(403, "You do not have access to this hotel.");
  if (!roles.includes(member.role)) {
    throw new HttpError(403, `This action needs one of these roles: ${roles.join(", ")}.`);
  }
  return { user, hotelId, member: { ...member, uid: user.uid } };
}

export const ALL_ROLES: readonly Role[] = ["admin", "manager", "staff"];
export const MANAGERS: readonly Role[] = ["admin", "manager"];
export const ADMINS: readonly Role[] = ["admin"];

type HotelRouteContext<P> = { params: Promise<P> };

/**
 * Wraps a hotel-scoped route handler with authentication, role checks and error handling.
 *   export const POST = hotelRoute(MANAGERS, async (req, ctx, params) => ok(...));
 */
export function hotelRoute<P extends { hotelId: string }>(
  roles: readonly Role[],
  handler: (request: Request, ctx: HotelContext, params: P) => Promise<Response>,
) {
  return async (request: Request, routeContext: HotelRouteContext<P>) => {
    try {
      const params = await routeContext.params;
      const ctx = await requireHotelRole(request, params.hotelId, roles);
      return await handler(request, ctx, params);
    } catch (error) {
      return handleRouteError(error, new URL(request.url).pathname);
    }
  };
}

/** RTDB push-style ids are safe keys; validate path params before using them in refs. */
export function assertKey(value: string, label = "id"): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new HttpError(400, `Invalid ${label}.`);
  return value;
}
