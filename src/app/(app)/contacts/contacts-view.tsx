"use client";

import Link from "next/link";
import { Ban, Download, FileUp, Plus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { LoadMoreNote } from "@/components/app/load-more";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { StatusBadge } from "@/components/app/status-badge";
import { FacetFilter, SelectionBar, TableSearch, TableToolbar } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRtdbLatest } from "@/hooks/use-rtdb";
import type { StatusMeta } from "@/lib/domain/status";
import {
  CONSENT_LABELS,
  CONSENT_STATUSES,
  CONTACT_SOURCES,
  CONTACT_SOURCE_LABELS,
  DND_LABELS,
  INELIGIBILITY_LABELS,
  type ConsentStatus,
  type Contact,
  type ContactSource,
} from "@/lib/domain/types";
import { OUTCOME_META } from "@/lib/domain/status";
import { downloadCsv, fmtDate, fmtRelative } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { CircleCheck, CircleSlash } from "lucide-react";
import { ContactFormDialog } from "./contact-form-dialog";

const ELIGIBLE: StatusMeta = { label: "Can be called", tone: "success", icon: CircleCheck };
const INELIGIBLE: StatusMeta = { label: "Not callable", tone: "neutral", icon: CircleSlash };

type Eligibility = "eligible" | "ineligible";

/** Contacts load newest-updated first, this many at a time. */
const PAGE = 500;

export function ContactsView() {
  const { hotelId, can } = useHotel();
  const contacts = useRtdbLatest<Contact>(hotelId ? `contacts/${hotelId}` : null, { orderByChild: "updatedAt", pageSize: PAGE });
  const [query, setQuery] = useState("");
  const [eligibility, setEligibility] = useState<Eligibility[]>([]);
  const [consent, setConsent] = useState<ConsentStatus[]>([]);
  const [sources, setSources] = useState<ContactSource[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return contacts.data
      .filter((c) => !eligibility.length || eligibility.includes(c.eligible ? "eligible" : "ineligible"))
      .filter((c) => !consent.length || consent.includes(c.consent.status))
      .filter((c) => !sources.length || sources.includes(c.source))
      .filter(
        (c) =>
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          (digits.length >= 3 && c.phone.includes(digits)) ||
          c.email?.toLowerCase().includes(q),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [contacts.data, query, eligibility, consent, sources]);

  const count = <T extends string>(fn: (c: Contact) => T) => {
    const out = {} as Record<T, number>;
    for (const c of contacts.data) out[fn(c)] = (out[fn(c)] ?? 0) + 1;
    return out;
  };
  const eligibilityCounts = count((c) => (c.eligible ? "eligible" : "ineligible") as Eligibility);
  const consentCounts = count((c) => c.consent.status);
  const sourceCounts = count((c) => c.source);

  function exportCsv(list: Contact[]) {
    downloadCsv(
      `contacts-${new Date().toISOString().slice(0, 10)}.csv`,
      ["full_name", "phone", "email", "preferred_language", "source", "consent", "consent_method", "ndnc", "eligible", "not_callable_because", "previous_enquiry", "last_contacted", "notes"],
      list.map((c) => [
        c.fullName,
        c.phone,
        c.email,
        c.preferredLanguage,
        CONTACT_SOURCE_LABELS[c.source],
        CONSENT_LABELS[c.consent.status],
        c.consent.method,
        DND_LABELS[c.dndStatus],
        c.eligible ? "yes" : "no",
        c.ineligibleReasons?.map((r) => INELIGIBILITY_LABELS[r]).join("; "),
        c.previousEnquiry,
        c.lastContactedAt ? fmtDate(c.lastContactedAt) : "",
        c.notes,
      ]),
    );
  }

  const columns: Column<Contact>[] = [
    {
      id: "name",
      header: "Guest",
      primary: true,
      sortValue: (c) => c.fullName,
      cell: (c) => (
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-2 font-medium">
            {c.fullName}
            {c.demo && <DemoBadge />}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums sm:hidden">{formatPhone(c.phone)}</span>
        </span>
      ),
    },
    { id: "phone", header: "Phone", hideBelow: "sm", cell: (c) => <span className="whitespace-nowrap tabular-nums">{formatPhone(c.phone)}</span> },
    {
      id: "callable",
      header: "Calling",
      sortValue: (c) => (c.eligible ? 1 : 0),
      cell: (c) => (
        <span className="flex flex-col gap-0.5">
          <StatusBadge meta={c.eligible ? ELIGIBLE : INELIGIBLE} />
          {!c.eligible && c.ineligibleReasons?.[0] && (
            <span className="text-xs text-muted-foreground">{INELIGIBILITY_LABELS[c.ineligibleReasons[0]]}</span>
          )}
        </span>
      ),
    },
    { id: "source", header: "Source", hideBelow: "lg", sortValue: (c) => c.source, cell: (c) => CONTACT_SOURCE_LABELS[c.source] },
    { id: "language", header: "Language", hideBelow: "xl", sortValue: (c) => c.preferredLanguage, cell: (c) => c.preferredLanguage ?? "—" },
    {
      id: "last",
      header: "Last call",
      hideBelow: "md",
      sortValue: (c) => c.lastContactedAt,
      cell: (c) =>
        c.lastOutcome ? (
          <span className="flex flex-col gap-0.5">
            <span className="text-xs">{OUTCOME_META[c.lastOutcome].label}</span>
            <span className="text-xs text-muted-foreground">{fmtRelative(c.lastContactedAt)}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Not called</span>
        ),
    },
  ];

  const filtered = !!query || eligibility.length + consent.length + sources.length > 0;
  const manager = can("manager");

  return (
    <div className={cn("space-y-6", "stagger-enter")}>
      <PageHeader
        title="Contacts"
        description="Guests who asked to hear from you. A guest can only be called with recorded consent, a valid Indian mobile number, no NDNC registration and no opt-out."
        actions={
          <>
            <Button variant="ghost" asChild>
              <Link href="/contacts/suppression">
                <Ban aria-hidden /> Do-not-call list
              </Link>
            </Button>
            {manager && (
              <>
                <Button variant="outline" asChild>
                  <Link href="/contacts/import">
                    <FileUp aria-hidden /> Import CSV
                  </Link>
                </Button>
                <ContactFormDialog
                  trigger={
                    <Button>
                      <Plus aria-hidden /> Add guest
                    </Button>
                  }
                />
              </>
            )}
          </>
        }
      />

      <Panel flush>
        {contacts.data.length > 0 && (
          <div className="space-y-2 border-b px-4 py-3 sm:px-5">
            <TableToolbar
              resultCount={rows.length}
              totalCount={contacts.data.length}
              onReset={filtered ? () => (setQuery(""), setEligibility([]), setConsent([]), setSources([])) : undefined}
              actions={
                <Button variant="ghost" size="sm" className="h-8" onClick={() => exportCsv(rows)}>
                  <Download aria-hidden /> Export
                </Button>
              }
            >
              <TableSearch value={query} onChange={setQuery} placeholder="Name, phone or email" label="Search contacts" />
              <FacetFilter
                label="Calling"
                selected={eligibility}
                onChange={setEligibility}
                options={[
                  { value: "eligible" as const, label: "Can be called", count: eligibilityCounts.eligible ?? 0 },
                  { value: "ineligible" as const, label: "Not callable", count: eligibilityCounts.ineligible ?? 0 },
                ]}
              />
              <FacetFilter
                label="Consent"
                selected={consent}
                onChange={setConsent}
                options={CONSENT_STATUSES.map((s) => ({ value: s, label: CONSENT_LABELS[s], count: consentCounts[s] ?? 0 }))}
              />
              <FacetFilter
                label="Source"
                selected={sources}
                onChange={setSources}
                options={CONTACT_SOURCES.filter((s) => sourceCounts[s]).map((s) => ({ value: s, label: CONTACT_SOURCE_LABELS[s], count: sourceCounts[s] }))}
              />
            </TableToolbar>
            <SelectionBar count={selected.size} onClear={() => setSelected(new Set())}>
              <Button
                size="sm"
                variant="outline"
                className="h-7"
                onClick={() => exportCsv(contacts.data.filter((c) => selected.has(c.id)))}
              >
                <Download aria-hidden /> Export selected
              </Button>
            </SelectionBar>
            {contacts.capped && (
              <LoadMoreNote shown={contacts.data.length} noun="guests" step={PAGE} loading={contacts.loadingMore} onLoadMore={contacts.loadMore} />
            )}
          </div>
        )}
        <DataTable
          caption="Contacts"
          rows={rows}
          columns={columns}
          getRowId={(c) => c.id}
          rowHref={(c) => `/contacts/${c.id}`}
          loading={contacts.loading}
          selection={{ selected, onChange: setSelected }}
          empty={
            filtered ? (
              <EmptyState
                compact
                title="No guests match"
                description={
                  contacts.capped
                    ? "Only the latest guests are searched. Load more above to look further back, or clear the filters."
                    : "Try a different search or clear the filters."
                }
              />
            ) : (
              <EmptyState
                icon={Users}
                title="No guests yet"
                description="Import a CSV of enquiries or add guests one at a time. Record how each guest consented to be called."
                action={
                  manager && (
                    <Button asChild size="sm">
                      <Link href="/contacts/import">
                        <FileUp aria-hidden /> Import CSV
                      </Link>
                    </Button>
                  )
                }
              />
            )
          }
        />
      </Panel>
    </div>
  );
}
