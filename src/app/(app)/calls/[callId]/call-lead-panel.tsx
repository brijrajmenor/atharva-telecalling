"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarCheck, Check, LoaderCircle, Lock, Plus } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Panel } from "@/components/app/panel";
import { StatusBadge, TONE_CLASSES } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useRtdbValue } from "@/hooks/use-rtdb";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { isLeadLocked, leadStatusChange } from "@/lib/call-lead";
import { LEAD_STATUS_META } from "@/lib/domain/status";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, OPEN_LEAD_STATUSES, type CallRecord, type Lead, type LeadStatus } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

/** Open statuses first, then the ones that end the lead, as on the lead page. */
const STATUS_GROUPS: { label: string; statuses: readonly LeadStatus[] }[] = [
  { label: "In progress", statuses: OPEN_LEAD_STATUSES },
  { label: "Outcome", statuses: LEAD_STATUSES.filter((s) => !OPEN_LEAD_STATUSES.includes(s)) },
];

type LinkedLead = Pick<Lead, "id" | "status" | "assignedTo" | "bookingConfirmation">;

/**
 * The call's lead, beside the transcript: its current status and one-tap status buttons,
 * or a button that creates a lead from the call and links the two.
 */
export function CallLeadPanel({ call }: { call: CallRecord }) {
  return call.leadId ? <LeadStatusPanel leadId={call.leadId} /> : <CreateLeadPanel call={call} />;
}

/* ------------------------------------------------------------------ */
/* Linked lead: status buttons                                         */
/* ------------------------------------------------------------------ */

function LeadStatusPanel({ leadId }: { leadId: string }) {
  const { hotelId, apiBase, member, can } = useHotel();
  const lead = useRtdbValue<LinkedLead>(hotelId ? `leads/${hotelId}/${leadId}` : null);
  const [saving, setSaving] = useState<LeadStatus | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [undoTo, setUndoTo] = useState<LeadStatus | null>(null);
  const uid = useId();
  const l = lead.data;

  const viewLead = (
    <Button variant="ghost" size="sm" asChild>
      <Link href={`/leads/${leadId}`}>
        View lead <ArrowUpRight aria-hidden />
      </Link>
    </Button>
  );

  if (lead.loading) {
    return (
      <Panel title="Lead status" actions={viewLead}>
        <div className="space-y-3" aria-busy aria-label="Loading lead">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-36 w-full" />
        </div>
      </Panel>
    );
  }
  if (!l) {
    return (
      <Panel title="Lead status">
        <p className="text-sm text-muted-foreground">The lead linked to this call no longer exists.</p>
      </Panel>
    );
  }

  const current = l.status;
  const locked = isLeadLocked({ manager: can("manager"), assignedTo: l.assignedTo, uid: member?.uid });
  const lockedId = `${uid}-locked`;

  async function save(status: LeadStatus, bookingReference?: string) {
    setSaving(status);
    try {
      await api(`${apiBase}/leads/${leadId}`, { method: "PATCH", body: { status, bookingReference } });
      toast.success(status === "booking_confirmed" ? "Booking confirmed." : `Lead set to ${LEAD_STATUS_LABELS[status].toLowerCase()}.`);
    } finally {
      setSaving(null);
    }
  }

  function choose(next: LeadStatus) {
    if (locked || saving) return;
    switch (leadStatusChange(current, next)) {
      case "none":
        return;
      case "confirm_booking":
        setBookingOpen(true);
        return;
      case "undo_booking":
        setUndoTo(next);
        return;
      case "save":
        save(next).catch((e: unknown) => toast.error(errorMessage(e)));
    }
  }

  return (
    <Panel title="Lead status" actions={viewLead}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[0.8125rem] text-muted-foreground">Now</span>
          <StatusBadge meta={LEAD_STATUS_META[current]} />
          {l.bookingConfirmation && (
            <span className="text-xs text-muted-foreground">
              Ref <code className="font-mono text-foreground">{l.bookingConfirmation.reference}</code>
            </span>
          )}
        </div>

        {locked && (
          <p id={lockedId} className="flex gap-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            <Lock aria-hidden className="mt-px size-3.5 shrink-0" />
            This lead is assigned to someone else. Only they or a manager can change it.
          </p>
        )}

        <div role="group" aria-label="Set lead status" aria-describedby={locked ? lockedId : undefined} aria-busy={!!saving} className="@container space-y-3">
          {STATUS_GROUPS.map((group) => {
            const groupId = `${uid}-${group.label.replace(/\s+/g, "-").toLowerCase()}`;
            return (
              <div key={group.label} role="group" aria-labelledby={groupId} className="space-y-1.5">
                <p id={groupId} className="text-xs text-muted-foreground">
                  {group.label}
                </p>
                <div className="grid grid-cols-2 gap-1.5 @md:grid-cols-3">
                  {group.statuses.map((s) => {
                    const change = leadStatusChange(current, s);
                    return (
                      <StatusButton
                        key={s}
                        status={s}
                        current={s === current}
                        busy={saving === s}
                        disabled={locked || !!saving || s === current}
                        opensDialog={change === "confirm_booking" || change === "undo_booking"}
                        onClick={() => choose(s)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <BookingReferenceDialog open={bookingOpen} onOpenChange={setBookingOpen} onConfirm={(reference) => save("booking_confirmed", reference)} />

      <ConfirmDialog
        open={!!undoTo}
        onOpenChange={(open) => !open && setUndoTo(null)}
        title="Undo the booking confirmation?"
        description={
          <p>
            The lead will no longer record reservation{" "}
            {l.bookingConfirmation ? <code className="font-mono text-foreground">{l.bookingConfirmation.reference}</code> : "details"}. If the
            booking was cancelled, cancel it in your booking system too.
          </p>
        }
        confirmLabel={undoTo ? `Set to ${LEAD_STATUS_LABELS[undoTo].toLowerCase()}` : "Change status"}
        destructive
        onConfirm={async () => {
          if (undoTo) await save(undoTo);
        }}
      />
    </Panel>
  );
}

function StatusButton({
  status,
  current,
  busy,
  disabled,
  opensDialog,
  onClick,
}: {
  status: LeadStatus;
  current: boolean;
  busy: boolean;
  disabled: boolean;
  opensDialog: boolean;
  onClick: () => void;
}) {
  const meta = LEAD_STATUS_META[status];
  const Icon = busy ? LoaderCircle : meta.icon;
  return (
    <button
      type="button"
      aria-pressed={current}
      aria-haspopup={opensDialog ? "dialog" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[0.8125rem] leading-snug transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        current
          ? cn("cursor-default border-transparent font-medium", TONE_CLASSES[meta.tone])
          : "bg-background text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-background",
      )}
    >
      <Icon aria-hidden className={cn("size-3.5 shrink-0", !current && "text-muted-foreground", busy && "animate-spin")} />
      <span className="min-w-0 flex-1">{meta.label}</span>
      {current && <Check aria-hidden className="size-3.5 shrink-0" />}
    </button>
  );
}

/** Asks for the reservation reference; the API refuses to confirm a booking without one. */
function BookingReferenceDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reference: string) => Promise<void>;
}) {
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const id = useId();
  const fieldId = `${id}-booking-ref`;
  const formId = `${id}-booking-form`;

  function close() {
    onOpenChange(false);
    setReference("");
    setError(undefined);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = reference.trim();
    if (!value) {
      setError("Enter the reservation reference from your booking system.");
      return;
    }
    setSaving(true);
    try {
      await onConfirm(value);
      setSaving(false);
      close();
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && err.status === 422) setError(err.message);
      else toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : !saving && close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm booking</DialogTitle>
          <DialogDescription>
            Confirm only once the reservation exists in your booking system. Interest on a call is not a booking.
          </DialogDescription>
        </DialogHeader>
        <form id={formId} onSubmit={submit} noValidate>
          <FormField label="Reservation reference" htmlFor={fieldId} error={error}>
            <Input
              {...fieldAria(fieldId, error)}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setError(undefined);
              }}
              maxLength={80}
              autoComplete="off"
              autoFocus
              placeholder="e.g. BR-20481"
            />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={saving} aria-busy={saving}>
            {saving ? <LoaderCircle aria-hidden className="animate-spin" /> : <CalendarCheck aria-hidden />}
            Confirm booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* No lead yet                                                         */
/* ------------------------------------------------------------------ */

function CreateLeadPanel({ call }: { call: CallRecord }) {
  const router = useRouter();
  const { apiBase } = useHotel();
  const [creating, setCreating] = useState(false);

  async function create() {
    setCreating(true);
    try {
      // The server takes the number, guest record and captured stay details from the call, and links the two.
      const lead = await api<Lead>(`${apiBase}/leads`, {
        method: "POST",
        body: { customerName: call.contactName ?? "Guest", callId: call.id, status: "new" },
      });
      toast.success("Lead created for this call.", { action: { label: "Open lead", onClick: () => router.push(`/leads/${lead.id}`) } });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Panel title="Lead status">
      <p className="text-sm text-muted-foreground">No lead for this call yet. Create one to track the guest and set its status here.</p>
      <Button className="mt-3" size="sm" variant="outline" onClick={() => void create()} disabled={creating} aria-busy={creating}>
        {creating ? <LoaderCircle aria-hidden className="animate-spin" /> : <Plus aria-hidden />}
        Create lead
      </Button>
    </Panel>
  );
}
