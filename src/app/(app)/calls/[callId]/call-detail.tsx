"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { get, ref } from "firebase/database";
import { AudioLines, LoaderCircle, MessageSquareText, Plus, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { KpiStrip } from "@/components/app/kpi-strip";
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
import type { AgentConfiguration, BookingRequirements, CallRecord, Campaign, Lead } from "@/lib/domain/types";
import { firebase } from "@/lib/firebase/client";
import { fmtDate, fmtDateTime, fmtDuration } from "@/lib/format";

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
  const router = useRouter();
  const { hotelId, apiBase, settings, can } = useHotel();
  const call = useRtdbValue<CallRecord>(hotelId ? `calls/${hotelId}/${callId}` : null);
  const c = call.data;
  const campaign = useRtdbValue<Pick<Campaign, "name">>(hotelId && c?.campaignId ? `campaigns/${hotelId}/${c.campaignId}` : null);
  const lead = useRtdbValue<Pick<Lead, "status" | "id">>(hotelId && c?.leadId ? `leads/${hotelId}/${c.leadId}` : null);
  const agentName = useAgentName(hotelId, c);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);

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

  const manager = can("manager");
  const guestName = c.contactName ?? (c.source === "test" ? "Test call" : c.phoneMasked);
  const extracted = c.extracted ?? {};
  const captured = REQUIREMENT_LABELS.filter(([k]) => extracted[k] !== undefined && extracted[k] !== "");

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

  async function createLead() {
    if (!c?.contactId) return;
    setCreatingLead(true);
    try {
      const phone = (await get(ref(firebase().db, `contacts/${hotelId}/${c.contactId}/phone`))).val() as string | null;
      if (!phone) throw new Error("The guest's contact record no longer exists, so their number isn't available.");
      const created = await api<Lead>(`${apiBase}/leads`, {
        method: "POST",
        body: { customerName: c.contactName ?? "Guest", phone, contactId: c.contactId, status: "new", customerComments: extracted.customerComments },
      });
      toast.success("Lead created.");
      router.push(`/leads/${created.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setCreatingLead(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/calls", label: "Call history" }}
        title={guestName}
        meta={
          <>
            <StatusBadge meta={CALL_STATUS_META[c.status]} />
            {c.status === "connected" && <StatusBadge meta={OUTCOME_META[c.outcome]} />}
            {c.demo && <DemoBadge />}
            <span className="text-xs text-muted-foreground tabular-nums">{c.phoneMasked}</span>
          </>
        }
        actions={
          <>
            {manager && !c.demo && (c.sarvam.interactionId || c.status === "dialing") && (
              <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={refreshing}>
                {refreshing ? <LoaderCircle aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
                Fetch from Sarvam
              </Button>
            )}
            {c.leadId ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/leads/${c.leadId}`}>
                  <Sparkles aria-hidden /> View lead
                </Link>
              </Button>
            ) : (
              c.status === "connected" &&
              c.contactId && (
                <Button size="sm" variant="outline" onClick={() => void createLead()} disabled={creatingLead}>
                  {creatingLead ? <LoaderCircle aria-hidden className="animate-spin" /> : <Plus aria-hidden />}
                  Create lead
                </Button>
              )
            )}
          </>
        }
      />

      {c.status === "dialing" && (
        <Notice tone="info">
          Sarvam hasn&apos;t reported this call yet. The result, transcript and booking details appear here automatically when the call
          ends.
        </Notice>
      )}
      {c.outcome === "unknown" && c.status === "connected" && (
        <Notice tone="warning">The agent didn&apos;t return a clear outcome for this call. Read the transcript and update the lead if needed.</Notice>
      )}
      {c.sarvam.failureReason && c.status !== "connected" && (
        <Notice tone="warning">Sarvam reported: {c.sarvam.failureReason}</Notice>
      )}

      <KpiStrip
        items={[
          { label: "Talk time", value: fmtDuration(c.durationSec) },
          { label: "Started", value: c.startedAt ? fmtDateTime(c.startedAt) : "—", caption: c.startedAt ? undefined : `requested ${fmtDateTime(c.initiatedAt)}` },
          { label: "Language", value: c.language ?? "—" },
          { label: "Attempt", value: c.retryAttempt ? `Retry ${c.retryAttempt}` : "First", caption: c.campaignId ? (campaign.data?.name ?? "Campaign") : "Test call" },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel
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
            userLabel={c.contactName ?? "Guest"}
            assistantLabel={agentName ?? "AI assistant"}
            announce={false}
            label={`Transcript of the call with ${guestName}`}
            empty={
              <p className="max-w-64 text-sm text-pretty text-muted-foreground">
                {c.status === "connected" ? "Sarvam didn't include a transcript for this call." : "No conversation took place on this call."}
              </p>
            }
          />
        </Panel>

        <div className="space-y-6">
          <Panel title="Booking details" description={EXTRACTION_NOTE[c.extractionSource ?? "none"]}>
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
            {c.leadId && lead.data && (
              <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                A lead was created from this call. Bookings are confirmed by your team on the lead, never by the AI.
              </p>
            )}
          </Panel>

          <RecordingPanel
            enabled={!!settings?.recording?.accessEnabled}
            manager={manager}
            available={!!c.sarvam.appId && !!c.sarvam.interactionId && !c.demo}
            url={`${apiBase}/calls/${callId}/recording`}
          />

          <Panel title="Sarvam reference">
            <DetailList
              columns={1}
              items={[
                { label: "Interaction", value: c.sarvam.interactionId && <code className="font-mono text-xs break-all">{c.sarvam.interactionId}</code> },
                { label: "Attempt", value: c.sarvam.attemptId && <code className="font-mono text-xs break-all">{c.sarvam.attemptId}</code> },
                { label: "Agent version", value: c.sarvam.appVersion ? `v${c.sarvam.appVersion}` : undefined },
                { label: "Calling number", value: c.sarvam.agentPhoneNumber },
                { label: "Completion", value: c.sarvam.completionStatus },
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
