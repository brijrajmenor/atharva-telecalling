"use client";

import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { FacetFilter, TableSearch, TableToolbar } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRtdbList } from "@/hooks/use-rtdb";
import { CAMPAIGN_STATUS_META } from "@/lib/domain/status";
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignStatus } from "@/lib/domain/types";
import { fmtDate, fmtNumber, fmtPercent, fmtRelative, pluralize } from "@/lib/format";
import { campaignProgress } from "@/lib/metrics";

/** Sarvam allows at most this many campaigns to be scheduled or active at once. */
export const SARVAM_ACTIVE_CAMPAIGN_LIMIT = 10;
const ACTIVE: CampaignStatus[] = ["launching", "scheduled", "running", "paused"];

export function CampaignsView() {
  const { hotelId, can } = useHotel();
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null);
  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<CampaignStatus[]>([]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.data
      .filter((c) => !statuses.length || statuses.includes(c.status))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.description?.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [campaigns.data, query, statuses]);

  const counts = useMemo(() => {
    const out = {} as Record<CampaignStatus, number>;
    for (const c of campaigns.data) out[c.status] = (out[c.status] ?? 0) + 1;
    return out;
  }, [campaigns.data]);
  const activeCount = campaigns.data.filter((c) => ACTIVE.includes(c.status)).length;

  const columns: Column<Campaign>[] = [
    {
      id: "name",
      header: "Campaign",
      primary: true,
      sortValue: (c) => c.name,
      cell: (c) => (
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-2 font-medium">
            {c.name}
            {c.demo && <DemoBadge />}
          </span>
          {c.description && <span className="max-w-[40ch] truncate text-xs text-muted-foreground">{c.description}</span>}
        </span>
      ),
    },
    { id: "status", header: "Status", sortValue: (c) => c.status, cell: (c) => <StatusBadge meta={CAMPAIGN_STATUS_META[c.status]} /> },
    {
      id: "progress",
      header: "Guests dialled",
      hideBelow: "md",
      sortValue: (c) => campaignProgress(c).dialledPct ?? -1,
      cell: (c) => {
        const p = campaignProgress(c);
        if (!p.queued) return <span className="text-muted-foreground">—</span>;
        return (
          <span className="flex min-w-32 flex-col gap-1">
            <span className="text-xs tabular-nums">
              {p.dialled === null ? "—" : fmtNumber(p.dialled)} <span className="text-muted-foreground">of {fmtNumber(p.queued)}</span>
              <span className="text-muted-foreground"> · {pluralize(p.attempts, "call")}</span>
            </span>
            {p.dialledPct !== null && (
              <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${p.dialledPct}%` }} />
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: "connected",
      header: "Connected",
      align: "right",
      hideBelow: "lg",
      sortValue: (c) => campaignProgress(c).connected,
      cell: (c) => {
        const p = campaignProgress(c);
        return p.attempts ? (
          <span className="tabular-nums">
            {fmtNumber(p.connected)} <span className="text-xs text-muted-foreground">{fmtPercent(p.connected, p.attempts)}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      id: "interested",
      header: "Interested",
      align: "right",
      hideBelow: "lg",
      sortValue: (c) => campaignProgress(c).interested,
      cell: (c) => <span className="tabular-nums">{c.stats ? fmtNumber(campaignProgress(c).interested) : "—"}</span>,
    },
    {
      id: "window",
      header: "Runs",
      hideBelow: "xl",
      sortValue: (c) => c.schedule.startAt,
      cell: (c) => (
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {fmtDate(c.schedule.startAt)} – {fmtDate(c.schedule.endAt)}
        </span>
      ),
    },
    {
      id: "updated",
      header: "Updated",
      align: "right",
      sortValue: (c) => c.updatedAt,
      cell: (c) => <span className="text-muted-foreground">{fmtRelative(c.updatedAt)}</span>,
    },
  ];

  const filtered = !!query || statuses.length > 0;

  return (
    <div className={cn("space-y-6", "stagger-enter")}>
      <PageHeader
        title="Campaigns"
        description={
          <>
            Outbound calling runs as Sarvam campaigns. Drafts are only saved here; launching creates the campaign in Sarvam and
            uploads the eligible guests. {fmtNumber(activeCount)} of {SARVAM_ACTIVE_CAMPAIGN_LIMIT} active campaign slots in use.
          </>
        }
        actions={
          can("manager") && (
            <Button asChild>
              <Link href="/campaigns/new">
                <Plus aria-hidden /> New campaign
              </Link>
            </Button>
          )
        }
      />

      <Panel flush>
        {campaigns.data.length > 0 && (
          <div className="border-b px-4 py-3 sm:px-5">
            <TableToolbar
              resultCount={rows.length}
              totalCount={campaigns.data.length}
              onReset={filtered ? () => (setQuery(""), setStatuses([])) : undefined}
            >
              <TableSearch value={query} onChange={setQuery} placeholder="Search campaigns" label="Search campaigns by name" />
              <FacetFilter
                label="Status"
                selected={statuses}
                onChange={setStatuses}
                options={CAMPAIGN_STATUSES.filter((s) => counts[s]).map((s) => ({ value: s, label: CAMPAIGN_STATUS_LABELS[s], count: counts[s] }))}
              />
            </TableToolbar>
          </div>
        )}
        <DataTable
          caption="Campaigns"
          rows={rows}
          columns={columns}
          getRowId={(c) => c.id}
          rowHref={(c) => `/campaigns/${c.id}`}
          loading={campaigns.loading}
          empty={
            filtered ? (
              <EmptyState compact title="No campaigns match" description="Try a different search or clear the filters." />
            ) : (
              <EmptyState
                icon={Megaphone}
                title="No campaigns yet"
                description="Create a campaign to have the AI reservation assistant call guests who asked to hear from you."
                action={
                  can("manager") && (
                    <Button asChild size="sm">
                      <Link href="/campaigns/new">
                        <Plus aria-hidden /> New campaign
                      </Link>
                    </Button>
                  )
                }
              />
            )
          }
        />
      </Panel>
    </div>
  );
}
