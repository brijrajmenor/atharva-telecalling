"use client";

import Link from "next/link";
import { CalendarCheck2, CalendarClock, Check, LoaderCircle, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useMembers } from "@/hooks/use-members";
import { useNow } from "@/hooks/use-now";
import { useRtdbList, useRtdbValue } from "@/hooks/use-rtdb";
import { api, errorMessage } from "@/lib/api-client";
import { LEAD_STATUS_META } from "@/lib/domain/status";
import type { FollowUp, LeadStatus } from "@/lib/domain/types";
import { fmtDateTime, fmtRelative, fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type View = "due" | "upcoming" | "closed";
const IST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

/** End of today in India time, as a timestamp. */
function endOfIstToday(now: number): number {
  return Date.parse(`${IST_DAY.format(now)}T23:59:59.999+05:30`);
}

export function FollowUpsView() {
  const { hotelId, member, can } = useHotel();
  const { nameOf } = useMembers();
  const now = useNow(30_000);
  const followUps = useRtdbList<FollowUp>(hotelId ? `followUps/${hotelId}` : null);
  const [view, setView] = useState<View>("due");
  const [mineOnly, setMineOnly] = useState(() => !can("manager"));

  const endToday = endOfIstToday(now);
  const mine = followUps.data.filter((f) => !mineOnly || f.assignedTo === member?.uid);
  const openItems = mine.filter((f) => f.status === "open");
  const groups = {
    overdue: openItems.filter((f) => f.dueAt < now).sort((a, b) => a.dueAt - b.dueAt),
    today: openItems.filter((f) => f.dueAt >= now && f.dueAt <= endToday).sort((a, b) => a.dueAt - b.dueAt),
    upcoming: openItems.filter((f) => f.dueAt > endToday).sort((a, b) => a.dueAt - b.dueAt),
    closed: mine
      .filter((f) => f.status !== "open")
      .sort((a, b) => (b.completedAt ?? b.dueAt) - (a.completedAt ?? a.dueAt))
      .slice(0, 100),
  };
  const dueCount = groups.overdue.length + groups.today.length;

  return (
    <div className={cn("space-y-6", "stagger-enter")}>
      <PageHeader
        title="Follow-ups"
        description="Callbacks and next steps your team scheduled on leads. Schedule one from any lead."
        actions={
          <div className="flex items-center gap-2">
            <Switch id="mine-only" checked={mineOnly} onCheckedChange={setMineOnly} />
            <Label htmlFor="mine-only" className="text-sm font-normal">
              Only mine
            </Label>
          </div>
        }
      />

      <Segmented
        label="Follow-up view"
        value={view}
        onChange={setView}
        options={[
          { value: "due", label: "Due", count: dueCount },
          { value: "upcoming", label: "Upcoming", count: groups.upcoming.length },
          { value: "closed", label: "Done and cancelled" },
        ]}
      />

      {view === "due" && (
        <>
          {groups.overdue.length > 0 && <Group title="Overdue" tone="warning" items={groups.overdue} nameOf={nameOf} now={now} />}
          <Group
            title="Later today"
            items={groups.today}
           
            nameOf={nameOf}
            now={now}
            timeOnly
            empty={
              groups.overdue.length === 0 ? (
                <EmptyState
                  icon={CalendarCheck2}
                  title={followUps.loading ? "Loading…" : "You're all caught up"}
                  description={followUps.loading ? undefined : "Nothing is due today. Upcoming follow-ups are in the next tab."}
                />
              ) : (
                <EmptyState compact title="Nothing else due today" />
              )
            }
          />
        </>
      )}
      {view === "upcoming" && (
        <Group title="Upcoming" items={groups.upcoming} nameOf={nameOf} now={now} empty={<EmptyState compact title="Nothing scheduled after today" />} />
      )}
      {view === "closed" && (
        <Group title="Done and cancelled" description="The latest 100." items={groups.closed} nameOf={nameOf} now={now} empty={<EmptyState compact title="Nothing completed yet" />} />
      )}
    </div>
  );
}

function Group({
  title,
  description,
  tone,
  items,
  nameOf,
  now,
  timeOnly,
  empty,
}: {
  title: string;
  description?: string;
  tone?: "warning";
  items: FollowUp[];
  nameOf: (uid?: string) => string | undefined;
  now: number;
  timeOnly?: boolean;
  empty?: React.ReactNode;
}) {
  const { apiBase } = useHotel();
  const [busy, setBusy] = useState<string | null>(null);

  async function update(f: FollowUp, status: FollowUp["status"]) {
    setBusy(f.id);
    try {
      await api(`${apiBase}/follow-ups/${f.id}`, { method: "PATCH", body: { status } });
      toast.success(status === "done" ? "Marked as done." : status === "cancelled" ? "Follow-up cancelled." : "Reopened.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel
      flush
      title={
        <span className={cn("inline-flex items-center gap-2", tone === "warning" && "text-warning-ink")}>
          <CalendarClock aria-hidden className="size-4" /> {title}
          {items.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{items.length}</span>}
        </span>
      }
      description={description}
    >
      {items.length === 0 ? (
        empty
      ) : (
        <ul className="divide-y">
          {items.map((f) => (
            <FollowUpRow key={f.id} followUp={f} nameOf={nameOf} now={now} timeOnly={timeOnly} busy={busy === f.id} onUpdate={update} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/**
 * The guest's name and the lead's status for one row, without loading every lead. The name is
 * stored on the follow-up; follow-ups created before that read only the lead's name. The status
 * is a single small field per row.
 */
function useLeadSummary(f: FollowUp) {
  const { hotelId } = useHotel();
  const base = hotelId ? `leads/${hotelId}/${f.leadId}` : null;
  const status = useRtdbValue<LeadStatus>(base ? `${base}/status` : null);
  const storedName = useRtdbValue<string>(base && !f.customerName ? `${base}/customerName` : null);
  const meta = status.data ? LEAD_STATUS_META[status.data] : undefined;
  return {
    name: f.customerName ?? storedName.data ?? null,
    meta,
    loading: status.loading || storedName.loading,
    removed: !status.loading && !status.data,
  };
}

function FollowUpRow({
  followUp: f,
  nameOf,
  now,
  timeOnly,
  busy,
  onUpdate,
}: {
  followUp: FollowUp;
  nameOf: (uid?: string) => string | undefined;
  now: number;
  timeOnly?: boolean;
  busy: boolean;
  onUpdate: (f: FollowUp, status: FollowUp["status"]) => Promise<void>;
}) {
  const lead = useLeadSummary(f);
  const overdue = f.status === "open" && f.dueAt < now;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-5">
      <div className="w-full shrink-0 sm:w-36">
        <p className={cn("text-sm font-medium tabular-nums", overdue && "text-warning-ink")} title={fmtDateTime(f.dueAt)}>
          {timeOnly ? fmtTime(f.dueAt) : fmtDateTime(f.dueAt)}
        </p>
        {overdue && <p className="text-xs text-warning-ink">{fmtRelative(f.dueAt)}</p>}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex min-h-6 flex-wrap items-center gap-2">
          {lead.removed ? (
            <span className="text-muted-foreground">{lead.name ? `${lead.name} (lead removed)` : "Removed lead"}</span>
          ) : lead.name ? (
            <Link href={`/leads/${f.leadId}`} className="font-medium underline-offset-4 hover:underline">
              {lead.name}
            </Link>
          ) : (
            <>
              <Skeleton aria-hidden className="h-4 w-32" />
              <span className="sr-only">Loading guest</span>
            </>
          )}
          {lead.meta && <StatusBadge meta={lead.meta} />}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {nameOf(f.assignedTo) ?? "Anyone"}
          {f.note ? ` · ${f.note}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {f.status === "open" ? (
          <>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void onUpdate(f, "done")}>
              {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <Check aria-hidden />}
              Done
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground"
              aria-label={`Cancel follow-up${lead.name ? ` with ${lead.name}` : ""}`}
              title="Cancel"
              disabled={busy}
              onClick={() => void onUpdate(f, "cancelled")}
            >
              <X aria-hidden />
            </Button>
          </>
        ) : (
          <>
            <span className="self-center text-xs text-muted-foreground">{f.status === "done" ? "Done" : "Cancelled"}</span>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground"
              aria-label={`Reopen follow-up${lead.name ? ` with ${lead.name}` : ""}`}
              title="Reopen"
              disabled={busy}
              onClick={() => void onUpdate(f, "open")}
            >
              <RotateCcw aria-hidden />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
