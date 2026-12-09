import { listCampaigns } from "@/lib/integrations/sarvam";
import { ADMINS, ALL_ROLES, hotelRoute } from "@/lib/server/auth";
import { integrationReadiness } from "@/lib/server/env";
import { ok } from "@/lib/server/http";
import { SarvamApiError } from "@/lib/integrations/sarvam/client";

/** Which server-side integration settings are present. Booleans only — never values. */
export const GET = hotelRoute<{ hotelId: string }>(ALL_ROLES, async () => {
  const readiness = integrationReadiness();
  return ok({
    ...readiness,
    appBaseUrl: readiness.appBaseUrl ?? null,
    webhookUrls: readiness.appBaseUrl
      ? {
          campaign: `${readiness.appBaseUrl}/api/webhooks/sarvam/campaign`,
          outbound: `${readiness.appBaseUrl}/api/webhooks/sarvam/outbound`,
        }
      : null,
  });
});

/** Live connectivity test: lists one campaign with the configured key. Places no calls. */
export const POST = hotelRoute<{ hotelId: string }>(ADMINS, { sensitive: true }, async () => {
  const started = Date.now();
  try {
    const page = await listCampaigns({ limit: 1 });
    return ok({ reachable: true, authenticated: true, campaignsInWorkspace: page.total, latencyMs: Date.now() - started });
  } catch (error) {
    if (error instanceof SarvamApiError) {
      return ok({
        reachable: error.status !== 0,
        authenticated: error.status !== 401 && error.status !== 403 && error.status !== 0,
        error: error.message,
        status: error.status,
        latencyMs: Date.now() - started,
      });
    }
    throw error;
  }
});
