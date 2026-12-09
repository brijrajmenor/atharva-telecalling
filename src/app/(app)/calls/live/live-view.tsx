"use client";

import Link from "next/link";
import { Activity, Hourglass, Info, Megaphone, Radio } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Progress } from "@/components/ui/progress";
import { useNow } from "@/hooks/use-now";
import { useRtdbList } from "@/hooks/use-rtdb";
import { CALL_STATUS_META, CAMPAIGN_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import type { CallRecord, Campaign } from "@/lib/domain/types";
import { fmtDuration, fmtNumber, fmtPercent, fmtRelative, fmtTime } from "@/lib/format";
import { campaignProgress, dialledSummary } from "@/lib/metrics";

const RECENT_WINDOW_MS = 60 * 60_000;
/** A test call with no result after this long has most likely ended without a webhook. */
const STALE_DIALING_MS = 15 * 60_000;

/**
 * Sarvam reports each call when it ends; there are no in-call events. So this page shows what is
 * genuinely knowable in real time: calls this app requested that haven't reported back, campaigns
 * that are dialing, and results as they arrive. It refreshes on its own through the database.
 */
export function LiveView() {
  const { hotelId, can } = useHotel();
  // Talk time is for admins; everyone else sees call counts only.
  const isAdmin = can("admin");
  const now = useNow(15_000);
  // Lazy initial state runs once on mount, so the query window stays stable across renders.
  const [since] = useState(() => Date.now() - 24 * 60 * 60_000);
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null, { orderByChild: "status", equalTo: "running" });
  const recent = useRtdbList<CallRecord>(hotelId ? `calls/${hotelId}` : null, { orderByChild: "initiatedAt", startAt: since });

  const awaiting = recent.data.filter((c) => c.status === "dialing").sort((a, b) => b.initiatedAt - a.initiatedAt);
  const lastHour = recent.data
    .filter((c) => c.status !== "dialing" && (c.endedAt ?? c.updatedAt) >= now - RECENT_WINDOW_MS)
    .sort((a, b) => (b.endedAt ?? b.updatedAt) - (a.endedAt ?? a.updatedAt));
  const connectedLastHour = lastHour.filter((c) => c.status === "connected").length;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/calls", label: "Call history" }}
        title="Live activity"
        description="What's dialing now and the results arriving from Sarvam. This page updates by itself."
      />

      <div className="flex gap-2.5 rounded-md border border-info/30 bg-info/6 px-3 py-2.5 text-sm">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-info-ink" />
        <p>
          Sarvam sends a call&apos;s result, transcript and booking details when the call ends; it doesn&apos;t stream calls in progress. To
          listen to or watch calls as they happen, use the monitoring view in your Sarvam dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Megaphone aria-hidden className="size-4 text-muted-foreground" /> Campaigns dialing now
            </span>
          }
          description="Running campaigns. Sarvam places calls within each campaign's calling hours."
          flush
        >
          {campaigns.data.length === 0 ? (
            <EmptyState compact title={campaigns.loading ? "Loading…" : "No campaign is running"} />
          ) : (
            <ul className="divide-y">
              {campaigns.data.map((c) => {
                const p = campaignProgress(c);
                return (
                  <li key={c.id}>
                    <Link href={`/campaigns/${c.id}`} className="block space-y-2 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5">
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-medium">{c.name}</span>
                        <StatusBadge meta={CAMPAIGN_STATUS_META[c.status]} />
                      </span>
                      {p.dialledPct !== null && (
                        <Progress value={p.dialledPct} aria-label={`${c.name}: ${Math.round(p.dialledPct)}% of queued guests dialled`} />
                      )}
                      <span className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span>{dialledSummary(p)}</span>
                        <span>
                          {fmtNumber(p.connected)} connected{p.attempts ? ` (${fmtPercent(p.connected, p.attempts)})` : ""}
                          {c.stats?.lastEventAt ? ` · last result ${fmtRelative(c.stats.lastEventAt)}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Hourglass aria-hidden className="size-4 text-muted-foreground" /> Awaiting result
            </span>
          }
          description="Test calls placed from this app that Sarvam hasn't reported on yet."
          flush
        >
          {awaiting.length === 0 ? (
            <EmptyState compact title={recent.loading ? "Loading…" : "Nothing waiting"} />
          ) : (
            <ul className="divide-y">
              {awaiting.map((c) => {
                const stale = now - c.initiatedAt > STALE_DIALING_MS;
                return (
                  <li key={c.id}>
                    <Link href={`/calls/${c.id}`} className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5">
                      <StatusBadge meta={CALL_STATUS_META.dialing} />
                      <span className="min-w-0 flex-1 truncate text-sm">{c.contactName ?? c.phoneMasked}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {stale ? "No result yet — open to refresh" : `requested ${fmtRelative(c.initiatedAt)}`}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        flush
        title={
          <span className="inline-flex items-center gap-2">
            <Activity aria-hidden className="size-4 text-muted-foreground" /> Results in the last hour
          </span>
        }
        description={
          lastHour.length
            ? `${fmtNumber(lastHour.length)} calls ended, ${fmtNumber(connectedLastHour)} connected.`
            : "Results appear here within seconds of each call ending."
        }
      >
        {lastHour.length === 0 ? (
          <EmptyState compact icon={Radio} title={recent.loading ? "Loading…" : "No calls ended in the last hour"} />
        ) : (
          <ul className="divide-y" aria-live="polite" aria-relevant="additions">
            {lastHour.slice(0, 40).map((c) => (
              <li key={c.id}>
                <Link href={`/calls/${c.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5">
                  <span className="w-14 text-xs text-muted-foreground tabular-nums">{fmtTime(c.endedAt ?? c.updatedAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.contactName ?? c.phoneMasked}</span>
                  <StatusBadge meta={CALL_STATUS_META[c.status]} />
                  {c.status === "connected" && <StatusBadge meta={OUTCOME_META[c.outcome]} />}
                  {isAdmin && <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">{fmtDuration(c.durationSec)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
