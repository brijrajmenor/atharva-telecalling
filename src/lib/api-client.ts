"use client";

import { firebase } from "@/lib/firebase/client";

export class ApiError extends Error {
  readonly status: number;
  readonly details?: { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] } & Record<string, unknown>;
  constructor(status: number, message: string, details?: ApiError["details"]) {
    super(message);
    this.status = status;
    this.details = details;
  }
  /** First validation message for a field, if the server rejected it. */
  field(name: string): string | undefined {
    return this.details?.fieldErrors?.[name]?.[0];
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Calls this app's API with the signed-in user's Firebase ID token.
 * All writes go through the API (the database rules deny client writes).
 */
export async function api<T = unknown>(path: string, opts: { method?: Method; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const user = firebase().auth.currentUser;
  if (!user) throw new ApiError(401, "Sign in to continue.");
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  let json: { ok?: boolean; data?: T; error?: { message?: string; details?: ApiError["details"] } } = {};
  try {
    json = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok || json.ok === false) {
    throw new ApiError(res.status, json.error?.message ?? `Request failed (${res.status}).`, json.error?.details);
  }
  return json.data as T;
}

/** Fetches a binary resource (e.g. a call recording) with auth. */
export async function apiBlob(path: string): Promise<Blob> {
  const user = firebase().auth.currentUser;
  if (!user) throw new ApiError(401, "Sign in to continue.");
  const res = await fetch(path, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    try {
      message = (await res.json()).error?.message ?? message;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, message);
  }
  return res.blob();
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
