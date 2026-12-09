import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { SarvamApiError, SarvamNotConfiguredError } from "@/lib/integrations/sarvam/client";
import { FirebaseAdminNotConfiguredError } from "./firebase-admin";
import { logger } from "./logger";

/** An error whose message is safe to show to the signed-in user. */
export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(status: number, message: string, details?: unknown) {
  return NextResponse.json({ ok: false, error: { message, details } }, { status });
}

export async function parseJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(422, "Some fields are invalid.", z.flattenError(result.error));
  }
  return result.data;
}

/** Converts thrown errors into consistent JSON responses. */
export function handleRouteError(error: unknown, context: string) {
  if (error instanceof HttpError) return fail(error.status, error.message, error.details);
  if (error instanceof SarvamNotConfiguredError) return fail(503, error.message);
  if (error instanceof FirebaseAdminNotConfiguredError) return fail(503, error.message);
  if (error instanceof SarvamApiError) {
    logger.warn("route.sarvam_error", {
      context,
      status: error.status,
      code: error.code,
      detail: error.detail === undefined ? undefined : typeof error.detail === "string" ? error.detail : JSON.stringify(error.detail),
    });
    const status = error.status === 0 ? 502 : error.status === 429 ? 429 : error.status >= 500 ? 502 : 422;
    return fail(status, `Sarvam: ${error.message}`, { sarvamStatus: error.status, code: error.code, detail: error.detail });
  }
  logger.error("route.unhandled_error", {
    context,
    message: error instanceof Error ? error.message : String(error),
  });
  return fail(500, "Something went wrong on the server. The error has been logged.");
}
