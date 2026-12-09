"use client";

import { CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { useIntegrationStatus } from "@/hooks/use-integration-status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/api-client";
import { COMPLIANCE_ITEMS, isComplianceComplete } from "@/lib/compliance";
import type { ComplianceChecklist } from "@/lib/domain/types";
import { fmtDateTime } from "@/lib/format";

type Key = (typeof COMPLIANCE_ITEMS)[number]["key"];

/**
 * Admin attestation required before any campaign can launch. The app can't verify DLT,
 * number series or NDNC itself, so a named admin confirms each item and the record says who and when.
 */
export function ComplianceSettings() {
  const { settings, can, apiBase } = useHotel();
  const saved = settings?.compliance;
  const complete = isComplianceComplete(saved);
  const admin = can("admin");
  const [checked, setChecked] = useState<Record<Key, boolean>>(() => fromSaved(saved));
  const [notes, setNotes] = useState(saved?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const integration = useIntegrationStatus();
  const callingEnabled = integration.data ? integration.data.callingEnabled : null;

  const allTicked = COMPLIANCE_ITEMS.every((i) => checked[i.key]);
  const dirty = COMPLIANCE_ITEMS.some((i) => checked[i.key] !== !!saved?.[i.key]) || notes !== (saved?.notes ?? "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`${apiBase}/settings/compliance`, { method: "PUT", body: { ...checked, notes } });
      toast.success(allTicked ? "Checklist verified. Campaigns can now launch." : "Checklist saved. Campaigns stay blocked until every item is confirmed.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel
        title="Before calling guests"
        description="Every item must be confirmed by an admin before a campaign can launch. This app can't check these for you; confirm each one with your team, Vobiz and Sarvam."
      >
        <form onSubmit={submit} className="space-y-5">
          <fieldset disabled={!admin || saving} className="space-y-1">
            <legend className="sr-only">Compliance checklist</legend>
            {COMPLIANCE_ITEMS.map((item) => (
              <label
                key={item.key}
                htmlFor={`cc-${item.key}`}
                className="flex cursor-pointer gap-3 rounded-md p-3 transition-colors hover:bg-muted/50 has-[:disabled]:cursor-default has-[:disabled]:hover:bg-transparent"
              >
                <Checkbox
                  id={`cc-${item.key}`}
                  checked={checked[item.key]}
                  onCheckedChange={(v) => setChecked((c) => ({ ...c, [item.key]: v === true }))}
                  aria-describedby={`cc-${item.key}-desc`}
                  className="mt-0.5"
                />
                <span className="space-y-1">
                  <span className="block text-sm font-medium">{item.title}</span>
                  <span id={`cc-${item.key}-desc`} className="block text-xs text-pretty text-muted-foreground">
                    {item.description}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <FormField label="Notes" htmlFor="cc-notes" optional description="e.g. DLT entity ID, the date Vobiz confirmed the number series, who handles NDNC scrubbing.">
            <Textarea id="cc-notes" aria-describedby="cc-notes-help" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} disabled={!admin} />
          </FormField>
          {admin ? (
            dirty && (
              <div className="flex items-center justify-end gap-3">
                {!allTicked && <p className="text-xs text-muted-foreground">Saving with items unticked keeps campaigns blocked.</p>}
                <Button type="submit" disabled={saving} aria-busy={saving}>
                  {saving ? <LoaderCircle aria-hidden className="animate-spin" /> : <ShieldCheck aria-hidden />}
                  {allTicked ? "Confirm checklist" : "Save progress"}
                </Button>
              </div>
            )
          ) : (
            <Notice tone="info">Only admins can confirm the checklist.</Notice>
          )}
        </form>
      </Panel>

      <div className="space-y-6">
        <Panel title="Status">
          {complete ? (
            <p className="flex gap-2.5 text-sm">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" />
              <span>
                Verified by {saved?.verifiedByName ?? "an admin"} on {fmtDateTime(saved?.verifiedAt)}.
              </span>
            </p>
          ) : (
            <p className="flex gap-2.5 text-sm">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-ink" />
              <span>
                Not verified. {COMPLIANCE_ITEMS.filter((i) => !saved?.[i.key]).length} of {COMPLIANCE_ITEMS.length} items still open, so campaigns can&apos;t launch.
              </span>
            </p>
          )}
          <div className="mt-4 border-t pt-4 text-sm">
            <p className="font-medium">Server calling switch</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {callingEnabled === null
                ? integration.error
                  ? `Couldn't check the server switch: ${integration.error}`
                  : "Checking…"
                : callingEnabled
                  ? "On. The server allows outbound calls (OUTBOUND_CALLING_ENABLED is true)."
                  : "Off. No calls can be placed until OUTBOUND_CALLING_ENABLED is set to true in the hosting environment, a deliberate second step after this checklist."}
            </p>
          </div>
        </Panel>
        <Panel title="Always enforced">
          <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground marker:text-border">
            <li>Calls only between 09:00 and 21:00 India time.</li>
            <li>Numbers on the do-not-call list are never called, even if imported again.</li>
            <li>Guests who opt out on a call are added to the do-not-call list automatically.</li>
            <li>Guests without recorded consent, and numbers marked as registered on NDNC, are left out of every campaign.</li>
            <li>The AI never confirms a booking; staff do, with a reservation reference.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function fromSaved(saved: ComplianceChecklist | undefined): Record<Key, boolean> {
  return Object.fromEntries(COMPLIANCE_ITEMS.map((i) => [i.key, !!saved?.[i.key]])) as Record<Key, boolean>;
}
