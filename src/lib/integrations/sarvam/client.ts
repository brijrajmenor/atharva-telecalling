import "server-only";
import { getSarvamEnv, type SarvamEnv } from "@/lib/server/env";
import { logger } from "@/lib/server/logger";

/**
 * Minimal HTTP client for the Sarvam Voice Agents API.
 *
 * - Auth: `X-API-Key: <workspace API key>` on every request (Settings → API Key in Sarvam).
 * - Each service has its own base path under https://apps.sarvam.ai/api (documented in
 *   "Voice Agents API: Introduction").
 * - Retries: 429 (honouring Retry-After) and 502/503/504 for idempotent requests only.
 *   POSTs that create resources are never retried automatically, so we never create
 *   duplicate campaigns or place duplicate calls.
 */

export type SarvamService = "scheduling" | "outbounds" | "analytics" | "app-authoring";

const SERVICE_PATH: Record<SarvamService, string> = {
  scheduling: "/scheduling", // Campaigns & cohorts
  outbounds: "/outbounds", // Instant outbound
  analytics: "/analytics", // Attempts, interactions, transcripts, recordings
  "app-authoring": "/app-authoring", // Deployments (inbound) — not used for outbound
};

export class SarvamNotConfiguredError extends Error {
  constructor() {
    super(
      "Sarvam is not configured. Set SARVAM_API_KEY, SARVAM_ORG_ID and SARVAM_WORKSPACE_ID on the server.",
    );
    this.name = "SarvamNotConfiguredError";
  }
}

export class SarvamApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly detail?: unknown;
  readonly retryAfterSec?: number;

  constructor(opts: { status: number; message: string; code?: string; detail?: unknown; retryAfterSec?: number }) {
    super(opts.message);
    this.name = "SarvamApiError";
    this.status = opts.status;
    this.code = opts.code;
    this.detail = opts.detail;
    this.retryAfterSec = opts.retryAfterSec;
  }
}

export interface SarvamRequestOptions {
  service: SarvamService;
  /** Path after the service prefix, e.g. `/v1/orgs/{org}/workspaces/{ws}/campaigns`. */
  path: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  /** Allow automatic retries. Defaults to true for GET/PUT/PATCH, false for POST/DELETE. */
  retry?: boolean;
  timeoutMs?: number;
  /** Return the raw Response (for binary payloads such as recordings). */
  raw?: boolean;
}

const MAX_ATTEMPTS = 3;

export function requireSarvamEnv(): SarvamEnv {
  const env = getSarvamEnv();
  if (!env) throw new SarvamNotConfiguredError();
  return env;
}

/** `/v1/orgs/{org}/workspaces/{ws}` for the configured workspace. */
export function workspacePath(env: SarvamEnv): string {
  return `/v1/orgs/${encodeURIComponent(env.SARVAM_ORG_ID)}/workspaces/${encodeURIComponent(env.SARVAM_WORKSPACE_ID)}`;
}

function buildUrl(env: SarvamEnv, opts: SarvamRequestOptions): string {
  const base = env.SARVAM_API_BASE_URL.replace(/\/+$/, "");
  const url = new URL(`${base}${SERVICE_PATH[opts.service]}${opts.path}`);
  for (const [key, value] of Object.entries(opts.query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, (date - Date.now()) / 1000);
}

function extractErrorMessage(status: number, payload: unknown): { message: string; code?: string } {
  if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    // Scheduling/outbound errors: { error: { code, message, details? } }
    if (p.error && typeof p.error === "object") {
      const e = p.error as Record<string, unknown>;
      const base = String(e.message ?? `Sarvam returned ${status}`);
      const extra = e.details ?? e.detail ?? e.errors ?? p.details ?? p.detail;
      const suffix = extra !== undefined ? ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})` : "";
      return { message: `${base}${suffix}`, code: e.code ? String(e.code) : undefined };
    }
    // FastAPI validation errors: { detail: [{ loc, msg, type }] } or { detail: "message" }
    if (Array.isArray(p.detail)) {
      const parts = p.detail.map((d) => {
        const item = d as { loc?: unknown[]; msg?: string };
        const loc = Array.isArray(item.loc) ? item.loc.filter((x) => x !== "body").join(".") : "";
        return loc ? `${loc}: ${item.msg}` : String(item.msg);
      });
      return { message: `Sarvam rejected the request — ${parts.join("; ")}` };
    }
    if (typeof p.detail === "string") return { message: p.detail };
    if (typeof p.message === "string") return { message: p.message };
  }
  return { message: `Sarvam returned HTTP ${status}` };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sarvamRequest<T>(opts: SarvamRequestOptions): Promise<T> {
  const env = requireSarvamEnv();
  const method = opts.method ?? "GET";
  const retryAllowed = opts.retry ?? (method === "GET" || method === "PUT" || method === "PATCH");
  const url = buildUrl(env, opts);
  const started = Date.now();

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000);
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          "X-API-Key": env.SARVAM_API_KEY,
          Accept: opts.raw ? "*/*" : "application/json",
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      clearTimeout(timer);
      const aborted = error instanceof Error && error.name === "AbortError";
      logger.warn("sarvam.request.network_error", { method, service: opts.service, attempt, aborted });
      if (retryAllowed && attempt < MAX_ATTEMPTS) {
        await sleep(500 * 2 ** (attempt - 1));
        continue;
      }
      throw new SarvamApiError({
        status: 0,
        message: aborted ? "Sarvam did not respond in time." : "Could not reach Sarvam. Check network connectivity.",
      });
    }
    clearTimeout(timer);

    if (response.ok) {
      logger.info("sarvam.request.ok", {
        method,
        service: opts.service,
        status: response.status,
        ms: Date.now() - started,
      });
      if (opts.raw) return response as unknown as T;
      if (response.status === 204) return undefined as T;
      const text = await response.text();
      return (text ? JSON.parse(text) : undefined) as T;
    }

    const retryAfterSec = parseRetryAfter(response.headers.get("retry-after"));
    const rawText = await response.text().catch(() => "");
    let payload: unknown = undefined;
    if (rawText) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }
    const { message, code } = extractErrorMessage(response.status, payload);
    const transient = response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504;

    logger.warn("sarvam.request.failed", {
      method,
      service: opts.service,
      status: response.status,
      code,
      attempt,
      detail: payload === undefined ? undefined : typeof payload === "string" ? payload : JSON.stringify(payload),
    });

    if (transient && retryAllowed && attempt < MAX_ATTEMPTS) {
      const waitMs = retryAfterSec !== undefined ? Math.min(retryAfterSec * 1000, 30_000) : 750 * 2 ** (attempt - 1);
      await sleep(waitMs);
      continue;
    }

    throw new SarvamApiError({ status: response.status, message, code, detail: payload, retryAfterSec });
  }

  // Unreachable, loop either returns or throws.
  throw new SarvamApiError({ status: 0, message: "Sarvam request failed." });
}
