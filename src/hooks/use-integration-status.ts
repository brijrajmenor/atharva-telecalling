"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { isComplianceComplete } from "@/lib/compliance";
import { useHotel } from "@/components/providers/hotel-provider";

export interface IntegrationStatus {
  sarvamApiKey: boolean;
  sarvamOrgId: boolean;
  sarvamWorkspaceId: boolean;
  sarvamWebhookId: boolean;
  sarvamWebhookSecret: boolean;
  sarvamConfigured: boolean;
  appBaseUrl: string | null;
  callingEnabled: boolean;
  webhookUrls: { campaign: string; outbound: string } | null;
}

/** Readiness rarely changes during a session, so pages share one answer per hotel. */
const cache = new Map<string, IntegrationStatus>();
/** Requests in flight, so several components mounting together make one call. */
const inflight = new Map<string, Promise<IntegrationStatus>>();

function fetchStatus(apiBase: string, force = false): Promise<IntegrationStatus> {
  const pending = force ? undefined : inflight.get(apiBase);
  if (pending) return pending;
  const request = api<IntegrationStatus>(`${apiBase}/integrations`)
    .then((next) => {
      cache.set(apiBase, next);
      return next;
    })
    .finally(() => inflight.delete(apiBase));
  inflight.set(apiBase, request);
  return request;
}

interface Result {
  apiBase: string;
  data?: IntegrationStatus;
  error?: string;
}

/** Server-side integration readiness (booleans only — the server never returns secrets). */
export function useIntegrationStatus() {
  const { apiBase, settings } = useHotel();
  // The latest answer for this hotel. State is only ever set from promise callbacks, so
  // switching hotels never needs a synchronous reset: a result for another hotel is ignored.
  const [result, setResult] = useState<Result | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const current = apiBase && result?.apiBase === apiBase ? result : null;
  const data = current?.data ?? (apiBase ? (cache.get(apiBase) ?? null) : null);
  const error = current?.error ?? null;
  const loading = refreshing || (!!apiBase && !data && !error);

  useEffect(() => {
    if (!apiBase || cache.has(apiBase)) return;
    let active = true;
    fetchStatus(apiBase).then(
      (next) => active && setResult({ apiBase, data: next }),
      (e) => active && setResult({ apiBase, error: errorMessage(e) }),
    );
    return () => {
      active = false;
    };
  }, [apiBase]);

  const refresh = useCallback(async () => {
    if (!apiBase) return;
    setRefreshing(true);
    try {
      setResult({ apiBase, data: await fetchStatus(apiBase, true) });
    } catch (e) {
      setResult({ apiBase, error: errorMessage(e) });
    } finally {
      setRefreshing(false);
    }
  }, [apiBase]);

  const complianceComplete = isComplianceComplete(settings?.compliance);
  return {
    data,
    error,
    loading,
    refresh,
    complianceComplete,
    /** Campaigns may be launched only when all three gates are open. */
    canLaunchCampaigns: !!data?.callingEnabled && !!data?.sarvamConfigured && complianceComplete,
  };
}
