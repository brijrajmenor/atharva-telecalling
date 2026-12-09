"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarCheck, CalendarClock, Check, LoaderCircle, Pencil, Phone, ShieldCheck, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { DetailList, Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useMembers } from "@/hooks/use-members";
import { useNow } from "@/hooks/use-now";
import { useRtdbList, useRtdbValue } from "@/hooks/use-rtdb";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { fromIstInput, toIstInput } from "@/lib/datetime";
import { LEAD_STATUS_META } from "@/lib/domain/status";
import { leadUpdateSchema } from "@/lib/domain/schemas";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type BookingRequirements, type Campaign, type FollowUp, type Lead, type LeadStatus } from "@/lib/domain/types";
import { fmtDate, fmtDateTime, fmtRelative } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

const UNASSIGNED = "__unassigned";

export function LeadDetail() {
  const { leadId } = useParams<{ leadId: string }>();
  const { hotelId, member, can } = useHotel();
  const lead = useRtdbValue<Lead>(hotelId ? `leads/${hotelId}/${leadId}` : null);
  const l = lead.data;
  const campaign = useRtdbValue<Pick<Campaign, "name">>(hotelId && l?.campaignId ? `campaigns/${hotelId}/${l.campaignId}` : null);

  if (lead.loading) {
    return (
      <div className="space-y-4" aria-busy aria-label="Loading lead">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!l) {
    return (
      <EmptyState
        title="Lead not found"
        description="It may have been removed, or it belongs to another hotel."
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/leads">Back to leads</Link>
          </Button>
        }
      />
    );
  }

  // Staff may work only their own or unassigned leads (the API enforces the same rule).
  const readOnly = !can("manager") && !!l.assignedTo && l.assignedTo !== member?.uid;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/leads", label: "Leads" }}
        title={l.customerName}
        meta={
          <>
            <StatusBadge meta={LEAD_STATUS_META[l.status]} />
            {l.demo && <DemoBadge />}
            <span className="text-xs text-muted-foreground">
              {l.source === "ai_call" ? "From an AI call" : "Added by the team"} · created {fmtRelative(l.createdAt)}
            </span>
          </>
        }
        actions={
          <Button variant="outline" asChild>
            <a href={`tel:${l.phone}`}>
              <Phone aria-hidden /> <span className="tabular-nums">{formatPhone(l.phone)}</span>
            </a>
          </Button>
        }
      />

      {readOnly && <Notice tone="info">This lead is assigned to someone else. You can read it, but only they or a manager can change it.</Notice>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <RequirementsPanel lead={l} readOnly={readOnly} />
          <NotesPanel lead={l} readOnly={readOnly} />
        </div>
        <div className="space-y-6">
          <StatusPanel lead={l} readOnly={readOnly} />
          <FollowUpsPanel lead={l} readOnly={readOnly} />
          <Panel title="Where it came from">
            <DetailList
              columns={1}
              items={[
                { label: "Source", value: l.source === "ai_call" ? "AI call" : "Added by the team" },
                { label: "Campaign", value: l.campaignId && <Link className="underline-offset-4 hover:underline" href={`/campaigns/${l.campaignId}`}>{campaign.data?.name ?? "Campaign"}</Link> },
                { label: "Call", value: l.callId && <Link className="underline-offset-4 hover:underline" href={`/calls/${l.callId}`}>Transcript and recording</Link> },
                { label: "Guest record", value: l.contactId && <Link className="underline-offset-4 hover:underline" href={`/contacts/${l.contactId}`}>Open guest</Link> },
                { label: "Last updated", value: fmtDateTime(l.updatedAt) },
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status & owner                                                      */
/* ------------------------------------------------------------------ */

function StatusPanel({ lead, readOnly }: { lead: Lead; readOnly: boolean }) {
  const { apiBase, member, can } = useHotel();
  const { members, nameOf } = useMembers();
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [reference, setReference] = useState("");
  const [refError, setRefError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const manager = can("manager");

  const confirming = status === "booking_confirmed" && lead.status !== "booking_confirmed";
  const changed = status !== lead.status;

  async function saveStatus(e: React.FormEvent) {
    e.preventDefault();
    if (confirming && !reference.trim()) {
      setRefError("Enter the reservation reference from your booking system.");
      return;
    }
    setSaving(true);
    try {
      await api(`${apiBase}/leads/${lead.id}`, { method: "PATCH", body: { status, bookingReference: confirming ? reference.trim() : undefined } });
      toast.success(confirming ? "Booking confirmed." : `Status set to ${LEAD_STATUS_LABELS[status].toLowerCase()}.`);
      setReference("");
      setRefError(undefined);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && confirming) setRefError(err.message);
      else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function assign(value: string) {
    setAssigning(true);
    try {
      await api(`${apiBase}/leads/${lead.id}`, { method: "PATCH", body: { assignedTo: value === UNASSIGNED ? null : value } });
      toast.success(value === UNASSIGNED ? "Lead unassigned." : `Assigned to ${nameOf(value)}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setAssigning(false);
    }
  }

  // Staff may take an unassigned lead or release their own; managers assign anyone.
  const assignable = manager ? members : members.filter((m) => m.id === member?.uid);

  return (
    <Panel title="Status and owner">
      <form onSubmit={saveStatus} noValidate className="space-y-4">
        <FormField label="Status" htmlFor="lead-status">
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as LeadStatus);
              setRefError(undefined);
            }}
            disabled={readOnly}
          >
            <SelectTrigger id="lead-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LEAD_STATUSES.map((s, i) => (
                <Fragment key={s}>
                  {(s === "booking_confirmed" || s === "not_interested") && i > 0 && <SelectSeparator />}
                  <SelectItem value={s}>{LEAD_STATUS_LABELS[s]}</SelectItem>
                </Fragment>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        {confirming && (
          <div className="space-y-3 rounded-md border border-success/30 bg-success/6 p-3">
            <p className="flex gap-2 text-sm">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" />
              Confirm only once the reservation exists in your booking system. Interest on a call is not a booking.
            </p>
            <FormField label="Reservation reference" htmlFor="booking-ref" error={refError}>
              <Input
                {...fieldAria("booking-ref", refError)}
                value={reference}
                onChange={(e) => {
                  setReference(e.target.value);
                  setRefError(undefined);
                }}
                maxLength={80}
                autoComplete="off"
                placeholder="e.g. BR-20481"
              />
            </FormField>
          </div>
        )}

        {lead.bookingConfirmation && (
          <div className="flex gap-2.5 rounded-md bg-success/8 px-3 py-2.5 text-sm">
            <CalendarCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" />
            <p>
              Booked by {nameOf(lead.bookingConfirmation.confirmedBy)} on {fmtDateTime(lead.bookingConfirmation.confirmedAt)}. Reference{" "}
              <code className="font-mono text-xs">{lead.bookingConfirmation.reference}</code>.
            </p>
          </div>
        )}

        {changed && !readOnly && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => (setStatus(lead.status), setReference(""), setRefError(undefined))}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
              {saving ? <LoaderCircle aria-hidden className="animate-spin" /> : <Check aria-hidden />}
              {confirming ? "Confirm booking" : "Save status"}
            </Button>
          </div>
        )}
      </form>

      <div className="mt-5 border-t pt-4">
        <FormField label="Assigned to" htmlFor="lead-assignee">
          <Select value={lead.assignedTo ?? UNASSIGNED} onValueChange={(v) => void assign(v)} disabled={readOnly || assigning}>
            <SelectTrigger id="lead-assignee" className="w-full" aria-busy={assigning}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNASSIGNED} disabled={!manager && !!lead.assignedTo}>
                Unassigned
              </SelectItem>
              {lead.assignedTo && !assignable.some((m) => m.id === lead.assignedTo) && (
                <SelectItem value={lead.assignedTo} disabled>
                  {nameOf(lead.assignedTo)}
                </SelectItem>
              )}
              {assignable.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.id === member?.uid ? `${m.displayName} (you)` : m.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Booking requirements                                                */
/* ------------------------------------------------------------------ */

type ReqKey = keyof BookingRequirements;
const REQ_FIELDS: { key: ReqKey; label: string; kind: "text" | "number" | "long"; placeholder?: string; wide?: boolean }[] = [
  { key: "checkInDate", label: "Check-in", kind: "text", placeholder: "YYYY-MM-DD" },
  { key: "checkOutDate", label: "Check-out", kind: "text", placeholder: "YYYY-MM-DD" },
  { key: "adults", label: "Adults", kind: "number" },
  { key: "children", label: "Children", kind: "number" },
  { key: "rooms", label: "Rooms", kind: "number" },
  { key: "budgetPerNight", label: "Budget per night", kind: "text", placeholder: "e.g. ₹6,000" },
  { key: "roomPreference", label: "Room preference", kind: "text" },
  { key: "purposeOfVisit", label: "Purpose of visit", kind: "text" },
  { key: "preferredLanguage", label: "Preferred language", kind: "text" },
  { key: "callbackTime", label: "Best time to call back", kind: "text" },
  { key: "specialRequirements", label: "Special requirements", kind: "long", wide: true },
  { key: "customerComments", label: "Guest's comments", kind: "long", wide: true },
];
const DATE_KEYS = new Set<ReqKey>(["checkInDate", "checkOutDate"]);

function RequirementsPanel({ lead, readOnly }: { lead: Lead; readOnly: boolean }) {
  const { apiBase } = useHotel();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function start() {
    setDraft(Object.fromEntries(REQ_FIELDS.map((f) => [f.key, lead[f.key] === undefined ? "" : String(lead[f.key])])));
    setErrors({});
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, string | number | undefined> = {};
    for (const f of REQ_FIELDS) {
      const raw = (draft[f.key] ?? "").trim();
      if (f.kind === "number") body[f.key] = raw === "" ? undefined : Number(raw);
      else body[f.key] = raw;
    }
    const parsed = leadUpdateSchema.safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      await api(`${apiBase}/leads/${lead.id}`, { method: "PATCH", body });
      toast.success("Stay details saved.");
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const filled = REQ_FIELDS.filter((f) => lead[f.key] !== undefined && lead[f.key] !== "");

  return (
    <Panel
      title="Stay details"
      description={lead.source === "ai_call" ? "Captured by the AI on the call. Check them with the guest before booking." : undefined}
      actions={
        !editing &&
        !readOnly && (
          <Button variant="ghost" size="sm" onClick={start}>
            <Pencil aria-hidden /> Edit
          </Button>
        )
      }
    >
      {editing ? (
        <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
          {REQ_FIELDS.map((f) => {
            const id = `req-${f.key}`;
            const err = errors[f.key];
            const common = {
              ...fieldAria(id, err),
              value: draft[f.key] ?? "",
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((d) => ({ ...d, [f.key]: e.target.value })),
            };
            return (
              <FormField key={f.key} label={f.label} htmlFor={id} error={err} optional className={cn(f.wide && "sm:col-span-2")}>
                {f.kind === "long" ? (
                  <Textarea {...common} rows={3} />
                ) : (
                  <Input {...common} inputMode={f.kind === "number" ? "numeric" : undefined} placeholder={f.placeholder} autoComplete="off" />
                )}
              </FormField>
            );
          })}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              Save details
            </Button>
          </div>
        </form>
      ) : filled.length ? (
        <DetailList
          columns={2}
          items={filled.map((f) => ({ label: f.label, value: DATE_KEYS.has(f.key) ? fmtDate(String(lead[f.key])) : String(lead[f.key]) }))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">No stay details yet.{!readOnly && " Add them as you learn them from the guest."}</p>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

function NotesPanel({ lead, readOnly }: { lead: Lead; readOnly: boolean }) {
  const { apiBase } = useHotel();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const notes = useMemo(() => Object.entries(lead.notes ?? {}).map(([id, n]) => ({ id, ...n })).sort((a, b) => b.at - a.at), [lead.notes]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Write a note first.");
      return;
    }
    setSaving(true);
    try {
      await api(`${apiBase}/leads/${lead.id}/notes`, { method: "POST", body: { text } });
      setText("");
      setError(undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title="Notes" description="Status changes are noted here automatically.">
      {!readOnly && (
        <form onSubmit={add} noValidate className="mb-5 space-y-2">
          <label htmlFor="lead-note" className="sr-only">
            Add a note
          </label>
          <Textarea
            {...fieldAria("lead-note", error)}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
            }}
            rows={2}
            maxLength={2000}
            placeholder="What happened? e.g. Called back, sent rates for the deluxe room."
          />
          {error && (
            <p id="lead-note-error" role="alert" className="text-xs text-destructive-ink">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="outline" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              Add note
            </Button>
          </div>
        </form>
      )}
      {notes.length ? (
        <ol className="space-y-4">
          {notes.map((n) => (
            <li key={n.id} className="relative border-l-2 border-border pl-4">
              <p className="text-sm whitespace-pre-wrap">{n.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {n.byName} · <time dateTime={new Date(n.at).toISOString()} title={fmtDateTime(n.at)}>{fmtRelative(n.at)}</time>
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Follow-ups                                                          */
/* ------------------------------------------------------------------ */

function tomorrowAt11(now: number): string {
  return `${toIstInput(now + 24 * 3_600_000).slice(0, 10)}T11:00`;
}

function FollowUpsPanel({ lead, readOnly }: { lead: Lead; readOnly: boolean }) {
  const { hotelId, apiBase, member, can } = useHotel();
  const { members, nameOf } = useMembers();
  const now = useNow();
  const list = useRtdbList<FollowUp>(hotelId ? `followUps/${hotelId}` : null, { orderByChild: "leadId", equalTo: lead.id });
  const [adding, setAdding] = useState(false);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [assignee, setAssignee] = useState<string>("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);

  const open = list.data.filter((f) => f.status === "open").sort((a, b) => a.dueAt - b.dueAt);
  const past = list.data.filter((f) => f.status !== "open").sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const iso = fromIstInput(due);
    if (!iso) {
      setError("Choose a date and time.");
      return;
    }
    setBusy("new");
    try {
      await api(`${apiBase}/follow-ups`, {
        method: "POST",
        body: { leadId: lead.id, dueAt: Date.parse(iso), note: note.trim() || undefined, assignedTo: assignee || undefined },
      });
      toast.success("Follow-up scheduled.");
      setAdding(false);
      setNote("");
      setError(undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function setStatus(f: FollowUp, status: FollowUp["status"]) {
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
      title="Follow-ups"
      actions={
        !readOnly &&
        !adding && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDue(tomorrowAt11(Date.now()));
              setAssignee(lead.assignedTo ?? member?.uid ?? "");
              setAdding(true);
            }}
          >
            <CalendarClock aria-hidden /> Schedule
          </Button>
        )
      }
    >
      {adding && (
        <form onSubmit={create} noValidate className="mb-5 space-y-3 rounded-md border bg-muted/30 p-3">
          <FormField label="When (India time)" htmlFor="fu-due" error={error}>
            <Input {...fieldAria("fu-due", error)} type="datetime-local" value={due} onChange={(e) => (setDue(e.target.value), setError(undefined))} />
          </FormField>
          {can("manager") && (
            <FormField label="Who" htmlFor="fu-assignee">
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger id="fu-assignee" className="w-full">
                  <SelectValue placeholder="Choose a person" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.id === member?.uid ? `${m.displayName} (you)` : m.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}
          <FormField label="Note" htmlFor="fu-note" optional>
            <Input id="fu-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Share weekend rates" />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => (setAdding(false), setError(undefined))}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy === "new"} aria-busy={busy === "new"}>
              {busy === "new" && <LoaderCircle aria-hidden className="animate-spin" />}
              Schedule
            </Button>
          </div>
        </form>
      )}

      {open.length === 0 && !adding && <p className="text-sm text-muted-foreground">Nothing scheduled.</p>}
      {open.length > 0 && (
        <ul className="space-y-3">
          {open.map((f) => {
            const overdue = f.dueAt < now;
            return (
              <li key={f.id} className="flex items-start gap-3">
                <CalendarClock aria-hidden className={cn("mt-0.5 size-4 shrink-0", overdue ? "text-warning-ink" : "text-muted-foreground")} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {fmtDateTime(f.dueAt)}
                    {overdue && <span className="ml-2 text-xs font-medium text-warning-ink">Overdue</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {nameOf(f.assignedTo) ?? "Anyone"}
                    {f.note ? ` · ${f.note}` : ""}
                  </p>
                </div>
                {!readOnly && (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" className="size-8" aria-label="Mark as done" title="Mark as done" disabled={busy === f.id} onClick={() => void setStatus(f, "done")}>
                      {busy === f.id ? <LoaderCircle aria-hidden className="animate-spin" /> : <Check aria-hidden />}
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Cancel follow-up" title="Cancel follow-up" disabled={busy === f.id} onClick={() => void setStatus(f, "cancelled")}>
                      <X aria-hidden />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {past.length > 0 && (
        <details className="mt-4 border-t pt-3 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
            {past.length} completed or cancelled
          </summary>
          <ul className="mt-2 space-y-1.5">
            {past.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className={cn(f.status === "cancelled" && "line-through")}>
                  {fmtDateTime(f.dueAt)}
                  {f.note ? ` · ${f.note}` : ""}
                </span>
                <span>{f.status === "done" ? "Done" : "Cancelled"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
