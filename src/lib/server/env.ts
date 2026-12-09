import "server-only";
import { z } from "zod";

/**
 * Server-side environment. Read lazily so that a missing integration
 * (e.g. Sarvam credentials not yet issued) degrades that integration only,
 * instead of crashing the whole app at boot.
 */

const sarvamSchema = z.object({
  SARVAM_API_KEY: z.string().min(1),
  SARVAM_ORG_ID: z.string().min(1),
  SARVAM_WORKSPACE_ID: z.string().min(1),
  SARVAM_API_BASE_URL: z.url().default("https://apps.sarvam.ai/api"),
  /** ID of a stored Sarvam webhook config (Settings → Webhooks). Required for signed campaign webhooks. */
  SARVAM_WEBHOOK_ID: z.string().min(1).optional(),
  /** Signing secret returned once when the webhook config was created (starts with whsec_). */
  SARVAM_WEBHOOK_SIGNING_SECRET: z.string().min(1).optional(),
});

export type SarvamEnv = z.infer<typeof sarvamSchema>;

export function getSarvamEnv(): SarvamEnv | null {
  const parsed = sarvamSchema.safeParse({
    SARVAM_API_KEY: process.env.SARVAM_API_KEY || undefined,
    SARVAM_ORG_ID: process.env.SARVAM_ORG_ID || undefined,
    SARVAM_WORKSPACE_ID: process.env.SARVAM_WORKSPACE_ID || undefined,
    SARVAM_API_BASE_URL: process.env.SARVAM_API_BASE_URL || undefined,
    SARVAM_WEBHOOK_ID: process.env.SARVAM_WEBHOOK_ID || undefined,
    SARVAM_WEBHOOK_SIGNING_SECRET: process.env.SARVAM_WEBHOOK_SIGNING_SECRET || undefined,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Signing secret for campaign webhooks, read on its own: verifying a delivery needs only this,
 * so a missing API key must not turn valid deliveries into "not configured" errors.
 */
export function getWebhookSigningSecret(): string | undefined {
  return process.env.SARVAM_WEBHOOK_SIGNING_SECRET?.trim() || undefined;
}

/**
 * Public HTTPS origin of this app, used to build webhook URLs for Sarvam. APP_BASE_URL wins
 * (set it for a custom domain); on Render, RENDER_EXTERNAL_URL (https://<service>.onrender.com)
 * is used when it is not set.
 */
export function getAppBaseUrl(): string | null {
  const url = process.env.APP_BASE_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim();
  if (!url) return null;
  return url.replace(/\/+$/, "");
}

/**
 * Master switch for outbound dialing. Campaign launches and test calls are refused
 * unless this is exactly "true". Keep it off until DLT registration, number
 * eligibility and consent have been verified (see docs/COMPLIANCE.md).
 */
export function isCallingEnabled(): boolean {
  return process.env.OUTBOUND_CALLING_ENABLED === "true";
}

export function integrationReadiness() {
  const sarvam = getSarvamEnv();
  return {
    sarvamApiKey: !!process.env.SARVAM_API_KEY,
    sarvamOrgId: !!process.env.SARVAM_ORG_ID,
    sarvamWorkspaceId: !!process.env.SARVAM_WORKSPACE_ID,
    sarvamWebhookId: !!sarvam?.SARVAM_WEBHOOK_ID,
    sarvamWebhookSecret: !!getWebhookSigningSecret(),
    appBaseUrl: getAppBaseUrl(),
    callingEnabled: isCallingEnabled(),
    sarvamConfigured: !!sarvam,
  };
}
