"use client";

import { Check, CircleCheck, CircleX, Copy, LoaderCircle, PlugZap, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useIntegrationStatus, type IntegrationStatus } from "@/hooks/use-integration-status";
import { api, errorMessage } from "@/lib/api-client";
import { settingsPatchSchema } from "@/lib/domain/schemas";
import type { HotelSettings, WebhookEventRecord } from "@/lib/domain/types";
import { fmtDateTime, fmtRelative } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { useSettingsSave } from "../general-settings";

interface TestResult {
  reachable: boolean;
  authenticated: boolean;
  campaignsInWorkspace?: number;
  error?: string;
  status?: number;
  latencyMs: number;
}

type EventRow = WebhookEventRecord & { id: string };

export function IntegrationSettings() {
  const { can } = useHotel();
  const admin = can("admin");
  const { data: readiness, error: loadError } = useIntegrationStatus();

  return (
    <div className="space-y-6">
      {loadError && <Notice tone="danger">{loadError}</Notice>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SarvamPanel readiness={readiness} admin={admin} />
        <VobizPanel admin={admin} />
      </div>
      <WebhooksPanel readiness={readiness} admin={admin} />
    </div>
  );
}

function Flag({ ok, label, hint }: { ok: boolean; label: string; hint?: string }) {
  return (
    <li className="flex items-start gap-2.5 py-2">
      {ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" /> : <CircleX aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive-ink" />}
      <span className="min-w-0">
        <span className="block text-sm">
          {label}
          <span className="sr-only">{ok ? ": set" : ": missing"}</span>
        </span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </li>
  );
}

function SarvamPanel({ readiness: r, admin }: { readiness: IntegrationStatus | null; admin: boolean }) {
  const { apiBase } = useHotel();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);

  return (
    <Panel
      title="Sarvam"
      description="Credentials live only in the hosting environment's variables (Render). This page shows whether each is present, never the values."
      actions={
        admin && (
          <Button
            variant="outline"
            size="sm"
            disabled={testing || !r?.sarvamConfigured}
            aria-busy={testing}
            onClick={async () => {
              setTesting(true);
              setResult(null);
              try {
                setResult(await api<TestResult>(`${apiBase}/integrations`, { method: "POST" }));
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setTesting(false);
              }
            }}
          >
            {testing ? <LoaderCircle aria-hidden className="animate-spin" /> : <PlugZap aria-hidden />}
            Test connection
          </Button>
        )
      }
    >
      {!r ? (
        <div className="space-y-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-6 w-3/5" />
        </div>
      ) : (
        <>
          <ul className="divide-y">
            <Flag ok={r.sarvamApiKey} label="API key" hint="SARVAM_API_KEY" />
            <Flag ok={r.sarvamOrgId && r.sarvamWorkspaceId} label="Organisation and workspace" hint="SARVAM_ORG_ID, SARVAM_WORKSPACE_ID" />
            <Flag ok={r.sarvamWebhookId} label="Campaign webhook ID" hint="SARVAM_WEBHOOK_ID — the webhook you register in Sarvam for campaign results" />
            <Flag ok={r.sarvamWebhookSecret} label="Webhook signing secret" hint="SARVAM_WEBHOOK_SIGNING_SECRET — used to verify every result Sarvam sends" />
            <Flag ok={!!r.appBaseUrl?.startsWith("https://")} label="Public HTTPS address" hint={r.appBaseUrl ? `APP_BASE_URL = ${r.appBaseUrl}` : "APP_BASE_URL — your site's public address (set automatically on Render)"} />
            <Flag ok={r.callingEnabled} label="Outbound calling switched on" hint="OUTBOUND_CALLING_ENABLED — set to true only after the compliance checklist is verified" />
          </ul>
          {result && (
            <div role="status" className={cn("mt-4 rounded-md px-3 py-2.5 text-sm", result.authenticated ? "bg-success/8" : "bg-destructive/8")}>
              {result.authenticated ? (
                <p className="flex gap-2">
                  <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" />
                  Connected in {result.latencyMs} ms. The workspace has {result.campaignsInWorkspace ?? 0} campaign{result.campaignsInWorkspace === 1 ? "" : "s"}.
                </p>
              ) : (
                <p className="flex gap-2 text-destructive-ink">
                  <CircleX aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {result.reachable ? `Sarvam rejected the credentials (${result.status}).` : "Couldn't reach Sarvam."} {result.error}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

const VOBIZ_STATUS: Record<NonNullable<NonNullable<HotelSettings["vobiz"]>["status"]>, string> = {
  not_configured: "Not set up yet",
  configured_in_sarvam: "Connected in Sarvam",
  verified: "Verified with a test call",
};

function VobizPanel({ admin }: { admin: boolean }) {
  const { settings } = useHotel();
  return <VobizForm key={settings?.updatedAt ?? 0} admin={admin} />;
}

function VobizForm({ admin }: { admin: boolean }) {
  const { settings } = useHotel();
  const v = settings?.vobiz;
  const [phone, setPhone] = useState(v?.phoneNumber ? formatPhone(v.phoneNumber) : "");
  const [label, setLabel] = useState(v?.connectionLabel ?? "");
  const [status, setStatus] = useState(v?.status ?? "not_configured");
  const [notes, setNotes] = useState(v?.notes ?? "");
  const [error, setError] = useState<string>();
  const { save, saving } = useSettingsSave();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const vobiz = { phoneNumber: phone, connectionLabel: label, status, notes };
    const parsed = settingsPatchSchema.safeParse({ vobiz });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    await save({ vobiz }, "Vobiz details saved.");
  }

  return (
    <Panel
      title="Vobiz number"
      description="Your Vobiz number is connected to Sarvam as a telephony connection in the Sarvam dashboard. Record it here so the team knows which number guests see."
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <fieldset disabled={!admin || saving} className="grid gap-4 sm:grid-cols-2">
          <FormField label="Calling number" htmlFor="vobiz-phone" optional error={error}>
            <Input {...fieldAria("vobiz-phone", error)} value={phone} onChange={(e) => (setPhone(e.target.value), setError(undefined))} inputMode="tel" placeholder="+91 …" />
          </FormField>
          <FormField label="Status" htmlFor="vobiz-status">
            <Select value={status} onValueChange={(s) => setStatus(s as typeof status)} disabled={!admin}>
              <SelectTrigger id="vobiz-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(VOBIZ_STATUS).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Connection name in Sarvam" htmlFor="vobiz-label" optional className="sm:col-span-2">
            <Input id="vobiz-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} />
          </FormField>
          <FormField label="Notes" htmlFor="vobiz-notes" optional className="sm:col-span-2" description="Number series (140/160), DLT header, Vobiz account contact.">
            <Textarea {...fieldAria("vobiz-notes", undefined, true)} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} />
          </FormField>
        </fieldset>
        {v?.verifiedAt && <p className="text-xs text-muted-foreground">Marked verified {fmtRelative(v.verifiedAt)}.</p>}
        {admin && (
          <div className="flex justify-end">
            <Button type="submit" variant="outline" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              Save Vobiz details
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs" title={value}>
          {value}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => toast.error("Couldn't copy."));
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

const EVENT_STATUS = {
  processed: { label: "Processed", tone: "success", icon: CircleCheck },
  processing: { label: "Processing", tone: "info", icon: LoaderCircle, spin: true },
  failed: { label: "Failed", tone: "danger", icon: CircleX },
  ignored: { label: "Ignored", tone: "neutral", icon: Check },
} as const;

function WebhooksPanel({ readiness, admin }: { readiness: IntegrationStatus | null; admin: boolean }) {
  const { apiBase, hotelId } = useHotel();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);

  const fetchEvents = useCallback(() => api<EventRow[]>(`${apiBase}/webhook-events`), [apiBase]);

  // First load: state is set only when the request settles, never synchronously in the effect.
  useEffect(() => {
    if (!admin || !hotelId) return;
    let active = true;
    fetchEvents().then(
      (rows) => active && (setEvents(rows), setError(undefined)),
      (e) => active && setError(errorMessage(e)),
    );
    return () => {
      active = false;
    };
  }, [admin, hotelId, fetchEvents]);

  async function refresh() {
    setRefreshing(true);
    try {
      setEvents(await fetchEvents());
      setError(undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }

  const columns: Column<EventRow>[] = [
    { id: "when", header: "Received", sortValue: (e) => e.receivedAt, cell: (e) => <span title={fmtDateTime(e.receivedAt)}>{fmtRelative(e.receivedAt)}</span> },
    { id: "kind", header: "Type", cell: (e) => (e.kind === "campaign_attempt" ? "Campaign call" : "Test call") },
    { id: "status", header: "Result", cell: (e) => <StatusBadge meta={EVENT_STATUS[e.status]} /> },
    { id: "attempts", header: "Deliveries", align: "right", hideBelow: "sm", cell: (e) => e.attempts },
    { id: "error", header: "Detail", hideBelow: "md", cell: (e) => <span className="text-xs text-muted-foreground">{e.error ?? "—"}</span> },
  ];

  return (
    <Panel
      flush
      title="Webhooks"
      description="Sarvam sends each call's result to these addresses. Register the campaign address as a webhook in Sarvam; the test-call address is passed automatically."
      actions={
        admin && (
          <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={refreshing} aria-busy={refreshing}>
            <RefreshCw aria-hidden className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-4 border-b px-4 py-4 sm:px-5 md:grid-cols-2">
        {readiness?.webhookUrls ? (
          <>
            <CopyField label="Campaign results" value={readiness.webhookUrls.campaign} />
            <CopyField label="Test call results" value={readiness.webhookUrls.outbound} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground md:col-span-2">Set APP_BASE_URL to your site&apos;s public address to see the webhook URLs.</p>
        )}
      </div>
      {!admin ? (
        <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">Only admins can see delivery history.</p>
      ) : error ? (
        <div className="p-4 sm:p-5">
          <Notice tone="danger">{error}</Notice>
        </div>
      ) : (
        <DataTable
          caption="Recent webhook deliveries"
          rows={events ?? []}
          columns={columns}
          getRowId={(e) => e.id}
          loading={events === null}
          pageSize={10}
          empty={<EmptyState compact title="No deliveries yet" description="Results appear here as calls end." />}
        />
      )}
    </Panel>
  );
}
