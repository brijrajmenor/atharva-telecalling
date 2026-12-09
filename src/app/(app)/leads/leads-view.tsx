"use client";

import { useSearchParams } from "next/navigation";
import { CalendarClock, Download, Plus, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { LoadMoreNote } from "@/components/app/load-more";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge } from "@/components/app/status-badge";
import { FacetFilter, TableSearch, TableToolbar } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { useMembers } from "@/hooks/use-members";
import { useNow } from "@/hooks/use-now";
import { useRtdbLatest, useRtdbList } from "@/hooks/use-rtdb";
import { LEAD_STATUS_META } from "@/lib/domain/status";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, OPEN_LEAD_STATUSES, type Campaign, type Lead, type LeadStatus } from "@/lib/domain/types";
import { downloadCsv, fmtDateTime, fmtRelative } from "@/lib/format";
import { stayLabel } from "@/lib/leads";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { NewLeadDialog } from "./new-lead-dialog";

type View = "open" | "won" | "closed" | "all";
const UNASSIGNED = "__unassigned";
/** Leads load newest-updated first, this many at a time. */
const PAGE = 500;

const VIEW_FILTER: Record<View, (s: LeadStatus) => boolean> = {
  open: (s) => OPEN_LEAD_STATUSES.includes(s),
  won: (s) => s === "booking_confirmed",
  closed: (s) => s === "not_interested" || s === "closed",
  all: () => true,
};

export function LeadsView() {
  const params = useSearchParams();
  const { hotelId, member } = useHotel();
  const { members, nameOf } = useMembers();
  const now = useNow();
  const path = hotelId ? `leads/${hotelId}` : null;
  const latest = useRtdbLatest<Lead>(path, { orderByChild: "updatedAt", pageSize: PAGE });
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null);
  const campaignName = useMemo(() => new Map(campaigns.data.map((c) => [c.id, c.name])), [campaigns.data]);

  const initialStatus = params.get("status");
  const [view, setView] = useState<View>(initialStatus === "booking_confirmed" ? "won" : "open");
  // Booked leads are queried by status, so older bookings show even when they fall outside the
  // latest updates. Only listened to while that view is open.
  const booked = useRtdbLatest<Lead>(view === "won" ? path : null, { orderByChild: "status", equalTo: "booking_confirmed", pageSize: PAGE });
  const leads = view === "won" ? booked : latest;
  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<LeadStatus[]>(() =>
    initialStatus && (LEAD_STATUSES as readonly string[]).includes(initialStatus) && initialStatus !== "booking_confirmed" ? [initialStatus as LeadStatus] : [],
  );
  const [assignees, setAssignees] = useState<string[]>(() => (params.get("mine") && member ? [member.uid] : []));
  const [sources, setSources] = useState<Lead["source"][]>([]);

  const inView = useMemo(() => leads.data.filter((l) => VIEW_FILTER[view](l.status)), [leads.data, view]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return inView
      .filter((l) => !statuses.length || statuses.includes(l.status))
      .filter((l) => !assignees.length || assignees.includes(l.assignedTo ?? UNASSIGNED))
      .filter((l) => !sources.length || sources.includes(l.source))
      .filter((l) => !q || l.customerName.toLowerCase().includes(q) || (digits.length >= 3 && l.phone.includes(digits)))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [inView, query, statuses, assignees, sources]);

  const count = (fn: (l: Lead) => string | undefined) => {
    const out: Record<string, number> = {};
    for (const l of inView) {
      const k = fn(l);
      if (k) out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };
  const statusCounts = count((l) => l.status);
  const assigneeCounts = count((l) => l.assignedTo ?? UNASSIGNED);
  const sourceCounts = count((l) => l.source);
  const viewStatuses = LEAD_STATUSES.filter((s) => VIEW_FILTER[view](s));

  const columns: Column<Lead>[] = [
    {
      id: "guest",
      header: "Guest",
      primary: true,
      sortValue: (l) => l.customerName,
      cell: (l) => (
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-2 font-medium">
            {l.customerName}
            {l.demo && <DemoBadge />}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {l.source === "ai_call" ? (l.campaignId ? (campaignName.get(l.campaignId) ?? "AI call") : "AI call") : "Added by the team"}
          </span>
        </span>
      ),
    },
    { id: "status", header: "Status", sortValue: (l) => LEAD_STATUSES.indexOf(l.status), cell: (l) => <StatusBadge meta={LEAD_STATUS_META[l.status]} /> },
    {
      id: "stay",
      header: "Stay",
      hideBelow: "lg",
      sortValue: (l) => l.checkInDate,
      cell: (l) => <span className="text-xs text-muted-foreground">{stayLabel(l) ?? "—"}</span>,
    },
    {
      id: "assignee",
      header: "Assigned to",
      hideBelow: "md",
      sortValue: (l) => nameOf(l.assignedTo),
      cell: (l) => (l.assignedTo ? nameOf(l.assignedTo) : <span className="text-muted-foreground">Unassigned</span>),
    },
    {
      id: "followup",
      header: "Next follow-up",
      hideBelow: "sm",
      sortValue: (l) => l.nextFollowUpAt,
      cell: (l) => {
        if (!l.nextFollowUpAt) return <span className="text-muted-foreground">—</span>;
        const overdue = l.nextFollowUpAt < now;
        return (
          <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs", overdue ? "font-medium text-warning-ink" : "text-muted-foreground")} title={fmtDateTime(l.nextFollowUpAt)}>
            <CalendarClock aria-hidden className="size-3.5" />
            {overdue ? `Overdue · ${fmtRelative(l.nextFollowUpAt)}` : fmtRelative(l.nextFollowUpAt)}
          </span>
        );
      },
    },
    {
      id: "updated",
      header: "Updated",
      align: "right",
      sortValue: (l) => l.updatedAt,
      cell: (l) => (
        <span className="whitespace-nowrap text-muted-foreground" title={fmtDateTime(l.updatedAt)}>
          {fmtRelative(l.updatedAt)}
        </span>
      ),
    },
  ];

  const filtered = !!query || statuses.length + assignees.length + sources.length > 0;

  return (
    <div className={cn("space-y-6", "stagger-enter")}>
      <PageHeader
        title="Leads"
        description="Guests who showed interest on a call, or that your team added. Bookings are confirmed here by your team, never by the AI."
        actions={
          <NewLeadDialog
            trigger={
              <Button>
                <Plus aria-hidden /> Add lead
              </Button>
            }
          />
        }
      />

      <Panel flush>
        <div className="space-y-3 border-b px-4 py-3 sm:px-5">
          <Segmented
            label="Lead view"
            value={view}
            onChange={(v) => {
              setView(v);
              setStatuses([]);
            }}
            options={[
              { value: "open", label: "Open", count: latest.data.filter((l) => VIEW_FILTER.open(l.status)).length },
              { value: "won", label: "Booked", count: view === "won" && !booked.loading ? booked.data.length : latest.data.filter((l) => VIEW_FILTER.won(l.status)).length },
              { value: "closed", label: "Closed", count: latest.data.filter((l) => VIEW_FILTER.closed(l.status)).length },
              { value: "all", label: "All" },
            ]}
          />
          <TableToolbar
            resultCount={rows.length}
            totalCount={inView.length}
            onReset={filtered ? () => (setQuery(""), setStatuses([]), setAssignees([]), setSources([])) : undefined}
            actions={
              <Button
                variant="ghost"
                size="sm"
                className="h-8"
                disabled={!rows.length}
                onClick={() =>
                  downloadCsv(
                    `leads-${new Date().toISOString().slice(0, 10)}.csv`,
                    [
                      "guest",
                      "phone",
                      "status",
                      "assigned_to",
                      "source",
                      "campaign",
                      "check_in",
                      "check_out",
                      "adults",
                      "children",
                      "rooms",
                      "room_preference",
                      "budget_per_night",
                      "purpose",
                      "special_requirements",
                      "callback_time",
                      "comments",
                      "booking_reference",
                      "next_follow_up",
                      "created",
                      "updated",
                    ],
                    rows.map((l) => [
                      l.customerName,
                      formatPhone(l.phone),
                      LEAD_STATUS_LABELS[l.status],
                      nameOf(l.assignedTo),
                      l.source === "ai_call" ? "AI call" : "Manual",
                      l.campaignId ? campaignName.get(l.campaignId) : "",
                      l.checkInDate,
                      l.checkOutDate,
                      l.adults,
                      l.children,
                      l.rooms,
                      l.roomPreference,
                      l.budgetPerNight,
                      l.purposeOfVisit,
                      l.specialRequirements,
                      l.callbackTime,
                      l.customerComments,
                      l.bookingConfirmation?.reference,
                      l.nextFollowUpAt ? fmtDateTime(l.nextFollowUpAt) : "",
                      fmtDateTime(l.createdAt),
                      fmtDateTime(l.updatedAt),
                    ]),
                  )
                }
              >
                <Download aria-hidden /> Export
              </Button>
            }
          >
            <TableSearch value={query} onChange={setQuery} placeholder="Search name or number" label="Search leads by name or number" />
            {viewStatuses.length > 1 && (
              <FacetFilter
                label="Status"
                selected={statuses}
                onChange={setStatuses}
                options={viewStatuses.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s], count: statusCounts[s] ?? 0 }))}
              />
            )}
            <FacetFilter
              label="Assigned to"
              selected={assignees}
              onChange={setAssignees}
              options={[
                { value: UNASSIGNED, label: "Unassigned", count: assigneeCounts[UNASSIGNED] ?? 0 },
                ...members.map((m) => ({ value: m.id, label: m.id === member?.uid ? `${m.displayName} (you)` : m.displayName, count: assigneeCounts[m.id] ?? 0 })),
              ]}
            />
            <FacetFilter
              label="Source"
              selected={sources}
              onChange={setSources}
              options={[
                { value: "ai_call" as const, label: "AI call", count: sourceCounts.ai_call ?? 0 },
                { value: "manual" as const, label: "Added by the team", count: sourceCounts.manual ?? 0 },
              ]}
            />
          </TableToolbar>
          {leads.capped && (
            <LoadMoreNote
              shown={leads.data.length}
              noun={view === "won" ? "booked leads" : "leads"}
              step={PAGE}
              loading={leads.loadingMore}
              onLoadMore={leads.loadMore}
            />
          )}
        </div>
        <DataTable
          caption="Leads"
          rows={rows}
          columns={columns}
          getRowId={(l) => l.id}
          rowHref={(l) => `/leads/${l.id}`}
          loading={leads.loading}
          empty={
            filtered ? (
              <EmptyState
                compact
                title="No leads match"
                description={
                  leads.capped
                    ? "Only the latest leads are searched. Load more above to look further back, or clear the filters."
                    : "Clear the filters or try another view."
                }
              />
            ) : (
              <EmptyState
                icon={Sparkles}
                title={view === "open" ? "No open leads" : "Nothing here yet"}
                description="Leads appear automatically when a guest shows interest on a call."
              />
            )
          }
        />
      </Panel>
    </div>
  );
}
