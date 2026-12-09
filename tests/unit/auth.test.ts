import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HotelMember } from "@/lib/domain/types";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  rows: new Map<string, unknown>(),
  failReads: new Set<string>(),
  readOrder: [] as string[],
}));

vi.mock("@/lib/server/firebase-admin", () => ({
  FirebaseAdminNotConfiguredError: class extends Error {},
  adminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
  adminDb: () => ({
    ref: (path: string) => ({
      get: async () => {
        mocks.readOrder.push(path);
        if (mocks.failReads.has(path)) throw new Error(`read failed: ${path}`);
        return { val: () => mocks.rows.get(path) ?? null };
      },
    }),
  }),
}));

import { ADMINS, ALL_ROLES, hotelRoute, requireHotelRole, requireUser, unverifiedUid } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/http";

function tokenFor(payload: Record<string, unknown>): string {
  return ["eyJhbGciOiJSUzI1NiJ9", Buffer.from(JSON.stringify(payload)).toString("base64url"), "signature"].join(".");
}

function requestWith(token?: string): Request {
  return new Request("https://example.test/api/hotels/h1/team", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function member(role: HotelMember["role"]): HotelMember {
  return { uid: "", email: "a@example.test", displayName: "A", role, addedAt: 1, addedBy: "x" };
}

async function rejection(promise: Promise<unknown>): Promise<HttpError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpError);
  return error as HttpError;
}

beforeEach(() => {
  mocks.verifyIdToken.mockReset();
  mocks.rows.clear();
  mocks.failReads.clear();
  mocks.readOrder.length = 0;
});

describe("unverifiedUid", () => {
  it("reads sub from the token payload", () => {
    expect(unverifiedUid(tokenFor({ sub: "abcDEF123_-" }))).toBe("abcDEF123_-");
  });

  it("rejects anything that is not a safe database key", () => {
    expect(unverifiedUid(tokenFor({ sub: "a/b" }))).toBeNull();
    expect(unverifiedUid(tokenFor({ sub: "a.b" }))).toBeNull();
    expect(unverifiedUid(tokenFor({ sub: "" }))).toBeNull();
    expect(unverifiedUid(tokenFor({ sub: "x".repeat(129) }))).toBeNull();
    expect(unverifiedUid(tokenFor({ sub: 42 }))).toBeNull();
    expect(unverifiedUid(tokenFor({}))).toBeNull();
  });

  it("returns null for malformed tokens", () => {
    expect(unverifiedUid("not-a-jwt")).toBeNull();
    expect(unverifiedUid("a.b")).toBeNull();
    expect(unverifiedUid("a.!!!.c")).toBeNull();
    expect(unverifiedUid(`a.${Buffer.from("null").toString("base64url")}.c`)).toBeNull();
  });
});

describe("requireUser", () => {
  it("skips the revocation check by default", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1", email: "u1@example.test" });
    await expect(requireUser(requestWith(tokenFor({ sub: "u1" })))).resolves.toEqual({ uid: "u1", email: "u1@example.test", name: undefined });
    expect(mocks.verifyIdToken).toHaveBeenCalledWith(expect.any(String), false);
  });

  it("checks revocation for sensitive requests", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1" });
    await requireUser(requestWith(tokenFor({ sub: "u1" })), { sensitive: true });
    expect(mocks.verifyIdToken).toHaveBeenCalledWith(expect.any(String), true);
  });

  it("returns 401 without a bearer token or with a bad one", async () => {
    expect((await rejection(requireUser(requestWith()))).status).toBe(401);
    mocks.verifyIdToken.mockRejectedValue(new Error("expired"));
    expect((await rejection(requireUser(requestWith("bad")))).status).toBe(401);
  });
});

describe("requireHotelRole", () => {
  it("starts the membership read before the token is verified", async () => {
    let resolveToken: (value: { uid: string }) => void = () => undefined;
    mocks.verifyIdToken.mockReturnValue(new Promise((resolve) => (resolveToken = resolve)));
    mocks.rows.set("hotelMembers/h1/u1", member("manager"));

    const pending = requireHotelRole(requestWith(tokenFor({ sub: "u1" })), "h1", ALL_ROLES);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.readOrder).toEqual(["hotelMembers/h1/u1"]);

    resolveToken({ uid: "u1" });
    const ctx = await pending;
    expect(ctx.member.role).toBe("manager");
    expect(ctx.member.uid).toBe("u1");
    expect(mocks.readOrder).toEqual(["hotelMembers/h1/u1"]);
  });

  it("ignores the early read when the verified uid differs from the claimed one", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "real" });
    mocks.rows.set("hotelMembers/h1/victim", member("admin"));

    const error = await rejection(requireHotelRole(requestWith(tokenFor({ sub: "victim" })), "h1", ALL_ROLES));
    expect(error.status).toBe(403);
    expect(mocks.readOrder).toEqual(["hotelMembers/h1/victim", "hotelMembers/h1/real"]);
  });

  it("reads after verification when the token has no usable sub", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1" });
    mocks.rows.set("hotelMembers/h1/u1", member("admin"));
    const ctx = await requireHotelRole(requestWith("opaque-token"), "h1", ADMINS);
    expect(ctx.member.role).toBe("admin");
    expect(mocks.readOrder).toEqual(["hotelMembers/h1/u1"]);
  });

  it("reports 401 before a failed early read", async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error("bad signature"));
    mocks.failReads.add("hotelMembers/h1/u1");
    const error = await rejection(requireHotelRole(requestWith(tokenFor({ sub: "u1" })), "h1", ALL_ROLES));
    expect(error.status).toBe(401);
  });

  it("surfaces a failed membership read after verification", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1" });
    mocks.failReads.add("hotelMembers/h1/u1");
    await expect(requireHotelRole(requestWith(tokenFor({ sub: "u1" })), "h1", ALL_ROLES)).rejects.toThrow("read failed");
  });

  it("enforces roles and validates the hotel id first", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1" });
    mocks.rows.set("hotelMembers/h1/u1", member("staff"));
    expect((await rejection(requireHotelRole(requestWith(tokenFor({ sub: "u1" })), "h1", ADMINS))).status).toBe(403);
    expect((await rejection(requireHotelRole(requestWith(tokenFor({ sub: "u1" })), "bad/id", ADMINS))).status).toBe(400);
  });
});

describe("hotelRoute", () => {
  const routeContext = { params: Promise.resolve({ hotelId: "h1" }) };

  it("passes the sensitive option through to token verification", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "u1" });
    mocks.rows.set("hotelMembers/h1/u1", member("admin"));
    const handler = vi.fn(async () => new Response("ok"));

    await hotelRoute(ADMINS, handler)(requestWith(tokenFor({ sub: "u1" })), routeContext);
    expect(mocks.verifyIdToken).toHaveBeenLastCalledWith(expect.any(String), false);

    await hotelRoute(ADMINS, { sensitive: true }, handler)(requestWith(tokenFor({ sub: "u1" })), routeContext);
    expect(mocks.verifyIdToken).toHaveBeenLastCalledWith(expect.any(String), true);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("turns auth failures into JSON errors", async () => {
    const handler = vi.fn(async () => new Response("ok"));
    const response = await hotelRoute(ADMINS, { sensitive: true }, handler)(requestWith(), routeContext);
    expect(response.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });
});
