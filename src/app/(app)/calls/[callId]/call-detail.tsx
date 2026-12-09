"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AudioLines, LoaderCircle, MessageSquareText, RefreshCw, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { KpiStrip, type Kpi } from "@/components/app/kpi-strip";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { DetailList, Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Transcript, type TranscriptSegment } from "@/components/ui/transcript";
import { useRtdbValue } from "@/hooks/use-rtdb";
import { api, apiBlob, errorMessage } from "@/lib/api-client";
import { CALL_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import { CALL_STATUSES, CALL_STATUS_LABELS, type CallRecord, type CallStatus, type Campaign } from "@/lib/domain/types";
import type { AgentConfiguration, BookingRequirements } from "@/lib/domain/types";
import { fmtDate, fmtDateTime, fmtDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CallLeadPanel } from "./call-lead-panel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const REQUIREMENT_LABELS: [keyof BookingRequirements, string][] = [
  ["checkInDate", "Check-in"],
  ["checkOutDate", "Check-out"],
  ["adults", "Adults"],
  ["children", "Children"],
  ["rooms", "Rooms"],
  ["roomPreference", "Room preference"],
  ["budgetPerNight", "Budget per night"],
  ["purposeOfVisit", "Purpose of visit"],
  ["specialRequirements", "Special requirements"],
  ["preferredLanguage", "Preferred language"],
  ["callbackTime", "Best time to call back"],
  ["customerComments", "Guest's comments"],
];

const EXTRACTION_NOTE: Record<NonNullable<CallRecord["extractionSource"]>, string> = {
  sarvam_output_variables: "Extracted by the Sarvam agent at the end of the call. Confirm details with the guest before booking.",
  heuristic: "Estimated from the transcript because the agent returned no structured details. Check against the transcript.",
  none: "No booking details were captured on this call.",
};

export function CallDetail() {
  const { callId } = useParams<{ callId: string }>();
  const { hotelId, apiBase, settings, can } = useHotel();
  const call = useRtdbValue<CallRecord>(hotelId ? `calls/${hotelId}/${callId}` : null);
  const c = call.data;
  const campaign = useRtdbValue<Pick<Campaign, "name">>(hotelId && c?.campaignId ? `campaigns/${hotelId}/${c.campaignId}` : null);
  const agentName = useAgentName(hotelId, c);
  const [refreshing, setRefreshing] = useState(false);

  const segments = useMemo<TranscriptSegment[]>(
    () => (c?.transcript ?? []).map((t, i) => ({ id: String(i), role: t.role === "agent" ? "assistant" : "user", text: t.text })),
    [c?.transcript],
  );

  if (call.loading) {
    return (
      <div className="space-y-4" aria-busy aria-label="Loading call">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (!c) {
    return (
      <EmptyState
        title="Call not found"
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/calls">Back to call history</Link>
          </Button>
        }
      />
    );
  }
  // c is guaranteed non-null after the early return above
  const callRecord = c;

  const manager = can("manager");
  const guestName = callRecord.contactName ?? (callRecord.source === "test" ? "Test call" : callRecord.phoneMasked);
  const extracted = (callRecord.extracted ?? {}) as Record<string, string | number | undefined>;
  const captured = REQUIREMENT_LABELS.filter(([k]) => extracted[k] !== undefined && extracted[k] !== "");
  // A lead can be created only from a conversation with a known guest (their number comes from the guest record).
  const showLead = !!callRecord.leadId || (callRecord.status === "connected" && !!callRecord.contactId);
  const kpis: Kpi[] = [
    // Minutes are admin-only; everyone else sees counts, never talk time.
    ...(can("admin") ? [{ label: "Talk time", value: fmtDuration(callRecord.durationSec) }] : []),
    { label: "Started", value: callRecord.startedAt ? fmtDateTime(callRecord.startedAt) : "—", caption: callRecord.startedAt ? undefined : `requested ${fmtDateTime(callRecord.initiatedAt)}` },
    { label: "Language", value: callRecord.language ?? "—" },
    { label: "Attempt", value: callRecord.retryAttempt ? `Retry ${callRecord.retryAttempt}` : "First", caption: callRecord.campaignId ? (campaign.data?.name ?? "Campaign") : "Test call" },
  ];

  const [changingStatus, setChangingStatus] = useState<string | null>(null);

  async function refresh() {
    setRefreshing(true);
    try {
      await api(`${apiBase}/calls/${callId}/refresh`, { method: "POST" });
      toast.success("Fetched the latest from Sarvam.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }

  async function changeStatus(newStatus: CallStatus) {
    if (newStatus === callRecord.status) return;
    setChangingStatus(newStatus);
    try {
      await api(`${apiBase}/calls/${callId}/status`, {
        method: "PATCH",
        body: { status: newStatus },
      });
      toast.success(`Status updated to ${CALL_STATUS_LABELS[newStatus]}.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setChangingStatus(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/calls", label: "Call history" }}
        title={guestName}
        meta={
          <>
            <StatusBadge meta={CALL_STATUS_META[callRecord.status]} />
            {callRecord.status === "connected" && <StatusBadge meta={OUTCOME_META[callRecord.outcome]} />}
            {callRecord.demo && <DemoBadge />}
            <span className="text-xs text-muted-foreground tabular-nums">{callRecord.phoneMasked}</span>
          </>
        }
        actions={
          <>
            {manager && !callRecord.demo && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={changingStatus !== null}>
                    {changingStatus ? (
                      <>
                        <RotateCcw aria-hidden className="animate-spin" />
                        Changing…
                      </>
                    ) : (
                      <>
                        <MessageSquareText aria-hidden className="size-4" />
                        Change status
                      </>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {CALL_STATUSES.map((s) => (
                    <DropdownMenuItem
                      key={s}
                      className={cn(
                        s === callRecord.status ? "bg-muted font-medium" : "",
                        changingStatus === s && "opacity-50",
                      )}
                      disabled={s === callRecord.status || changingStatus !== null}
                      onSelect={() => void changeStatus(s)}
                      inset
                    >
                      <div className="flex items-center gap-2">
                        <StatusBadge meta={CALL_STATUS_META[s]} />
                        <span className="text-sm">{CALL_STATUS_LABELS[s]}</span>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {manager &&
            !callRecord.demo &&
            (callRecord.sarvam.interactionId || callRecord.status === "dialing") && (
              <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={refreshing}>
                {refreshing ? <LoaderCircle aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
                Fetch from Sarvam
              </Button>
            )}
          </>
        }
      />

      {callRecord.status === "dialing" && (
        <Notice tone="info">
          Sarvam hasn&apos;t reported this call yet. The result, transcript and booking details appear here automatically when the call
          ends.
        </Notice>
      )}
      {callRecord.outcome === "unknown" && callRecord.status === "connected" && (
        <Notice tone="warning">The agent didn&apos;t return a clear outcome for this call. Read the transcript and update the lead if needed.</Notice>
      )}
      {callRecord.sarvam.failureReason && callRecord.status !== "connected" && (
        <Notice tone="warning">Sarvam reported: {callRecord.sarvam.failureReason}</Notice>
      )}

      <KpiStrip items={kpis} />

      {/* Phones: lead status first, then the transcript. Wide screens: transcript left, lead status top right. */}
      <div className={cn("grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]", showLead && "xl:grid-rows-[auto_1fr]")}>
        {showLead && (
          <div className="xl:col-start-2 xl:row-start-1">
            <CallLeadPanel call={callRecord} />
          </div>
        )}
        <Panel
          className={cn(showLead && "xl:col-start-1 xl:row-span-2 xl:row-start-1")}
          flush
          title={
            <span className="inline-flex items-center gap-2">
              <MessageSquareText aria-hidden className="size-4 text-muted-foreground" /> Transcript
            </span>
          }
          description="As delivered by Sarvam after the call. Lines have no timings."
          bodyClassName="flex max-h-[min(70dvh,44rem)] min-h-64 flex-col"
        >
          <Transcript
            segments={segments}
            showTimestamps={false}
            layout="stacked"
            userLabel={callRecord.contactName ?? "Guest"}
            assistantLabel={agentName ?? "AI assistant"}
            announce={false}
            label={`Transcript of the call with ${guestName}`}
            empty={
              <p className="max-w-64 text-sm text-pretty text-muted-foreground">
                {callRecord.status === "connected" ? "Sarvam didn't include a transcript for this call." : "No conversation took place on this call."}
              </p>
            }
          />
        </Panel>

        <div className={cn("space-y-6", showLead && "xl:col-start-2 xl:row-start-2")}>
          <Panel title="Booking details" description={EXTRACTION_NOTE[callRecord.extractionSource ?? "none"]}>
            {captured.length ? (
              <DetailList
                columns={1}
                items={captured.map(([k, label]) => ({
                  label,
                  value: k === "checkInDate" || k === "checkOutDate" ? fmtDate(String(extracted[k])) : String(extracted[k]),
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Nothing captured.</p>
            )}
            {callRecord.leadId && (
              <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                This call has a lead. Bookings are confirmed by your team on the lead, never by the AI.
              </p>
            )}
          </Panel>

          <RecordingPanel
            enabled={!!settings?.recording?.accessEnabled}
            manager={manager}
            available={!!callRecord.sarvam.appId && !!callRecord.sarvam.interactionId && !callRecord.demo}
            url={`${apiBase}/calls/${callId}/recording`}
          />

          <Panel title="Sarvam reference">
            <DetailList
              columns={1}
              items={[
                { label: "Interaction", value: callRecord.sarvam.interactionId && <code className="font-mono text-xs break-all">{callRecord.sarvam.interactionId}</code> },
                { label: "Attempt", value: callRecord.sarvam.attemptId && <code className="font-mono text-xs break-all">{callRecord.sarvam.attemptId}</code> },
                { label: "Agent version", value: callRecord.sarvam.appVersion ? `v${callRecord.sarvam.appVersion}` : undefined },
                { label: "Calling number", value: callRecord.sarvam.agentPhoneNumber },
                { label: "Completion", value: callRecord.sarvam.completionStatus },
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}

function useAgentName(hotelId: string | null, call: CallRecord | null): string | undefined {
  const campaign = useRtdbValue<Pick<Campaign, "agentConfigId">>(hotelId && call?.campaignId ? `campaigns/${hotelId}/${call.campaignId}` : null);
  const agent = useRtdbValue<Pick<AgentConfiguration, "agentName">>(
    hotelId && campaign.data?.agentConfigId ? `agentConfigurations/${hotelId}/${campaign.data.agentConfigId}` : null,
  );
  return agent.data?.agentName;
}

function RecordingPanel({ enabled, manager, available, url }: { enabled: boolean; manager: boolean; available: boolean; url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (src) URL.revokeObjectURL(src);
  }, [src]);

  let body: React.ReactNode;
  if (!available) body = <p className="text-sm text-muted-foreground">No recording is available for this call.</p>;
  else if (!enabled) body = <p className="text-sm text-muted-foreground">Recording access is turned off. An admin can enable it in Settings.</p>;
  else if (!manager) body = <p className="text-sm text-muted-foreground">Only managers and admins can play recordings.</p>;
  else if (src) body = <audio controls src={src} className="w-full" aria-label="Call recording" />;
  else
    body = (
      <div className="space-y-2">
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            setError(null);
            try {
              setSrc(URL.createObjectURL(await apiBlob(url)));
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading ? <LoaderCircle aria-hidden className="animate-spin" /> : <AudioLines aria-hidden />}
          Load recording
        </Button>
        <p className="text-xs text-muted-foreground">Streamed from Sarvam each time; this app doesn&apos;t store recordings. Each access is logged.</p>
        {error && (
          <p role="alert" className="text-xs text-destructive-ink">
            {error}
          </p>
        )}
      </div>
    );

  return <Panel title="Recording">{body}</Panel>;
}
