"use client";

import { Ban, Download, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FormField, fieldAria } from "@/components/app/form-field";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { TableSearch, TableToolbar } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRtdbList } from "@/hooks/use-rtdb";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { suppressionInputSchema } from "@/lib/domain/schemas";
import { SUPPRESSION_REASONS, SUPPRESSION_REASON_LABELS, type SuppressionEntry, type SuppressionReason } from "@/lib/domain/types";
import { downloadCsv, fmtDateTime, fmtRelative } from "@/lib/format";
import { formatPhone } from "@/lib/phone";

type Row = SuppressionEntry & { id: string };

const SOURCE_LABELS: Record<SuppressionEntry["source"], string> = {
  call: "Said so on a call",
  manual: "Added by the team",
  import: "From an import",
};

export function SuppressionView() {
  const { hotelId, apiBase, can } = useHotel();
  const list = useRtdbList<Row>(hotelId ? `suppressionList/${hotelId}` : null);
  const [query, setQuery] = useState("");
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState<SuppressionReason>("opt_out");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    const digits = query.replace(/\D/g, "");
    return list.data.filter((r) => !digits || r.phone.includes(digits)).sort((a, b) => b.createdAt - a.createdAt);
  }, [list.data, query]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const parsed = suppressionInputSchema.safeParse({ phone, reason, note });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setAdding(true);
    try {
      await api(`${apiBase}/suppression`, { method: "POST", body: { phone, reason, note } });
      toast.success("Number added. It will never be called.");
      setPhone("");
      setNote("");
      setError(undefined);
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("phone") ?? errorMessage(err)) : errorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  const columns: Column<Row>[] = [
    { id: "phone", header: "Number", sortValue: (r) => r.phone, cell: (r) => <span className="font-medium tabular-nums">{formatPhone(r.phone)}</span> },
    { id: "reason", header: "Reason", sortValue: (r) => r.reason, cell: (r) => SUPPRESSION_REASON_LABELS[r.reason] },
    { id: "source", header: "How", hideBelow: "md", cell: (r) => <span className="text-muted-foreground">{SOURCE_LABELS[r.source]}</span> },
    { id: "note", header: "Note", hideBelow: "lg", cell: (r) => <span className="text-xs text-muted-foreground">{r.note ?? "—"}</span> },
    {
      id: "added",
      header: "Added",
      align: "right",
      sortValue: (r) => r.createdAt,
      cell: (r) => (
        <span className="text-muted-foreground" title={fmtDateTime(r.createdAt)}>
          {fmtRelative(r.createdAt)}
        </span>
      ),
    },
    ...(can("admin")
      ? [
          {
            id: "remove",
            header: <span className="sr-only">Remove</span>,
            align: "right" as const,
            cell: (r: Row) => (
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Remove ${formatPhone(r.phone)}`}>
                    <Trash2 aria-hidden />
                  </Button>
                }
                title="Remove this number from the do-not-call list?"
                description={
                  <>
                    <p>Only do this if the guest has clearly asked to be called again.</p>
                    <p>Removing it does not restore consent. Record fresh consent on the guest before they can be included in a campaign.</p>
                  </>
                }
                confirmLabel="Remove number"
                destructive
                onConfirm={async () => {
                  await api(`${apiBase}/suppression/${r.id}`, { method: "DELETE" });
                  toast.success("Removed from the do-not-call list.");
                }}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/contacts", label: "Contacts" }}
        title="Do-not-call list"
        description="Numbers here are never called by any campaign, even if they're imported again. Guests who opt out on a call are added automatically."
      />

      {can("manager") && (
        <Panel title="Add a number">
          <form onSubmit={add} noValidate className="grid gap-4 sm:grid-cols-[14rem_12rem_minmax(0,1fr)_auto] sm:items-end">
            <FormField label="Mobile number" htmlFor="dnc-phone" error={error}>
              <Input
                {...fieldAria("dnc-phone", error)}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(undefined);
                }}
                inputMode="tel"
                placeholder="98765 43210"
                autoComplete="off"
              />
            </FormField>
            <FormField label="Reason" htmlFor="dnc-reason">
              <Select value={reason} onValueChange={(v) => setReason(v as SuppressionReason)}>
                <SelectTrigger id="dnc-reason" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPRESSION_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {SUPPRESSION_REASON_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Note" htmlFor="dnc-note" optional>
              <Input id="dnc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </FormField>
            <Button type="submit" disabled={adding} aria-busy={adding}>
              {adding ? <LoaderCircle aria-hidden className="animate-spin" /> : <Plus aria-hidden />}
              Add
            </Button>
          </form>
        </Panel>
      )}

      <Panel flush>
        {list.data.length > 0 && (
          <div className="border-b px-4 py-3 sm:px-5">
            <TableToolbar
              resultCount={rows.length}
              totalCount={list.data.length}
              actions={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  onClick={() =>
                    downloadCsv(
                      `do-not-call-${new Date().toISOString().slice(0, 10)}.csv`,
                      ["phone_number", "reason", "how", "note", "added_at"],
                      rows.map((r) => [r.phone, SUPPRESSION_REASON_LABELS[r.reason], SOURCE_LABELS[r.source], r.note, fmtDateTime(r.createdAt)]),
                    )
                  }
                >
                  <Download aria-hidden /> Export
                </Button>
              }
            >
              <TableSearch value={query} onChange={setQuery} placeholder="Search by number" label="Search do-not-call list by number" />
            </TableToolbar>
          </div>
        )}
        <DataTable
          caption="Do-not-call list"
          rows={rows}
          columns={columns}
          getRowId={(r) => r.id}
          loading={list.loading}
          empty={<EmptyState icon={Ban} title="No numbers yet" description="Opt-outs from calls and numbers you add appear here." />}
        />
      </Panel>
    </div>
  );
}
