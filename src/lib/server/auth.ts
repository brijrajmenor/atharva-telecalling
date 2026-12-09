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

/**
 * How strictly to check the caller's token.
 *
 * By default the token's signature and expiry are checked locally, with no call to Firebase
 * Auth. That is safe for ordinary requests because the caller's hotel membership is read from
 * the database on every request, so removing someone or changing their role takes effect at
 * once. What the default does not catch, for up to an hour, is a signed-out-everywhere
 * (revoked) session or a disabled account.
 *
 * `sensitive: true` also asks Firebase Auth whether the token was revoked or the account
 * disabled. It costs one extra network call, so use it only for routes that change who has
 * access, change admin settings, or place or control real calls.
 */
export interface AuthOptions {
  sensitive?: boolean;
}

const HOTEL_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** Safe RTDB key: no `.`, `#`, `$`, `[`, `]` or `/`. Firebase's generated uids always match. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new HttpError(401, "Sign in to continue.");
  return match[1];
}

async function verifyToken(token: string, options: AuthOptions): Promise<AuthedUser> {
  try {
    const decoded = await adminAuth().verifyIdToken(token, options.sensitive === true);
    return { uid: decoded.uid, email: decoded.email, name: decoded.name };
  } catch {
    throw new HttpError(401, "Your session has expired. Sign in again.");
  }
}

/**
 * Reads `sub` from a token WITHOUT checking its signature. Only for starting the membership
 * read early; never use the result to decide access. Returns null unless it is a safe key.
 */
export function unverifiedUid(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const sub = typeof payload === "object" && payload !== null ? (payload as { sub?: unknown }).sub : undefined;
    return typeof sub === "string" && KEY_PATTERN.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

async function readMember(hotelId: string, uid: string): Promise<HotelMember | null> {
  return (await adminDb().ref(`hotelMembers/${hotelId}/${uid}`).get()).val() as HotelMember | null;
}

/** Verifies the Firebase ID token sent as `Authorization: Bearer <token>`. */
export async function requireUser(request: Request, options: AuthOptions = {}): Promise<AuthedUser> {
  return verifyToken(bearerToken(request), options);
}

/**
 * Loads the caller's membership for a hotel and checks their role.
 *
 * The membership row is read on every request (never cached), so a role change or removal
 * applies to the very next request. To save a round trip, the read starts while the token is
 * still being verified, using the uid the token claims. That early read is used only when it
 * matches the verified uid; otherwise it is thrown away and the row is read again.
 */
export async function requireHotelRole(
  request: Request,
  hotelId: string,
  roles: readonly Role[],
  options: AuthOptions = {},
): Promise<HotelContext> {
  if (!HOTEL_ID_PATTERN.test(hotelId)) throw new HttpError(400, "Invalid hotel.");
  const token = bearerToken(request);
  const claimedUid = unverifiedUid(token);
  const earlyRead = claimedUid ? readMember(hotelId, claimedUid) : null;
  // If verification fails, the early read is abandoned; mark it handled so a failed read is
  // not reported as an unhandled rejection. Awaiting it below still surfaces its error.
  void earlyRead?.catch(() => undefined);

  const user = await verifyToken(token, options);
  const member = earlyRead && user.uid === claimedUid ? await earlyRead : await readMember(hotelId, user.uid);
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
type HotelHandler<P> = (request: Request, ctx: HotelContext, params: P) => Promise<Response>;
type HotelRouteHandler<P> = (request: Request, routeContext: HotelRouteContext<P>) => Promise<Response>;

/**
 * Wraps a hotel-scoped route handler with authentication, role checks and error handling.
 *   export const GET = hotelRoute(MANAGERS, async (req, ctx, params) => ok(...));
 *   export const POST = hotelRoute(ADMINS, { sensitive: true }, async (req, ctx, params) => ok(...));
 * See AuthOptions for when to pass `sensitive`.
 */
export function hotelRoute<P extends { hotelId: string }>(roles: readonly Role[], handler: HotelHandler<P>): HotelRouteHandler<P>;
export function hotelRoute<P extends { hotelId: string }>(
  roles: readonly Role[],
  options: AuthOptions,
  handler: HotelHandler<P>,
): HotelRouteHandler<P>;
export function hotelRoute<P extends { hotelId: string }>(
  roles: readonly Role[],
  optionsOrHandler: AuthOptions | HotelHandler<P>,
  maybeHandler?: HotelHandler<P>,
): HotelRouteHandler<P> {
  const options = typeof optionsOrHandler === "function" ? {} : optionsOrHandler;
  const handler = typeof optionsOrHandler === "function" ? optionsOrHandler : maybeHandler;
  if (!handler) throw new Error("hotelRoute needs a handler.");
  return async (request, routeContext) => {
    try {
      const params = await routeContext.params;
      const ctx = await requireHotelRole(request, params.hotelId, roles, options);
      return await handler(request, ctx, params);
    } catch (error) {
      return handleRouteError(error, new URL(request.url).pathname);
    }
  };
}

/** RTDB push-style ids are safe keys; validate path params before using them in refs. */
export function assertKey(value: string, label = "id"): string {
  if (!KEY_PATTERN.test(value)) throw new HttpError(400, `Invalid ${label}.`);
  return value;
}
