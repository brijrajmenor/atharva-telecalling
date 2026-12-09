"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, CopyX, FileCheck2, LoaderCircle, RefreshCw, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/app/data-table";
import { FileDropzone } from "@/components/app/file-dropzone";
import { FormField } from "@/components/app/form-field";
import { KpiStrip } from "@/components/app/kpi-strip";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge } from "@/components/app/status-badge";
import { Stepper } from "@/components/app/stepper";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CheckPhonesResult } from "@/app/api/hotels/[hotelId]/contacts/check-phones/route";
import { api, errorMessage } from "@/lib/api-client";
import {
  autoMapColumns,
  buildImportPreview,
  IMPORT_FIELDS,
  type ImportFieldKey,
  type PreviewRow,
  type PreviewStatus,
  type RawImportRow,
} from "@/lib/csv";
import type { StatusMeta } from "@/lib/domain/status";
import {
  CONSENT_LABELS,
  CONSENT_STATUSES,
  CONTACT_SOURCES,
  CONTACT_SOURCE_LABELS,
  INELIGIBILITY_LABELS,
  type ConsentStatus,
  type ContactSource,
} from "@/lib/domain/types";
import { fmtNumber, pluralize } from "@/lib/format";
import { formatPhone, parseIndianPhone, phoneKey } from "@/lib/phone";
import { cn } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 20_000;
/** Rows per request: keeps each request small and short (under 6 MB and 60 s, common host limits). */
const CHUNK = 1000;
const SKIP = "__skip";
/** Numbers per duplicate check; the check-phones route accepts up to 5,000. */
const CHECK_CHUNK = 5000;
const NO_KEYS: Set<string> = new Set();

type PapaModule = typeof import("papaparse");

const STEPS = [
  { id: "upload", label: "Upload", description: "Choose a CSV file" },
  { id: "map", label: "Match columns", description: "Tell us what each column holds" },
  { id: "check", label: "Check", description: "Review every row" },
  { id: "import", label: "Import", description: "Save to Contacts" },
];

const PREVIEW_META: Record<PreviewStatus, StatusMeta> = {
  new: { label: "New guest", tone: "success", icon: CircleCheck },
  update: { label: "Updates existing", tone: "info", icon: RefreshCw },
  duplicate_existing: { label: "Already in Contacts", tone: "neutral", icon: CopyX },
  duplicate_in_file: { label: "Repeated in file", tone: "neutral", icon: CopyX },
  invalid: { label: "Can't import", tone: "danger", icon: CircleAlert },
};

interface Parsed {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
}

interface Summary {
  created: number;
  updated: number;
  skippedDuplicates: number;
  invalid: { row: number; errors: string[] }[];
  eligible: number;
}

type Filter = "all" | "problems" | "not_callable";

/** Result of checking the file's numbers against Contacts and the do-not-call list. */
interface PhoneCheck {
  apiBase: string;
  /** The keys that were checked; a new file or phone column means a new check. */
  keys: string[];
  existing: Set<string>;
  suppressed: Set<string>;
  error: string | null;
}

/** Loads the CSV parser only when a file is chosen, keeping it out of the page's first load. */
async function loadPapa(): Promise<PapaModule> {
  const mod = await import("papaparse");
  return (mod as PapaModule & { default?: PapaModule }).default ?? mod;
}

export function ImportWizard() {
  const router = useRouter();
  const { apiBase, can } = useHotel();

  const [step, setStep] = useState(0);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<ImportFieldKey, string>>>({});
  const [defaultConsent, setDefaultConsent] = useState<ConsentStatus>("unknown");
  const [consentMethod, setConsentMethod] = useState("");
  const [defaultSource, setDefaultSource] = useState<ContactSource>("website_enquiry");
  const [duplicateStrategy, setDuplicateStrategy] = useState<"skip" | "update">("skip");
  const [filter, setFilter] = useState<Filter>("all");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [phoneCheck, setPhoneCheck] = useState<PhoneCheck | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);

  async function onFile(file: File) {
    setParseError(null);
    let Papa: PapaModule;
    try {
      Papa = await loadPapa();
    } catch {
      setParseError("Couldn't load the file reader. Check your connection and try again.");
      return;
    }
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim(),
      complete: (result) => {
        const headers = (result.meta.fields ?? []).filter(Boolean);
        if (!headers.length || !result.data.length) {
          setParseError("The file has no rows. Check that the first line holds column names.");
          return;
        }
        if (result.data.length > MAX_ROWS) {
          setParseError(`The file has ${fmtNumber(result.data.length)} rows. Import at most ${fmtNumber(MAX_ROWS)} at a time.`);
          return;
        }
        setParsed({ fileName: file.name, headers, rows: result.data });
        setMapping(autoMapColumns(headers));
        setStep(1);
      },
      error: (err) => setParseError(`Couldn't read the file: ${err.message}`),
    });
  }

  const rawRows: RawImportRow[] = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((row) => {
      const out: RawImportRow = {};
      for (const f of IMPORT_FIELDS) {
        const col = mapping[f.key];
        if (col) out[f.key] = row[col]?.toString() ?? "";
      }
      return out;
    });
  }, [parsed, mapping]);

  // Every valid number in the chosen phone column, as the keys Contacts and the do-not-call list use.
  const phoneKeys = useMemo(() => {
    const col = mapping.phone;
    if (!parsed || !col) return [];
    const keys = new Set<string>();
    for (const row of parsed.rows) {
      const phone = parseIndianPhone(row[col]);
      if (phone.ok) keys.add(phoneKey(phone.e164));
    }
    return [...keys];
  }, [parsed, mapping.phone]);

  // Ask the server which numbers are already saved or blocked, as soon as the file is read, so
  // the result is usually ready by the check step. Runs again if the phone column changes.
  useEffect(() => {
    if (!apiBase || !phoneKeys.length) return;
    const controller = new AbortController();
    const batches: string[][] = [];
    for (let i = 0; i < phoneKeys.length; i += CHECK_CHUNK) batches.push(phoneKeys.slice(i, i + CHECK_CHUNK));
    Promise.all(
      batches.map((batch) =>
        api<CheckPhonesResult>(`${apiBase}/contacts/check-phones`, { method: "POST", body: { phoneKeys: batch }, signal: controller.signal }),
      ),
    )
      .then((results) =>
        setPhoneCheck({
          apiBase,
          keys: phoneKeys,
          existing: new Set(results.flatMap((r) => r.existing)),
          suppressed: new Set(results.flatMap((r) => r.suppressed)),
          error: null,
        }),
      )
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPhoneCheck({ apiBase, keys: phoneKeys, existing: NO_KEYS, suppressed: NO_KEYS, error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [apiBase, phoneKeys, checkAttempt]);

  const check = phoneCheck && phoneCheck.apiBase === apiBase && phoneCheck.keys === phoneKeys ? phoneCheck : null;
  const checkError = check?.error ?? null;
  // No valid numbers means nothing to check.
  const checkReady = phoneKeys.length === 0 || (!!check && !check.error);

  const preview = useMemo<PreviewRow[]>(() => {
    if (step < 2 || !checkReady) return [];
    return buildImportPreview({
      rows: rawRows,
      defaults: { consentStatus: defaultConsent, consentMethod: consentMethod || undefined, source: defaultSource },
      existingPhoneKeys: check?.existing ?? NO_KEYS,
      suppressedPhoneKeys: check?.suppressed ?? NO_KEYS,
      duplicateStrategy,
    });
  }, [step, checkReady, rawRows, check, defaultConsent, consentMethod, defaultSource, duplicateStrategy]);

  const stats = useMemo(() => {
    const s = { new: 0, update: 0, duplicate_existing: 0, duplicate_in_file: 0, invalid: 0, callable: 0 } as Record<PreviewStatus | "callable", number>;
    for (const r of preview) {
      s[r.status] += 1;
      if ((r.status === "new" || r.status === "update") && r.eligible) s.callable += 1;
    }
    return s;
  }, [preview]);

  const visibleRows = useMemo(() => {
    if (filter === "problems") return preview.filter((r) => r.status === "invalid" || r.warnings.length);
    if (filter === "not_callable") return preview.filter((r) => r.status !== "invalid" && !r.eligible);
    return preview;
  }, [preview, filter]);

  const missingRequired = IMPORT_FIELDS.filter((f) => f.required && !mapping[f.key]);
  const consentMapped = !!mapping.consentStatus;
  const toImport = stats.new + stats.update;

  async function runImport() {
    const rows = preview.filter((r) => r.status === "new" || r.status === "update").map((r) => ({ raw: r.raw, index: r.index }));
    if (!rows.length) return;
    setImporting(true);
    setImportError(null);
    setStep(3);
    setProgress({ done: 0, total: rows.length });
    const total: Summary = { created: 0, updated: 0, skippedDuplicates: 0, invalid: [], eligible: 0 };
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const result = await api<Summary>(`${apiBase}/contacts/import`, {
          method: "POST",
          body: {
            duplicateStrategy,
            defaultConsent: { status: defaultConsent, method: consentMethod || undefined },
            defaultSource,
            rows: chunk.map((r) => ({ ...r.raw, fullName: r.raw.fullName ?? "", phone: r.raw.phone ?? "" })),
          },
        });
        total.created += result.created;
        total.updated += result.updated;
        total.skippedDuplicates += result.skippedDuplicates;
        total.eligible += result.eligible;
        // The server numbers rows as lines of the chunk it received (header = line 1); map back to the file.
        total.invalid.push(...result.invalid.map((x) => ({ row: (chunk[x.row - 2]?.index ?? 0) + 2, errors: x.errors })));
        setProgress({ done: Math.min(i + CHUNK, rows.length), total: rows.length });
      }
      setSummary(total);
      toast.success(`Imported ${pluralize(total.created + total.updated, "guest")}.`);
    } catch (error) {
      setSummary(total.created + total.updated ? total : null);
      setImportError(errorMessage(error));
    } finally {
      setImporting(false);
    }
  }

  if (!can("manager")) {
    return (
      <div className="space-y-6">
        <PageHeader title="Import contacts" back={{ href: "/contacts", label: "Contacts" }} />
        <Panel>
          <p className="text-sm text-muted-foreground">Only managers and admins can import contacts.</p>
        </Panel>
      </div>
    );
  }

  const columns: Column<PreviewRow>[] = [
    { id: "row", header: "Line", sortValue: (r) => r.index, cell: (r) => <span className="text-muted-foreground tabular-nums">{r.index + 2}</span> },
    {
      id: "name",
      header: "Guest",
      sortValue: (r) => r.value?.fullName ?? r.raw.fullName,
      cell: (r) => (
        <span className="flex flex-col">
          <span className="font-medium">{r.value?.fullName ?? (r.raw.fullName || <span className="text-muted-foreground">No name</span>)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{r.value ? formatPhone(r.value.phone) : r.raw.phone || "No number"}</span>
        </span>
      ),
    },
    { id: "status", header: "Result", sortValue: (r) => r.status, cell: (r) => <StatusBadge meta={PREVIEW_META[r.status]} /> },
    {
      id: "callable",
      header: "Calling",
      hideBelow: "md",
      cell: (r) =>
        r.status === "invalid" ? (
          <span className="text-muted-foreground">—</span>
        ) : r.eligible ? (
          <span className="text-success-ink">Can be called</span>
        ) : (
          <span className="text-muted-foreground">{r.ineligibleReasons.map((x) => INELIGIBILITY_LABELS[x]).join(", ")}</span>
        ),
    },
    {
      id: "issues",
      header: "Notes",
      hideBelow: "lg",
      cell: (r) =>
        r.errors.length || r.warnings.length ? (
          <ul className="space-y-0.5 text-xs">
            {r.errors.map((e) => (
              <li key={e} className="text-destructive-ink">
                {e}
              </li>
            ))}
            {r.warnings.map((w) => (
              <li key={w} className="text-warning-ink">
                {w}
              </li>
            ))}
          </ul>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/contacts", label: "Contacts" }}
        title="Import contacts"
        description="Bring in guests from a CSV export of your enquiries. Every row is validated again on the server before it's saved."
      />
      <Stepper steps={STEPS} current={step} onStepClick={importing || summary ? undefined : setStep} className="rounded-lg border bg-card px-3 py-2.5 sm:px-4" />

      {step === 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-3">
            <FileDropzone accept=".csv,text/csv" acceptLabel="CSV up to 5 MB, 20,000 rows" maxBytes={MAX_BYTES} onFile={(file) => void onFile(file)} />
            {parseError && <Notice tone="danger">{parseError}</Notice>}
          </div>
          <Panel title="What the file needs">
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <span className="font-medium text-foreground">Name</span> and <span className="font-medium text-foreground">mobile number</span>{" "}
                columns. Numbers can be written as 98765 43210, +91 98765 43210 or 098765 43210.
              </li>
              <li>
                A <span className="font-medium text-foreground">consent</span> column (yes / no / pending) if you have one. Otherwise you choose a
                default next.
              </li>
              <li>Optional: email, language, enquiry details, source, NDNC status, notes.</li>
              <li>The first line must hold column names. Export from Excel or Google Sheets as CSV (UTF-8).</li>
            </ul>
          </Panel>
        </div>
      )}

      {step === 1 && parsed && (
        <Panel
          title="Match columns"
          description={`${parsed.fileName} · ${pluralize(parsed.rows.length, "row")}. We've guessed where we could; check each one.`}
        >
          <div className="divide-y">
            {IMPORT_FIELDS.map((f) => {
              const col = mapping[f.key];
              const sample = col ? parsed.rows.find((r) => r[col]?.trim())?.[col] : undefined;
              return (
                <div key={f.key} className="grid gap-2 py-3 sm:grid-cols-[12rem_16rem_minmax(0,1fr)] sm:items-center">
                  <Label htmlFor={`map-${f.key}`} className="text-sm">
                    {f.label}
                    {f.required ? <span className="text-destructive-ink"> *</span> : <span className="font-normal text-muted-foreground"> (optional)</span>}
                  </Label>
                  <Select value={col ?? SKIP} onValueChange={(v) => setMapping((m) => ({ ...m, [f.key]: v === SKIP ? undefined : v }))}>
                    <SelectTrigger id={`map-${f.key}`} className="w-full" aria-invalid={f.required && !col ? true : undefined}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SKIP}>{f.required ? "Choose a column" : "Don't import"}</SelectItem>
                      {parsed.headers.map((h) => (
                        <SelectItem key={h} value={h}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="truncate text-xs text-muted-foreground">{sample ? `e.g. ${sample}` : col ? "Column is empty" : ""}</p>
                </div>
              );
            })}
          </div>
          {missingRequired.length > 0 && (
            <p role="alert" className="mt-3 text-xs text-destructive-ink">
              Choose a column for {missingRequired.map((f) => f.label.toLowerCase()).join(" and ")}.
            </p>
          )}
        </Panel>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <Panel title="Defaults and duplicates">
            <div className="grid gap-5 md:grid-cols-3">
              <FormField
                label={consentMapped ? "Consent when the cell is empty" : "Consent for every row"}
                htmlFor="default-consent"
                description="Only choose “Consent given” if every guest in this file agreed to be called."
              >
                <Select value={defaultConsent} onValueChange={(v) => setDefaultConsent(v as ConsentStatus)}>
                  <SelectTrigger id="default-consent" className="w-full" aria-describedby="default-consent-help">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONSENT_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {CONSENT_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="How consent was given" htmlFor="consent-method" optional={defaultConsent !== "granted"} description="Recorded on each guest.">
                <Input
                  id="consent-method"
                  value={consentMethod}
                  onChange={(e) => setConsentMethod(e.target.value)}
                  placeholder="Website enquiry form, Oct 2026"
                  aria-describedby="consent-method-help"
                />
              </FormField>
              <FormField label={mapping.source ? "Source when the cell is empty" : "Source for every row"} htmlFor="default-source">
                <Select value={defaultSource} onValueChange={(v) => setDefaultSource(v as ContactSource)}>
                  <SelectTrigger id="default-source" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTACT_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {CONTACT_SOURCE_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <fieldset className="mt-5">
              <legend className="mb-2 text-sm font-medium">When a number is already in Contacts</legend>
              <RadioGroup value={duplicateStrategy} onValueChange={(v) => setDuplicateStrategy(v as "skip" | "update")} className="gap-2 sm:grid-cols-2">
                {(
                  [
                    ["skip", "Skip it", "Keep the guest as they are."],
                    ["update", "Update it", "Fill in details from the file. Opt-outs are never undone."],
                  ] as const
                ).map(([value, title, help]) => (
                  <Label
                    key={value}
                    htmlFor={`dup-${value}`}
                    className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal has-[:checked]:border-primary/50 has-[:checked]:bg-accent/40"
                  >
                    <RadioGroupItem id={`dup-${value}`} value={value} className="mt-0.5" />
                    <span>
                      <span className="block text-sm font-medium">{title}</span>
                      <span className="block text-xs text-muted-foreground">{help}</span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          </Panel>

          {checkError && (
            <Notice tone="danger">
              <p className="font-medium">Couldn&apos;t check which numbers are already saved</p>
              <p className="text-muted-foreground">{checkError}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => {
                  setPhoneCheck(null);
                  setCheckAttempt((n) => n + 1);
                }}
              >
                <RefreshCw aria-hidden /> Try again
              </Button>
            </Notice>
          )}

          {!checkError && (
            <KpiStrip
              loading={!checkReady}
              items={[
                { label: "Will be added", value: fmtNumber(stats.new) },
                { label: "Will be updated", value: fmtNumber(stats.update) },
                { label: "Skipped as duplicates", value: fmtNumber(stats.duplicate_existing + stats.duplicate_in_file) },
                { label: "Can't import", value: fmtNumber(stats.invalid), caption: stats.invalid ? "fix and re-upload" : undefined },
                { label: "Callable after import", value: fmtNumber(stats.callable), caption: `of ${fmtNumber(toImport)} imported`, emphasis: true },
              ]}
            />
          )}

          {stats.callable === 0 && toImport > 0 && (
            <Notice tone="warning">
              None of these guests will be callable yet, usually because consent isn&apos;t recorded. You can still import them and record
              consent later.
            </Notice>
          )}

          <Panel
            flush
            title="Rows"
            actions={
              <Segmented
                label="Show rows"
                size="sm"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "All", count: preview.length },
                  { value: "problems", label: "Issues", count: preview.filter((r) => r.status === "invalid" || r.warnings.length).length },
                  { value: "not_callable", label: "Not callable", count: preview.filter((r) => r.status !== "invalid" && !r.eligible).length },
                ]}
              />
            }
          >
            <DataTable caption="Import preview" rows={visibleRows} columns={columns} getRowId={(r) => String(r.index)} pageSize={25} loading={!checkReady && !checkError} />
          </Panel>
        </div>
      )}

      {step === 3 && (
        <Panel title={importing ? "Importing…" : summary ? "Import finished" : "Import stopped"}>
          <div className="space-y-4" aria-live="polite">
            {importing && (
              <>
                <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} aria-label="Import progress" />
                <p className="text-sm text-muted-foreground tabular-nums">
                  {fmtNumber(progress.done)} of {fmtNumber(progress.total)} rows sent. Keep this tab open.
                </p>
              </>
            )}
            {summary && (
              <KpiStrip
                items={[
                  { label: "Added", value: fmtNumber(summary.created) },
                  { label: "Updated", value: fmtNumber(summary.updated) },
                  { label: "Skipped", value: fmtNumber(summary.skippedDuplicates) },
                  { label: "Callable", value: fmtNumber(summary.eligible), emphasis: true },
                ]}
              />
            )}
            {summary && summary.invalid.length > 0 && (
              <Notice tone="warning">
                <p className="font-medium">{pluralize(summary.invalid.length, "row")} rejected by the server</p>
                <ul className="text-xs text-muted-foreground">
                  {summary.invalid.slice(0, 10).map((x) => (
                    <li key={x.row}>
                      Line {x.row}: {x.errors.join(" ")}
                    </li>
                  ))}
                </ul>
              </Notice>
            )}
            {importError && (
              <Notice tone="danger">
                <p className="font-medium">The import stopped partway</p>
                <p className="text-muted-foreground">{importError}</p>
                <p className="text-muted-foreground">
                  Rows already sent were saved. Run the import again with “Skip it” for duplicates to add the rest.
                </p>
              </Notice>
            )}
            {!importing && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => router.push("/contacts")}>
                  <FileCheck2 aria-hidden /> View contacts
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setParsed(null);
                    setSummary(null);
                    setImportError(null);
                    setStep(0);
                  }}
                >
                  <Upload aria-hidden /> Import another file
                </Button>
              </div>
            )}
          </div>
        </Panel>
      )}

      {step > 0 && step < 3 && (
        <div className="flex items-center justify-between gap-3 border-t pt-5">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          {step === 1 ? (
            <Button onClick={() => setStep(2)} disabled={missingRequired.length > 0}>
              Check rows <ArrowRight aria-hidden />
            </Button>
          ) : (
            <Button onClick={() => void runImport()} disabled={!toImport || importing || !checkReady}>
              {importing && <LoaderCircle aria-hidden className="animate-spin" />}
              Import {pluralize(toImport, "guest")}
            </Button>
          )}
        </div>
      )}
      {step === 0 && (
        <p className={cn("text-xs text-muted-foreground")}>
          Need a starting point?{" "}
          <a
            className="underline underline-offset-4"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent("name,mobile,email,language,enquiry,consent,source\nAnanya Rao,98765 43210,ananya@example.com,English,Anniversary stay in March,yes,website\n")}`}
            download="contacts-template.csv"
          >
            Download a template
          </a>
          .
        </p>
      )}
    </div>
  );
}
