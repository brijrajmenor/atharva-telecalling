"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, History, Radio } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge } from "@/components/app/status-badge";
import { FacetFilter, TableSearch, TableToolbar } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useRtdbList } from "@/hooks/use-rtdb";
import { CALL_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import {
  CALL_OUTCOMES,
  CALL_OUTCOME_LABELS,
  CALL_STATUSES,
  CALL_STATUS_LABELS,
  type CallOutcome,
  type CallRecord,
  type CallStatus,
  type Campaign,
} from "@/lib/domain/types";
import { downloadCsv, fmtDateTime, fmtDuration, fmtNumber, fmtRelative } from "@/lib/format";
import { rangeStart } from "@/lib/metrics";

type Range = "7" | "30" | "90" | "all";

/** "All" loads at most this many of the newest calls, so a long history stays quick to open. */
const ALL_LIMIT = 1000;

function pick<T extends string>(value: string | null, allowed: readonly T[]): T[] {
  return value && (allowed as readonly string[]).includes(value) ? [value as T] : [];
}

export function CallsView() {
  const params = useSearchParams();
  const { hotelId, can } = useHotel();
  // Talk time is for admins; everyone else sees call counts only.
  const isAdmin = can("admin");
  const [range, setRange] = useState<Range>("30");
  const [since, setSince] = useState(() => rangeStart(30, Date.now()));
  const calls = useRtdbList<CallRecord>(hotelId ? `calls/${hotelId}` : null, {
    orderByChild: "initiatedAt",
    startAt: range === "all" ? undefined : since,
    limitToLast: range === "all" ? ALL_LIMIT : undefined,
  });
  const limitReached = range === "all" && !calls.loading && calls.data.length >= ALL_LIMIT;
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null);

  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<CallStatus[]>(() => pick(params.get("status"), CALL_STATUSES));
  const [outcomes, setOutcomes] = useState<CallOutcome[]>(() => pick(params.get("outcome"), CALL_OUTCOMES));
  const [campaignIds, setCampaignIds] = useState<string[]>(() => (params.get("campaign") ? [params.get("campaign")!] : []));
  const [includeTests, setIncludeTests] = useState(true);

  const campaignName = useMemo(() => new Map(campaigns.data.map((c) => [c.id, c.name])), [campaigns.data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return calls.data
      .filter((c) => includeTests || c.source !== "test")
      .filter((c) => !statuses.length || statuses.includes(c.status))
      .filter((c) => !outcomes.length || (c.status === "connected" && outcomes.includes(c.outcome)))
      .filter((c) => !campaignIds.length || (c.campaignId && campaignIds.includes(c.campaignId)))
      .filter((c) => !q || c.contactName?.toLowerCase().includes(q) || c.phoneMasked.includes(q))
      .sort((a, b) => b.initiatedAt - a.initiatedAt);
  }, [calls.data, query, statuses, outcomes, campaignIds, includeTests]);

  const tally = <T extends string>(fn: (c: CallRecord) => T | undefined) => {
    const out = {} as Record<string, number>;
    for (const c of calls.data) {
      const k = fn(c);
      if (k) out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };
  const statusCounts = tally((c) => c.status);
  const outcomeCounts = tally((c) => (c.status === "connected" ? c.outcome : undefined));
  const campaignCounts = tally((c) => c.campaignId);

  const columns: Column<CallRecord>[] = [
    {
      id: "guest",
      header: "Guest",
      primary: true,
      sortValue: (c) => c.contactName,
      cell: (c) => (
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-2 font-medium">
            {c.contactName ?? c.phoneMasked}
            {c.source === "test" && <span className="text-xs font-normal text-muted-foreground">Test call</span>}
            {c.demo && <DemoBadge />}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {c.campaignId ? (campaignName.get(c.campaignId) ?? "Campaign") : c.source === "test" && isAdmin ? "Placed from the agent page" : ""}
          </span>
        </span>
      ),
    },
    { id: "status", header: "Call", sortValue: (c) => c.status, cell: (c) => <StatusBadge meta={CALL_STATUS_META[c.status]} /> },
    {
      id: "outcome",
      header: "Outcome",
      hideBelow: "sm",
      sortValue: (c) => (c.status === "connected" ? c.outcome : undefined),
      cell: (c) => (c.status === "connected" ? <StatusBadge meta={OUTCOME_META[c.outcome]} /> : <span className="text-muted-foreground">—</span>),
    },
    ...(isAdmin
      ? [{ id: "talk", header: "Talk time", align: "right", hideBelow: "md", sortValue: (c) => c.durationSec, cell: (c) => fmtDuration(c.durationSec) } satisfies Column<CallRecord>]
      : []),
    {
      id: "lead",
      header: "Lead",
      hideBelow: "lg",
      cell: (c) =>
        c.leadId ? (
          <Link href={`/leads/${c.leadId}`} className="relative z-10 text-xs underline-offset-4 hover:underline">
            View lead
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: "when",
      header: "When",
      align: "right",
      sortValue: (c) => c.initiatedAt,
      cell: (c) => (
        <span className="whitespace-nowrap text-muted-foreground" title={fmtDateTime(c.initiatedAt)}>
          {fmtRelative(c.initiatedAt)}
        </span>
      ),
    },
  ];

  const filtered = !!query || statuses.length + outcomes.length + campaignIds.length > 0;

  return (
    <div className={cn("space-y-6", "stagger-enter")}>
      <PageHeader
        title="Call history"
        description="Every call Sarvam has reported, with its outcome and transcript. Results arrive when each call ends."
        actions={
          <>
            <Segmented
              label="Time range"
              value={range}
              onChange={(v) => {
                setRange(v);
                if (v !== "all") setSince(rangeStart(Number(v), Date.now()));
              }}
              options={[
                { value: "7", label: "7 days" },
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
                { value: "all", label: "All" },
              ]}
            />
            <Button variant="outline" asChild>
              <Link href="/calls/live">
                <Radio aria-hidden /> Live activity
              </Link>
            </Button>
          </>
        }
      />

      <Panel flush>
        <div className="border-b px-4 py-3 sm:px-5">
          <TableToolbar
            resultCount={rows.length}
            totalCount={calls.data.length}
            onReset={filtered ? () => (setQuery(""), setStatuses([]), setOutcomes([]), setCampaignIds([])) : undefined}
            actions={
              <>
                <div className="flex items-center gap-2">
                  <Switch id="include-tests" checked={includeTests} onCheckedChange={setIncludeTests} />
                  <Label htmlFor="include-tests" className="text-xs font-normal text-muted-foreground">
                    Test calls
                  </Label>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  disabled={!rows.length}
                  onClick={() =>
                    downloadCsv(
                      `calls-${new Date().toISOString().slice(0, 10)}.csv`,
                      [
                        "guest",
                        "phone",
                        "campaign",
                        "call_status",
                        "outcome",
                        ...(isAdmin ? ["talk_seconds"] : []),
                        "language",
                        "started",
                        "check_in",
                        "check_out",
                        "adults",
                        "children",
                        "rooms",
                        "budget",
                        "callback_time",
                        "comments",
                      ],
                      rows.map((c) => [
                        c.contactName,
                        c.phoneMasked,
                        c.campaignId ? campaignName.get(c.campaignId) : c.source,
                        CALL_STATUS_LABELS[c.status],
                        c.status === "connected" ? CALL_OUTCOME_LABELS[c.outcome] : "",
                        ...(isAdmin ? [c.durationSec] : []),
                        c.language,
                        fmtDateTime(c.startedAt ?? c.initiatedAt),
                        c.extracted?.checkInDate,
                        c.extracted?.checkOutDate,
                        c.extracted?.adults,
                        c.extracted?.children,
                        c.extracted?.rooms,
                        c.extracted?.budgetPerNight,
                        c.extracted?.callbackTime,
                        c.extracted?.customerComments,
                      ]),
                    )
                  }
                >
                  <Download aria-hidden /> Export
                </Button>
              </>
            }
          >
            <TableSearch value={query} onChange={setQuery} placeholder="Search guests" label="Search calls by guest name" />
            <FacetFilter
              label="Call"
              selected={statuses}
              onChange={setStatuses}
              options={CALL_STATUSES.map((s) => ({ value: s, label: CALL_STATUS_LABELS[s], count: statusCounts[s] ?? 0 }))}
            />
            <FacetFilter
              label="Outcome"
              selected={outcomes}
              onChange={setOutcomes}
              options={CALL_OUTCOMES.map((o) => ({ value: o, label: CALL_OUTCOME_LABELS[o], count: outcomeCounts[o] ?? 0 }))}
            />
            {campaigns.data.length > 0 && (
              <FacetFilter
                label="Campaign"
                selected={campaignIds}
                onChange={setCampaignIds}
                options={campaigns.data.map((c) => ({ value: c.id, label: c.name, count: campaignCounts[c.id] ?? 0 }))}
              />
            )}
          </TableToolbar>
        </div>
        {limitReached && (
          <p className="border-b px-4 py-2 text-xs text-muted-foreground sm:px-5" role="status">
            Showing the latest {fmtNumber(ALL_LIMIT)} calls.
          </p>
        )}
        <DataTable
          caption="Call history"
          rows={rows}
          columns={columns}
          getRowId={(c) => c.id}
          rowHref={(c) => `/calls/${c.id}`}
          loading={calls.loading}
          empty={
            filtered ? (
              <EmptyState compact title="No calls match" description="Try a wider time range or clear the filters." />
            ) : (
              <EmptyState
                icon={History}
                title="No calls in this period"
                description={isAdmin ? "Calls appear here once a campaign is running or you place a test call." : "Calls appear here once a campaign is running."}
              />
            )
          }
        />
      </Panel>
    </div>
  );
}
