"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { get, ref } from "firebase/database";
import {
  CirclePause,
  CirclePlay,
  Download,
  LoaderCircle,
  Pencil,
  PhoneCall,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Square,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { KpiStrip, type Kpi } from "@/components/app/kpi-strip";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { DetailList, Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CALL_RATE_INR_PER_MIN, billableMinutes, estimateCostInr } from "@/config/billing";
import { useIntegrationStatus } from "@/hooks/use-integration-status";
import { useRtdbList, useRtdbValue } from "@/hooks/use-rtdb";
import { api, errorMessage } from "@/lib/api-client";
import { selectContacts } from "@/lib/audience";
import { CALL_STATUS_META, CAMPAIGN_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import {
  CONTACT_SOURCE_LABELS,
  SUPPRESSION_REASON_LABELS,
  type AgentConfiguration,
  type CallRecord,
  type Campaign,
  type Contact,
  type HotelMember,
} from "@/lib/domain/types";
import { firebase } from "@/lib/firebase/client";
import { downloadCsv, fmtDateTime, fmtDuration, fmtInr, fmtNumber, fmtPercent, fmtRelative, pluralize } from "@/lib/format";
import { checkAgentReadiness } from "@/lib/integrations/sarvam/agents";
import { campaignProgress } from "@/lib/metrics";
import { LaunchDialog } from "./launch-dialog";

const HISTORY_LABELS: Record<string, string> = {
  created: "Created",
  edited: "Edited",
  launch_started: "Launch started",
  launched: "Launched",
  launch_failed: "Launch failed",
  launch_reset: "Launch reset to draft",
  paused: "Paused",
  resumed: "Resumed",
  stopped: "Stopped",
  exclusions_handled: "Opt-outs excluded in Sarvam",
};

/**
 * KpiStrip fills rows evenly with 4 or 6 tiles. With 5 (no minutes tile), the last tile spans
 * the gap in the 2- and 3-column layouts until all five fit on one row at xl.
 */
const FIVE_TILE_STRIP = "lg:grid-cols-3 [&>:last-child]:col-span-2 xl:[&>:last-child]:col-span-1";

export function CampaignDetail() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const router = useRouter();
  const { hotelId, apiBase, can } = useHotel();
  const integration = useIntegrationStatus();
  const campaign = useRtdbValue<Campaign>(hotelId ? `campaigns/${hotelId}/${campaignId}` : null);
  const c = campaign.data;
  const agent = useRtdbValue<AgentConfiguration>(hotelId && c ? `agentConfigurations/${hotelId}/${c.agentConfigId}` : null);
  const members = useRtdbValue<Record<string, HotelMember>>(hotelId ? `hotelMembers/${hotelId}` : null);
  const calls = useRtdbList<CallRecord>(hotelId ? `calls/${hotelId}` : null, { orderByChild: "campaignId", equalTo: campaignId });
  // Contacts are only needed to preview the audience before launch. Only eligible guests can be
  // included (see selectContacts), so the indexed query skips everyone else; `excluded` isn't shown here.
  const contacts = useRtdbList<Contact>(hotelId && c?.status === "draft" ? `contacts/${hotelId}` : null, {
    orderByChild: "eligible",
    equalTo: true,
  });

  const [launchOpen, setLaunchOpen] = useState(false);
  const [resume, setResume] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const sortedCalls = useMemo(() => [...calls.data].sort((a, b) => b.initiatedAt - a.initiatedAt), [calls.data]);
  const callMinutes = useMemo(() => calls.data.reduce((sum, call) => sum + billableMinutes(call.durationSec), 0), [calls.data]);
  const audience = useMemo(() => (c ? selectContacts(c, contacts.data) : { included: [], excluded: 0 }), [c, contacts.data]);
  const history = useMemo(
    () => Object.entries(c?.history ?? {}).map(([id, h]) => ({ id, ...h })).sort((a, b) => b.at - a.at),
    [c?.history],
  );
  const exclusions = useMemo(
    () => Object.entries(c?.pendingExclusions ?? {}).map(([key, e]) => ({ key, ...e })).sort((a, b) => b.at - a.at),
    [c?.pendingExclusions],
  );

  if (campaign.loading) return <DetailSkeleton />;
  if (!c) {
    return (
      <EmptyState
        title="Campaign not found"
        description="It may have been deleted, or it belongs to another property."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/campaigns">Back to campaigns</Link>
          </Button>
        }
      />
    );
  }

  const isManager = can("manager");
  // Minutes and cost are for admins; everyone else sees call counts only.
  const isAdmin = can("admin");
  const p = campaignProgress(c);
  const readiness = checkAgentReadiness(agent.data);
  const launchIncomplete = c.status === "launching" && !!c.launch && !c.launch.completedAt;
  const nameFor = (uid: string) => members.data?.[uid]?.displayName ?? (uid === "system" ? "Sarvam" : "Team member");

  const blockers: React.ReactNode[] = [];
  if (!integration.data?.callingEnabled) blockers.push("Calling is switched off for this deployment (OUTBOUND_CALLING_ENABLED).");
  else if (!integration.data.sarvamConfigured) blockers.push("Sarvam API credentials aren't configured on the server.");
  if (!integration.complianceComplete) blockers.push("The compliance launch checklist hasn't been verified by an admin.");
  if (!readiness.ready) blockers.push(`The agent configuration is missing ${readiness.missing.join(", ")}.`);
  if (c.status === "draft" && !contacts.loading && audience.included.length === 0) blockers.push("No eligible guests match this campaign.");

  async function act(action: "pause" | "resume" | "stop" | "clear_exclusions", success: string) {
    setBusy(action);
    try {
      await api(`${apiBase}/campaigns/${campaignId}/actions`, { method: "POST", body: { action } });
      toast.success(success);
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    } finally {
      setBusy(null);
    }
  }

  async function sync() {
    setBusy("sync");
    try {
      await api(`${apiBase}/campaigns/${campaignId}/sync`, { method: "POST" });
      toast.success("Status refreshed from Sarvam.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function downloadExclusions() {
    const { db } = firebase();
    const rows = await Promise.all(
      exclusions.map(async (e) => {
        const phone = e.contactId ? ((await get(ref(db, `contacts/${hotelId}/${e.contactId}/phone`))).val() as string | null) : null;
        return [phone ?? "", SUPPRESSION_REASON_LABELS[e.reason], fmtDateTime(e.at)];
      }),
    );
    downloadCsv(`${c!.name.replace(/\s+/g, "-").toLowerCase()}-exclude.csv`, ["phone_number", "reason", "opted_out_at"], rows);
  }

  const callColumns: Column<CallRecord>[] = [
    { id: "guest", header: "Guest", primary: true, sortValue: (r) => r.contactName, cell: (r) => r.contactName ?? r.phoneMasked },
    { id: "status", header: "Call", cell: (r) => <StatusBadge meta={CALL_STATUS_META[r.status]} /> },
    {
      id: "outcome",
      header: "Outcome",
      hideBelow: "sm",
      cell: (r) => (r.status === "connected" ? <StatusBadge meta={OUTCOME_META[r.outcome]} /> : <span className="text-muted-foreground">—</span>),
    },
    ...(isAdmin
      ? [{ id: "talk", header: "Talk time", align: "right", hideBelow: "md", sortValue: (r) => r.durationSec, cell: (r) => fmtDuration(r.durationSec) } satisfies Column<CallRecord>]
      : []),
    {
      id: "when",
      header: "When",
      align: "right",
      sortValue: (r) => r.initiatedAt,
      cell: (r) => <span className="text-muted-foreground">{fmtRelative(r.initiatedAt)}</span>,
    },
  ];

  // Billable minutes from the campaign's own calls once they load. Until then (or if they can't be
  // read), the server total is a close approximation; it rounds once overall, not per call.
  const exactMinutes = !calls.loading && !calls.error;
  const minutes = exactMinutes ? callMinutes : billableMinutes(c.stats?.totalDurationSec);
  const minutesKpi: Kpi = {
    label: "Call minutes",
    value: exactMinutes ? (
      fmtNumber(minutes)
    ) : (
      <>
        <span aria-hidden>~</span>
        <span className="sr-only">About </span>
        {fmtNumber(minutes)}
      </>
    ),
    caption: (
      <>
        <span aria-hidden>≈ </span>
        <span className="sr-only">Estimated cost </span>
        {fmtInr(estimateCostInr(minutes))} at {fmtInr(CALL_RATE_INR_PER_MIN)}/min
      </>
    ),
  };

  const actions = isManager && (
    <>
      {c.sarvam?.campaignId && !["draft"].includes(c.status) && (
        <Button variant="ghost" size="sm" onClick={() => void sync()} disabled={!!busy}>
          {busy === "sync" ? <LoaderCircle aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
          Refresh
        </Button>
      )}
      {["draft", "scheduled", "paused"].includes(c.status) && (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/campaigns/${c.id}/edit`}>
            <Pencil aria-hidden /> Edit
          </Link>
        </Button>
      )}
      {c.status === "draft" && (
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="sm" className="text-destructive-ink">
              <Trash2 aria-hidden /> Delete
            </Button>
          }
          title="Delete this draft?"
          description="The draft is removed. Nothing was sent to Sarvam."
          confirmLabel="Delete draft"
          destructive
          onConfirm={async () => {
            await api(`${apiBase}/campaigns/${c.id}`, { method: "DELETE" });
            toast.success("Draft deleted.");
            router.push("/campaigns");
          }}
        />
      )}
      {c.status === "running" && (
        <Button variant="outline" size="sm" onClick={() => void act("pause", "Campaign paused.").catch(() => {})} disabled={!!busy}>
          {busy === "pause" ? <LoaderCircle aria-hidden className="animate-spin" /> : <CirclePause aria-hidden />}
          Pause
        </Button>
      )}
      {c.status === "paused" && (
        <Button size="sm" onClick={() => void act("resume", "Campaign resumed.").catch(() => {})} disabled={!!busy}>
          {busy === "resume" ? <LoaderCircle aria-hidden className="animate-spin" /> : <CirclePlay aria-hidden />}
          Resume
        </Button>
      )}
      {["launching", "scheduled", "running", "paused"].includes(c.status) && (
        <ConfirmDialog
          trigger={
            <Button variant="outline" size="sm" className="text-destructive-ink" disabled={!!busy}>
              <Square aria-hidden /> Stop
            </Button>
          }
          title="Stop this campaign?"
          description={
            <>
              <p>Sarvam cancels the campaign and places no further calls. A stopped campaign can&apos;t be restarted; you&apos;d create a new one.</p>
              <p>Results already reported stay in Call history and Leads.</p>
            </>
          }
          confirmLabel="Stop campaign"
          destructive
          onConfirm={() => act("stop", "Campaign stopped.")}
        />
      )}
      {c.status === "draft" && (
        <Button
          size="sm"
          onClick={() => {
            setResume(false);
            setLaunchOpen(true);
          }}
        >
          <Rocket aria-hidden /> Launch
        </Button>
      )}
      {launchIncomplete && (
        <Button
          size="sm"
          onClick={() => {
            setResume(true);
            setLaunchOpen(true);
          }}
        >
          <UploadCloud aria-hidden /> Continue upload
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/campaigns", label: "Campaigns" }}
        title={c.name}
        meta={
          <>
            <StatusBadge meta={CAMPAIGN_STATUS_META[c.status]} />
            {c.demo && <DemoBadge />}
            {c.sarvam?.lastSyncedAt && <span className="text-xs text-muted-foreground">Synced {fmtRelative(c.sarvam.lastSyncedAt)}</span>}
          </>
        }
        description={c.description}
        actions={actions}
      />

      {c.status === "failed" && c.sarvam?.lastError && (
        <Notice tone="danger">
          <p className="font-medium">The launch failed</p>
          <p className="text-muted-foreground">{c.sarvam.lastError}</p>
          {c.sarvam.campaignId && <p className="text-muted-foreground">The Sarvam campaign was cancelled so nothing dials unexpectedly.</p>}
        </Notice>
      )}
      {c.status === "draft" && c.sarvam?.lastError && (
        <Notice tone="warning">
          <p className="font-medium">The last launch attempt didn&apos;t go through</p>
          <p className="text-muted-foreground">{c.sarvam.lastError}</p>
        </Notice>
      )}

      {c.launch && (launchIncomplete || c.status === "launching") && (
        <Panel title="Uploading guests to Sarvam" description={`Calling starts ${fmtDateTime(c.launch.startsAt)} IST.`}>
          <div className="space-y-2">
            <Progress
              value={c.launch.queued ? ((c.launch.uploaded + c.launch.skipped) / c.launch.queued) * 100 : 0}
              aria-label="Upload progress"
            />
            <p className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              <span>
                {c.launch.nextBatch} of {c.launch.totalBatches} {pluralize(c.launch.totalBatches, "batch", "batches")} uploaded
              </span>
              <span>
                {fmtNumber(c.launch.uploaded)} queued{c.launch.skipped ? ` · ${fmtNumber(c.launch.skipped)} skipped` : ""}
              </span>
            </p>
            {c.launch.lastError && <p className="text-xs text-destructive-ink">Last attempt: {c.launch.lastError}</p>}
            <p className="text-xs text-muted-foreground">
              Guests not yet uploaded won&apos;t be called. Continue the upload, or stop the campaign to cancel it in Sarvam.
            </p>
          </div>
        </Panel>
      )}

      {exclusions.length > 0 && (
        <Notice tone="warning" icon={ShieldAlert}>
          <p className="font-medium">
            {pluralize(exclusions.length, "guest")} opted out after being queued in this campaign
          </p>
          <p className="text-muted-foreground">
            Sarvam&apos;s API can&apos;t remove a number from a running campaign. Download the list and add it to this campaign as an
            exclusion cohort in the Sarvam dashboard, then mark it handled here.
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground tabular-nums">
            {exclusions.slice(0, 8).map((e) => (
              <li key={e.key}>
                {e.phoneMasked} · {SUPPRESSION_REASON_LABELS[e.reason]} · {fmtRelative(e.at)}
              </li>
            ))}
            {exclusions.length > 8 && <li>and {exclusions.length - 8} more</li>}
          </ul>
          {isManager && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => void downloadExclusions().catch((e) => toast.error(errorMessage(e)))}>
                <Download aria-hidden /> Download numbers
              </Button>
              <ConfirmDialog
                trigger={<Button size="sm">Mark as handled</Button>}
                title="Confirm they're excluded in Sarvam"
                description="Only mark this once the numbers are in an exclusion cohort for this campaign in the Sarvam dashboard. The app keeps them suppressed either way."
                confirmLabel="They're excluded"
                onConfirm={() => act("clear_exclusions", "Marked as handled.")}
              />
            </div>
          )}
        </Notice>
      )}

      {c.status !== "draft" && (
        <KpiStrip
          className={isAdmin ? undefined : FIVE_TILE_STRIP}
          items={[
            { label: "Guests queued", value: fmtNumber(p.queued), caption: c.stats?.contactsExcluded ? `${fmtNumber(c.stats.contactsExcluded)} excluded` : undefined },
            {
              label: "Guests dialled",
              value: p.dialled === null ? "—" : fmtNumber(p.dialled),
              caption: `${p.dialledPct !== null ? `${Math.round(p.dialledPct)}% of queue · ` : ""}${pluralize(p.attempts, "call")} incl. retries`,
            },
            { label: "Connected", value: fmtNumber(p.connected), caption: p.attempts ? `${fmtPercent(p.connected, p.attempts)} connect rate` : undefined },
            { label: "Interested", value: fmtNumber(p.interested), caption: `${fmtNumber(p.callbacks)} asked for a callback`, emphasis: true },
            { label: "Opted out", value: fmtNumber(p.optOuts), caption: "added to suppression list" },
            ...(isAdmin ? [minutesKpi] : []),
          ]}
        />
      )}

      {c.status === "draft" && (
        <Panel title="Ready to launch?">
          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
            <div>
              <p className="font-heading text-3xl tabular-nums">{contacts.loading ? "…" : fmtNumber(audience.included.length)}</p>
              <p className="text-xs text-muted-foreground">eligible guests</p>
            </div>
            {blockers.length ? (
              <ul className="space-y-1 text-sm text-muted-foreground">
                {blockers.map((b, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                    {b}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">All launch checks pass. Launching creates the campaign in Sarvam and uploads the guests.</p>
            )}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel
          flush
          title="Calls"
          description={c.status === "draft" ? "Calls appear here after launch." : "Reported by Sarvam when each call ends."}
          actions={
            sortedCalls.length > 0 && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/calls?campaign=${c.id}`}>All calls</Link>
              </Button>
            )
          }
        >
          <DataTable
            caption={`Calls for ${c.name}`}
            rows={sortedCalls}
            columns={callColumns}
            getRowId={(r) => r.id}
            rowHref={(r) => `/calls/${r.id}`}
            loading={calls.loading}
            pageSize={10}
            empty={<EmptyState compact icon={PhoneCall} title="No calls yet" />}
          />
        </Panel>

        <div className="space-y-6">
          <Panel title="Setup">
            <DetailList
              columns={1}
              items={[
                {
                  label: "AI agent",
                  // The agent pages are admin-only, so others see the name without a link.
                  value: !agent.data ? (
                    "Configuration removed"
                  ) : isAdmin ? (
                    <Link className="underline-offset-4 hover:underline" href={`/agents/${agent.data.id}`}>
                      {agent.data.label} · {agent.data.agentName}
                    </Link>
                  ) : (
                    `${agent.data.label} · ${agent.data.agentName}`
                  ),
                },
                {
                  label: "Guests",
                  value:
                    c.contactSelection.mode === "all_eligible"
                      ? "All eligible guests"
                      : c.contactSelection.mode === "selected"
                        ? `${fmtNumber(Object.keys(c.contactSelection.contactIds ?? {}).length)} hand-picked`
                        : [
                            c.contactSelection.sources?.map((s) => CONTACT_SOURCE_LABELS[s]).join(", "),
                            c.contactSelection.languages?.join(", "),
                          ]
                            .filter(Boolean)
                            .join(" · "),
                },
                { label: "Call language", value: c.language === "contact_preference" ? "Guest's preferred language" : c.language },
                { label: "Runs", value: `${fmtDateTime(c.schedule.startAt)} – ${fmtDateTime(c.schedule.endAt)}` },
                {
                  label: "Calling hours",
                  value: `${c.schedule.allowedStartTime}–${c.schedule.allowedEndTime} IST · ${c.schedule.allowedDays.map((d) => d.slice(0, 3)).join(", ")}`,
                },
                {
                  label: "Pacing",
                  value: `${c.attemptsPerSecond}/s · ${pluralize(c.maxRetries, "retry", "retries")} every ${c.retryIntervalMinutes} min`,
                },
                {
                  label: "Sarvam campaign",
                  value: c.sarvam?.campaignId ? <code className="font-mono text-xs break-all">{c.sarvam.campaignId}</code> : undefined,
                  hidden: !c.sarvam?.campaignId,
                },
              ]}
            />
          </Panel>

          <Panel title="History">
            <ol className="relative space-y-4 border-l pl-4">
              {history.map((h) => (
                <li key={h.id} className="relative">
                  <span aria-hidden className="absolute top-1.5 -left-[1.3125rem] size-2 rounded-full border-2 border-card bg-muted-foreground" />
                  <p className="text-sm">
                    <span className="font-medium">{HISTORY_LABELS[h.action] ?? h.action}</span>
                    <span className="text-muted-foreground"> · {nameFor(h.by)}</span>
                  </p>
                  {h.note && <p className="text-xs text-muted-foreground">{h.note}</p>}
                  <p className="text-xs text-muted-foreground tabular-nums">{fmtDateTime(h.at)}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {hotelId && (
        <LaunchDialog
          open={launchOpen}
          onOpenChange={setLaunchOpen}
          apiBase={apiBase}
          campaignId={c.id}
          resume={resume}
          eligibleCount={audience.included.length}
          blockers={blockers}
        />
      )}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy aria-label="Loading campaign">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-5 w-40" />
      </div>
      <Skeleton className="h-28 w-full" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    </div>
  );
}
