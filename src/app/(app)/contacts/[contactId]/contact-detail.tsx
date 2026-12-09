"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Ban, CircleCheck, CircleSlash, Pencil, PhoneCall, Sparkles, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { DetailList, Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRtdbList, useRtdbValue } from "@/hooks/use-rtdb";
import { api } from "@/lib/api-client";
import { CALL_STATUS_META, LEAD_STATUS_META, OUTCOME_META } from "@/lib/domain/status";
import {
  CONSENT_LABELS,
  CONTACT_SOURCE_LABELS,
  DND_LABELS,
  INELIGIBILITY_LABELS,
  type CallRecord,
  type Contact,
  type Lead,
} from "@/lib/domain/types";
import { fmtDateTime, fmtDuration, fmtRelative } from "@/lib/format";
import { formatPhone, phoneKey } from "@/lib/phone";
import { ContactFormDialog } from "../contact-form-dialog";

export function ContactDetail() {
  const { contactId } = useParams<{ contactId: string }>();
  const router = useRouter();
  const { hotelId, apiBase, can } = useHotel();
  const contact = useRtdbValue<Contact>(hotelId ? `contacts/${hotelId}/${contactId}` : null);
  const calls = useRtdbList<CallRecord>(hotelId ? `calls/${hotelId}` : null, { orderByChild: "contactId", equalTo: contactId });
  const leads = useRtdbList<Lead>(hotelId ? `leads/${hotelId}` : null, { orderByChild: "contactId", equalTo: contactId });
  const c = contact.data;
  const suppression = useRtdbValue<{ reason: string }>(hotelId && c ? `suppressionList/${hotelId}/${phoneKey(c.phone)}` : null);

  const sortedCalls = useMemo(() => [...calls.data].sort((a, b) => b.initiatedAt - a.initiatedAt), [calls.data]);

  if (contact.loading) {
    return (
      <div className="space-y-4" aria-busy aria-label="Loading guest">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!c) {
    return (
      <EmptyState
        title="Guest not found"
        description="They may have been deleted."
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/contacts">Back to contacts</Link>
          </Button>
        }
      />
    );
  }

  const manager = can("manager");
  // Talk time is for admins; everyone else sees call counts only.
  const isAdmin = can("admin");
  const suppressed = !!suppression.data;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/contacts", label: "Contacts" }}
        title={c.fullName}
        meta={
          <>
            <StatusBadge
              meta={
                c.eligible
                  ? { label: "Can be called", tone: "success", icon: CircleCheck }
                  : { label: "Not callable", tone: "neutral", icon: CircleSlash }
              }
            />
            {suppressed && <StatusBadge meta={{ label: "Do not call", tone: "danger", icon: Ban }} />}
            {c.demo && <DemoBadge />}
          </>
        }
        actions={
          manager && (
            <>
              {!suppressed && (
                <ConfirmDialog
                  trigger={
                    <Button variant="outline" size="sm">
                      <Ban aria-hidden /> Add to do-not-call
                    </Button>
                  }
                  title={`Stop calling ${c.fullName}?`}
                  description={
                    <>
                      <p>The number goes on the do-not-call list and consent is marked withdrawn. No campaign will call it again.</p>
                      <p>Campaigns that already queued this guest in Sarvam are flagged so you can exclude the number there too.</p>
                    </>
                  }
                  confirmLabel="Add to do-not-call"
                  destructive
                  onConfirm={async () => {
                    await api(`${apiBase}/suppression`, { method: "POST", body: { phone: c.phone, reason: "opt_out", note: "Added from guest profile" } });
                    toast.success("Added to the do-not-call list.");
                  }}
                />
              )}
              <ContactFormDialog
                contact={c}
                trigger={
                  <Button variant="outline" size="sm">
                    <Pencil aria-hidden /> Edit
                  </Button>
                }
              />
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="sm" className="text-destructive-ink">
                    <Trash2 aria-hidden /> Delete
                  </Button>
                }
                title={`Delete ${c.fullName}?`}
                description="The guest is removed from Contacts. Their call history and leads stay. If they opted out, their number stays on the do-not-call list."
                confirmLabel="Delete guest"
                destructive
                onConfirm={async () => {
                  await api(`${apiBase}/contacts/${c.id}`, { method: "DELETE" });
                  toast.success("Guest deleted.");
                  router.push("/contacts");
                }}
              />
            </>
          )
        }
      />

      {!c.eligible && (
        <Notice tone={suppressed ? "danger" : "info"}>
          <p className="font-medium">This guest won&apos;t be included in any campaign</p>
          <ul className="list-inside list-disc text-muted-foreground">
            {(c.ineligibleReasons ?? []).map((r) => (
              <li key={r}>{INELIGIBILITY_LABELS[r]}</li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Panel title="Guest">
            <DetailList
              items={[
                { label: "Mobile", value: <span className="tabular-nums">{formatPhone(c.phone)}</span> },
                { label: "Email", value: c.email },
                { label: "Preferred language", value: c.preferredLanguage },
                { label: "Source", value: CONTACT_SOURCE_LABELS[c.source] },
                { label: "Previous enquiry", value: c.previousEnquiry },
                { label: "Notes", value: c.notes },
                { label: "Added", value: fmtDateTime(c.createdAt) },
                { label: "Updated", value: fmtRelative(c.updatedAt) },
              ]}
            />
          </Panel>

          <Panel flush title="Calls" description="Most recent first.">
            {sortedCalls.length === 0 ? (
              <EmptyState compact icon={PhoneCall} title={calls.loading ? "Loading calls…" : "No calls yet"} />
            ) : (
              <ul className="divide-y">
                {sortedCalls.map((call) => (
                  <li key={call.id}>
                    <Link
                      href={`/calls/${call.id}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5"
                    >
                      <StatusBadge meta={CALL_STATUS_META[call.status]} />
                      {call.status === "connected" && <StatusBadge meta={OUTCOME_META[call.outcome]} />}
                      {isAdmin && <span className="text-sm text-muted-foreground">{fmtDuration(call.durationSec)}</span>}
                      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{fmtDateTime(call.initiatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Consent and NDNC">
            <DetailList
              columns={1}
              items={[
                { label: "Consent", value: CONSENT_LABELS[c.consent.status] },
                { label: "How it was given", value: c.consent.method },
                { label: "Given on", value: c.consent.capturedAt ? fmtDateTime(c.consent.capturedAt) : undefined },
                { label: "Recorded", value: c.consent.recordedAt ? fmtDateTime(c.consent.recordedAt) : undefined },
                { label: "NDNC", value: DND_LABELS[c.dndStatus] },
                { label: "Do-not-call list", value: suppressed ? "Yes — never called" : "No" },
              ]}
            />
          </Panel>
          <Panel flush title="Leads">
            {leads.data.length === 0 ? (
              <EmptyState compact icon={Sparkles} title="No leads" />
            ) : (
              <ul className="divide-y">
                {leads.data.map((l) => (
                  <li key={l.id}>
                    <Link
                      href={`/leads/${l.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5"
                    >
                      <span className="text-sm">{l.checkInDate ? `Stay from ${l.checkInDate}` : "Dates not shared"}</span>
                      <StatusBadge meta={LEAD_STATUS_META[l.status]} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
