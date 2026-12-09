"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, CircleHelp, Megaphone, PhoneCall, Sparkles, Table2, ChartColumn } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { KpiStrip, type Kpi } from "@/components/app/kpi-strip";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge } from "@/components/app/status-badge";
import { BarList } from "@/components/charts/bar-list";
import { SparklineCell } from "@/components/charts/sparkline";
import { ChartLegend, DAILY_SERIES, DailyCallsChart } from "@/components/charts/daily-calls-chart";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CALL_RATE_INR_PER_MIN, estimateCostInr } from "@/config/billing";
import { useNow } from "@/hooks/use-now";
import { useRtdbList } from "@/hooks/use-rtdb";
import { CALL_STATUS_META, CAMPAIGN_STATUS_META, LEAD_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import type { CallRecord, Campaign, FollowUp, Lead } from "@/lib/domain/types";
import { fmtDate, fmtDuration, fmtInr, fmtNumber, fmtPercent, fmtRelative, pluralize } from "@/lib/format";
import {
  campaignProgress,
  computeDashboard,
  countDelta,
  dialledSummary,
  pointsDelta,
  rangeStart,
  trendPoints,
  type DailyPoint,
  type DashboardMetrics,
} from "@/lib/metrics";

type Range = "7" | "30" | "90";

const DAY_MS = 86_400_000;
const ACTIVE_STATUSES: Campaign["status"][] = ["running", "scheduled", "paused", "launching"];
/**
 * KpiStrip fills rows evenly with 4 or 6 tiles. With 5 (no minutes tile), the last tile spans
 * the gap in the 2- and 3-column layouts until all five fit on one row at xl.
 */
const FIVE_TILE_STRIP = "lg:grid-cols-3 [&>:last-child]:col-span-2 xl:[&>:last-child]:col-span-1";

function guestsDialled(c: Campaign): string {
  const p = campaignProgress(c);
  return p.dialled === null ? dialledSummary(p) : `${fmtNumber(p.dialled)} of ${fmtNumber(p.queued)} guests dialled`;
}

interface CampaignRow {
  campaign: Campaign;
  m: DashboardMetrics;
}

export function DashboardView() {
  const { hotelId, hotel, can } = useHotel();
  // Minutes and cost are for admins; everyone else sees call counts only.
  const isAdmin = can("admin");
  const now = useNow();
  const [range, setRange] = useState<Range>("30");
  const [since, setSince] = useState(() => rangeStart(30, Date.now()));
  const [chartAsTable, setChartAsTable] = useState(false);

  const days = Number(range);
  // The previous period of the same length, for the change chips. IST has no daylight saving,
  // so whole days of milliseconds land exactly on IST midnight.
  const prevSince = since - days * DAY_MS;
  const calls = useRtdbList<CallRecord>(hotelId ? `calls/${hotelId}` : null, { orderByChild: "initiatedAt", startAt: prevSince });
  const leads = useRtdbList<Lead>(hotelId ? `leads/${hotelId}` : null);
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null);
  const followUps = useRtdbList<FollowUp>(hotelId ? `followUps/${hotelId}` : null, { orderByChild: "status", equalTo: "open" });
  const loading = calls.loading || leads.loading || campaigns.loading;

  const m = useMemo(
    () => computeDashboard({ calls: calls.data, leads: leads.data, campaigns: campaigns.data, followUps: followUps.data, since, now }),
    [calls.data, leads.data, campaigns.data, followUps.data, since, now],
  );

  const prev = useMemo(
    () => computeDashboard({ calls: calls.data, leads: leads.data, campaigns: [], followUps: [], since: prevSince, now: since - 1 }),
    [calls.data, leads.data, prevSince, since],
  );
  // Compare only when the hotel existed for the whole previous period; otherwise "+80" would
  // just mean "the hotel is new".
  const comparable = !!hotel?.createdAt && hotel.createdAt <= prevSince;
  const vs = comparable ? prev : null;

  const callsInRange = useMemo(() => calls.data.filter((c) => c.initiatedAt >= since), [calls.data, since]);
  const recentCalls = useMemo(() => [...callsInRange].sort((a, b) => b.initiatedAt - a.initiatedAt).slice(0, 8), [callsInRange]);
  const recentLeads = useMemo(() => [...leads.data].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6), [leads.data]);
  const needsReview = callsInRange.filter((c) => c.status === "connected" && c.outcome === "unknown").length;
  const hasDemo = callsInRange.some((c) => c.demo) || leads.data.some((l) => l.demo);
  const trend = (pick: (p: DailyPoint) => number | null) => trendPoints(m.daily, pick);

  // Campaigns that are live or made calls in this period, busiest first, each with its own
  // per-day figures for the spark table.
  const campaignRows = useMemo<CampaignRow[]>(() => {
    const byCampaign = new Map<string, CallRecord[]>();
    for (const c of callsInRange) {
      if (!c.campaignId) continue;
      const list = byCampaign.get(c.campaignId) ?? [];
      list.push(c);
      byCampaign.set(c.campaignId, list);
    }
    return campaigns.data
      .filter((c) => ACTIVE_STATUSES.includes(c.status) || byCampaign.has(c.id))
      .map((campaign) => ({
        campaign,
        m: computeDashboard({ calls: byCampaign.get(campaign.id) ?? [], leads: [], campaigns: [], followUps: [], since, now }),
      }))
      .sort(
        (a, b) =>
          b.m.callsCompleted - a.m.callsCompleted ||
          (b.campaign.launchedAt ?? b.campaign.updatedAt) - (a.campaign.launchedAt ?? a.campaign.updatedAt),
      )
      .slice(0, 5);
  }, [callsInRange, campaigns.data, since, now]);

  const campaignColumns: Column<CampaignRow>[] = [
    {
      id: "campaign",
      header: "Campaign",
      cell: ({ campaign: c }) => (
        <span className="flex max-w-48 min-w-0 flex-col gap-1 sm:max-w-56">
          <Link
            href={`/campaigns/${c.id}`}
            data-row-link
            className="truncate font-medium outline-none after:absolute after:inset-0 after:content-[''] hover:underline hover:underline-offset-4 focus-visible:underline"
          >
            {c.name}
          </Link>
          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground tabular">
            <StatusBadge meta={CAMPAIGN_STATUS_META[c.status]} />
            {/* Queue progress only: the Calls column already counts this period's calls. */}
            <span className="truncate">{guestsDialled(c)}</span>
          </span>
        </span>
      ),
    },
    {
      id: "trend",
      header: days > 31 ? "Calls per week" : "Calls per day",
      // On phones the counts matter more than an 80px line; the KPI tiles above keep their trends.
      hideBelow: "sm",
      cell: ({ m: cm }) => <SparklineCell series={{ points: trendPoints(cm.daily, (p) => p.total), format: (v) => pluralize(v, "call") }} />,
    },
    {
      id: "calls",
      header: "Calls",
      align: "right",
      cell: ({ m: cm }) => (
        <span className="flex flex-col items-end gap-0.5 whitespace-nowrap">
          {fmtNumber(cm.callsCompleted)}
          <span className="text-xs text-muted-foreground">{cm.connectRate === null ? "none answered" : `${fmtPercent(cm.connected, cm.callsCompleted)} answered`}</span>
        </span>
      ),
    },
    {
      id: "interested",
      header: "Interested",
      align: "right",
      // Full-width panel below lg; it shares its row at lg, so the column waits for xl.
      className: "hidden md:table-cell lg:hidden xl:table-cell",
      cell: ({ m: cm }) => fmtNumber(cm.interested),
    },
  ];

  const callColumns: Column<CallRecord>[] = [
    {
      id: "guest",
      header: "Guest",
      primary: true,
      cell: (c) => (
        <span className="inline-flex items-center gap-2">
          {c.contactName ?? (c.source === "test" ? "Test call" : "Unknown")}
          {c.demo && <DemoBadge />}
        </span>
      ),
    },
    { id: "status", header: "Call", cell: (c) => <StatusBadge meta={CALL_STATUS_META[c.status]} /> },
    { id: "outcome", header: "Outcome", hideBelow: "sm", cell: (c) => (c.status === "connected" ? <StatusBadge meta={OUTCOME_META[c.outcome]} /> : <span className="text-muted-foreground">—</span>) },
    ...(isAdmin ? [{ id: "duration", header: "Talk time", align: "right", hideBelow: "md", cell: (c) => fmtDuration(c.durationSec) } satisfies Column<CallRecord>] : []),
    { id: "when", header: "When", align: "right", cell: (c) => <span className="text-muted-foreground">{fmtRelative(c.initiatedAt)}</span> },
  ];

  const minutesKpi: Kpi = {
    label: "Call minutes",
    value: fmtNumber(m.totalBillableMinutes),
    caption: (
      <>
        <span aria-hidden>≈ </span>
        <span className="sr-only">Estimated cost </span>
        {fmtInr(estimateCostInr(m.totalBillableMinutes))} at {fmtInr(CALL_RATE_INR_PER_MIN)}/min
      </>
    ),
    delta: vs && countDelta(m.totalBillableMinutes, vs.totalBillableMinutes, null),
    trend: { points: trend((p) => p.billableMin), format: (v) => pluralize(v, "minute") },
  };
  const trendHint = `Point to or tap a trend line to read each ${days > 31 ? "week" : "day"}.`;
  const minutesHint = isAdmin ? " Each call's minutes are rounded up; cost is an estimate and leaves out test calls." : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={
          <>
            Calling activity and leads for <span className="text-foreground">{hotel?.name}</span>. Figures come from completed calls reported by Sarvam.
          </>
        }
        meta={hasDemo ? <DemoBadge /> : undefined}
        actions={
          <Segmented
            label="Date range"
            value={range}
            onChange={(v) => {
              setRange(v);
              setSince(rangeStart(Number(v), Date.now()));
            }}
            options={[
              { value: "7", label: "7 days" },
              { value: "30", label: "30 days" },
              { value: "90", label: "90 days" },
            ]}
          />
        }
        className="pb-0"
      />

      {(m.followUpsOverdue > 0 || needsReview > 0 || m.callsAwaiting > 0) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-dashed px-4 py-2.5 text-sm" role="status">
          <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">Needs attention</span>
          {m.followUpsOverdue > 0 && (
            <Link href="/follow-ups" className="inline-flex items-center gap-1.5 text-warning-ink hover:underline">
              <CalendarClock aria-hidden className="size-4" />
              {fmtNumber(m.followUpsOverdue)} overdue follow-up{m.followUpsOverdue === 1 ? "" : "s"}
            </Link>
          )}
          {needsReview > 0 && (
            <Link href="/calls?outcome=unknown" className="inline-flex items-center gap-1.5 text-warning-ink hover:underline">
              <CircleHelp aria-hidden className="size-4" />
              {fmtNumber(needsReview)} call{needsReview === 1 ? "" : "s"} need{needsReview === 1 ? "s" : ""} review
            </Link>
          )}
          {m.callsAwaiting > 0 && (
            <Link href="/calls/live" className="inline-flex items-center gap-1.5 text-info-ink hover:underline">
              <PhoneCall aria-hidden className="size-4" />
              {fmtNumber(m.callsAwaiting)} awaiting a result
            </Link>
          )}
        </div>
      )}

      <KpiStrip
        loading={loading}
        comparison={vs ? `the previous ${days} days` : undefined}
        note={
          vs
            ? `Changes compare with the previous ${days} days. ${trendHint}${minutesHint}`
            : `${trendHint} Changes appear once the hotel has a full previous ${days} days to compare with.${minutesHint}`
        }
        className={cn(isAdmin ? "stagger-enter" : FIVE_TILE_STRIP, "stagger-enter")}
        items={[
          {
            label: "Calls completed",
            value: fmtNumber(m.callsCompleted),
            caption: `${fmtNumber(m.connected)} answered`,
            delta: vs && countDelta(m.callsCompleted, vs.callsCompleted, null),
            trend: { points: trend((p) => p.total), format: (v) => pluralize(v, "call") },
          },
          {
            label: "Connect rate",
            value: m.connectRate === null ? "—" : fmtPercent(m.connected, m.callsCompleted),
            caption: "answered ÷ completed",
            delta: vs && pointsDelta(m.connectRate, vs.connectRate, true),
            trend: {
              points: trend((p) => (p.total ? p.connected / p.total : null)),
              format: (v) => `${Math.round(v * 100)}% answered`,
              empty: "no completed calls",
            },
          },
          {
            label: "Interested guests",
            value: fmtNumber(m.interested),
            caption: `${fmtNumber(m.callbacks)} asked for a callback`,
            delta: vs && countDelta(m.interested, vs.interested, true),
            trend: { points: trend((p) => p.interested), format: (v) => pluralize(v, "interested guest") },
          },
          {
            label: "Qualified leads",
            value: fmtNumber(m.qualifiedLeads),
            caption: `of ${fmtNumber(m.leadsCreated)} new leads`,
            emphasis: true,
            delta: vs && countDelta(m.qualifiedLeads, vs.qualifiedLeads, true),
            trend: { points: trend((p) => p.qualified), format: (v) => pluralize(v, "qualified lead") },
          },
          {
            label: "Bookings confirmed",
            value: fmtNumber(m.bookingsConfirmed),
            caption: "confirmed by your team",
            delta: vs && countDelta(m.bookingsConfirmed, vs.bookingsConfirmed, true),
            trend: { points: trend((p) => p.bookings), format: (v) => pluralize(v, "booking") },
          },
          ...(isAdmin ? [minutesKpi] : []),
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 stagger-enter">
        <Panel
          className="lg:col-span-2"
          id="daily"
          title="Calls per day"
          description="Completed calls in India time"
          actions={
            <Button variant="ghost" size="sm" onClick={() => setChartAsTable((v) => !v)} aria-pressed={chartAsTable}>
              {chartAsTable ? <ChartColumn aria-hidden /> : <Table2 aria-hidden />}
              {chartAsTable ? "Chart" : "Table"}
            </Button>
          }
        >
          {m.callsCompleted === 0 && !loading ? (
            <EmptyState compact icon={PhoneCall} title="No completed calls in this period" description="Results appear here as Sarvam reports each call." />
          ) : (
            <div className="space-y-3">
              {!chartAsTable && <ChartLegend items={DAILY_SERIES} />}
              <DailyCallsChart data={m.daily} showTable={chartAsTable} />
            </div>
          )}
        </Panel>

        <Panel id="outcomes" title="Conversation outcomes" description="Answered calls only">
          {m.outcomes.length === 0 ? (
            <EmptyState compact title="No conversations yet" />
          ) : (
            <BarList
              label="Outcomes of answered calls"
              items={m.outcomes
                .sort((a, b) => b.count - a.count)
                .map((o) => {
                  const meta = OUTCOME_META[o.outcome];
                  const Icon = meta.icon;
                  return { key: o.outcome, label: meta.label, value: o.count, icon: <Icon aria-hidden className="size-3.5 text-muted-foreground" /> };
                })}
            />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 stagger-enter">
        <Panel
          className="lg:col-span-2"
          id="recent-calls"
          title="Recent calls"
          flush
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link href="/calls">
                All calls <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        >
          <DataTable
            caption="Most recent calls"
            rows={recentCalls}
            columns={callColumns}
            getRowId={(c) => c.id}
            rowHref={(c) => `/calls/${c.id}`}
            loading={calls.loading}
            empty={<EmptyState compact icon={PhoneCall} title="No calls in this period" description={isAdmin ? "Launch a campaign or place a test call from AI agent." : "Calls appear here once a campaign is running."} />}
          />
        </Panel>

        <Panel id="pipeline" title="Lead pipeline" description="All leads by current status">
          {leads.data.length === 0 && !leads.loading ? (
            <EmptyState compact icon={Sparkles} title="No leads yet" description="Leads are created when a guest shares stay details or asks for a callback." />
          ) : (
            <BarList
              label="Leads by status"
              color="var(--chart-3)"
              items={m.pipeline
                .filter((p) => p.count > 0)
                .map((p) => ({ key: p.status, label: LEAD_STATUS_META[p.status].label, value: p.count }))}
            />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 stagger-enter">
        <Panel
          className="lg:col-span-2"
          id="campaign-activity"
          title="Campaign activity"
          description={`Calls each campaign completed in the last ${days} days`}
          flush
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link href="/campaigns">
                Campaigns <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        >
          <DataTable
            caption={`Campaigns by calls completed in the last ${days} days`}
            rows={campaignRows}
            columns={campaignColumns}
            getRowId={(r) => r.campaign.id}
            rowHref={(r) => `/campaigns/${r.campaign.id}`}
            loading={campaigns.loading}
            empty={
              <EmptyState
                compact
                icon={Megaphone}
                title="No campaign activity"
                description="Running campaigns and any that called guests in this period appear here."
                action={
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/campaigns/new">Plan a campaign</Link>
                  </Button>
                }
              />
            }
          />
        </Panel>

        <Panel
          id="recent-leads"
          title="Newest leads"
          flush
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link href="/leads">
                All leads <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        >
          {recentLeads.length === 0 ? (
            <EmptyState compact icon={Sparkles} title="No leads yet" />
          ) : (
            <ul className="divide-y">
              {recentLeads.map((l) => (
                <li key={l.id}>
                  <Link href={`/leads/${l.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 sm:px-5">
                    <span className="min-w-0 space-y-0.5">
                      <span className="flex items-center gap-2 truncate text-sm font-medium">
                        {l.customerName}
                        {l.demo && <DemoBadge />}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground tabular">
                        {l.checkInDate ? `${fmtDate(l.checkInDate)} → ${fmtDate(l.checkOutDate)}` : "Dates not shared"}
                        {l.adults ? ` · ${l.adults} adult${l.adults === 1 ? "" : "s"}` : ""}
                        {l.rooms ? ` · ${l.rooms} room${l.rooms === 1 ? "" : "s"}` : ""}
                      </span>
                    </span>
                    <StatusBadge meta={LEAD_STATUS_META[l.status]} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
