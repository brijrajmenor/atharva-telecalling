"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { LEGAL_CALLING_WINDOW } from "@/lib/compliance";
import { hotelSchema, settingsPatchSchema } from "@/lib/domain/schemas";
import { formatPhone } from "@/lib/phone";

/** Shared save helper for the settings PATCH endpoint (admins only). */
export function useSettingsSave() {
  const { apiBase } = useHotel();
  const [saving, setSaving] = useState(false);
  async function save(body: Record<string, unknown>, success: string): Promise<ApiError | null> {
    setSaving(true);
    try {
      await api(`${apiBase}/settings`, { method: "PATCH", body });
      toast.success(success);
      return null;
    } catch (e) {
      if (!(e instanceof ApiError && e.details?.fieldErrors)) toast.error(errorMessage(e));
      return e instanceof ApiError ? e : null;
    } finally {
      setSaving(false);
    }
  }
  return { save, saving };
}

export function GeneralSettings() {
  const { hotel, settings, can, loading } = useHotel();
  if (loading || !hotel) return null;
  const admin = can("admin");
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {!admin && <Notice tone="info" className="xl:col-span-2">Only admins can change settings.</Notice>}
      <PropertyPanel key={`p-${hotel.updatedAt}`} admin={admin} />
      <div className="space-y-6">
        <CallingHoursPanel key={`h-${settings?.updatedAt}`} admin={admin} />
        <RecordingPanel key={`r-${settings?.updatedAt}`} admin={admin} />
      </div>
    </div>
  );
}

function PropertyPanel({ admin }: { admin: boolean }) {
  const { hotel } = useHotel();
  const [name, setName] = useState(hotel?.name ?? "");
  const [city, setCity] = useState(hotel?.city ?? "");
  const [phone, setPhone] = useState(hotel?.contactPhone ? formatPhone(hotel.contactPhone) : "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const { save, saving } = useSettingsSave();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { name, city, contactPhone: phone, timezone: "Asia/Kolkata" };
    const parsed = hotelSchema.safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    const err = await save({ hotel: body }, "Property details saved.");
    if (err?.details?.fieldErrors) setErrors({ contactPhone: err.field("hotel") ?? err.message });
  }

  return (
    <Panel title="Property" description="Shown to your team. The AI agent uses the hotel name from its own configuration.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <fieldset disabled={!admin || saving} className="grid gap-4 sm:grid-cols-2">
          <FormField label="Hotel name" htmlFor="hotel-name" error={errors.name} className="sm:col-span-2">
            <Input {...fieldAria("hotel-name", errors.name)} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </FormField>
          <FormField label="City" htmlFor="hotel-city" optional>
            <Input id="hotel-city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
          </FormField>
          <FormField label="Reservations phone" htmlFor="hotel-phone" optional error={errors.contactPhone}>
            <Input {...fieldAria("hotel-phone", errors.contactPhone)} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </FormField>
          <FormField label="Time zone" htmlFor="hotel-tz" description="Schedules and calling hours are always in India time." className="sm:col-span-2">
            <Input id="hotel-tz" value="India Standard Time (Asia/Kolkata)" readOnly disabled aria-describedby="hotel-tz-help" />
          </FormField>
        </fieldset>
        {admin && (
          <div className="flex justify-end">
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              Save property
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}

function CallingHoursPanel({ admin }: { admin: boolean }) {
  const { settings } = useHotel();
  const [start, setStart] = useState(settings?.callingHours?.start ?? LEGAL_CALLING_WINDOW.start);
  const [end, setEnd] = useState(settings?.callingHours?.end ?? "20:00");
  const [error, setError] = useState<string>();
  const { save, saving } = useSettingsSave();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = settingsPatchSchema.safeParse({ callingHours: { start, end } });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    const err = await save({ callingHours: { start, end } }, "Calling hours saved.");
    if (err?.details?.fieldErrors) setError(err.message);
  }

  return (
    <Panel
      title="Calling hours"
      description={`The hotel's default window for new campaigns. TRAI allows commercial calls only between ${LEGAL_CALLING_WINDOW.start} and ${LEGAL_CALLING_WINDOW.end}; this app never schedules outside it.`}
    >
      <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-4">
        <FormField label="From" htmlFor="hours-start">
          <Input id="hours-start" type="time" value={start} min={LEGAL_CALLING_WINDOW.start} max={LEGAL_CALLING_WINDOW.end} onChange={(e) => (setStart(e.target.value), setError(undefined))} disabled={!admin} className="w-32" aria-invalid={!!error} />
        </FormField>
        <FormField label="Until" htmlFor="hours-end">
          <Input id="hours-end" type="time" value={end} min={LEGAL_CALLING_WINDOW.start} max={LEGAL_CALLING_WINDOW.end} onChange={(e) => (setEnd(e.target.value), setError(undefined))} disabled={!admin} className="w-32" aria-invalid={!!error} aria-describedby={error ? "hours-error" : undefined} />
        </FormField>
        {admin && (
          <Button type="submit" variant="outline" disabled={saving} aria-busy={saving}>
            {saving && <LoaderCircle aria-hidden className="animate-spin" />}
            Save hours
          </Button>
        )}
        {error && (
          <p id="hours-error" role="alert" className="w-full text-xs text-destructive-ink">
            {error}
          </p>
        )}
      </form>
    </Panel>
  );
}

function RecordingPanel({ admin }: { admin: boolean }) {
  const { settings } = useHotel();
  const [enabled, setEnabled] = useState(!!settings?.recording?.accessEnabled);
  const [note, setNote] = useState(settings?.recording?.retentionNote ?? "");
  const { save, saving } = useSettingsSave();
  const dirty = enabled !== !!settings?.recording?.accessEnabled || note !== (settings?.recording?.retentionNote ?? "");

  return (
    <Panel
      title="Call recordings"
      description="Sarvam records calls and keeps them under its own retention settings. This controls whether managers can play them here. Recordings are streamed from Sarvam on request and never stored by this app."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save({ recording: { accessEnabled: enabled, retentionNote: note } }, "Recording settings saved.");
        }}
        className="space-y-4"
      >
        <div className="flex items-start gap-3">
          <Switch id="rec-access" checked={enabled} onCheckedChange={setEnabled} disabled={!admin} aria-describedby="rec-access-help" />
          <div>
            <Label htmlFor="rec-access">Let managers play recordings</Label>
            <p id="rec-access-help" className="text-xs text-muted-foreground">
              Each playback is written to the server log with who listened and when. Guests must be told calls may be recorded.
            </p>
          </div>
        </div>
        <FormField label="Retention policy" htmlFor="rec-note" optional description="For your team's reference, e.g. “Deleted after 90 days in Sarvam.”">
          <Textarea {...fieldAria("rec-note", undefined, true)} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} disabled={!admin} />
        </FormField>
        {admin && dirty && (
          <div className="flex justify-end">
            <Button type="submit" variant="outline" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              Save recording settings
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}
