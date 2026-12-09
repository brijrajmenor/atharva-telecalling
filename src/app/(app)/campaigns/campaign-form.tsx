"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, LoaderCircle, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChoiceChips } from "@/components/app/choice-chips";
import { DataTable, type Column } from "@/components/app/data-table";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { DetailList, Panel } from "@/components/app/panel";
import { Stepper, type StepDef } from "@/components/app/stepper";
import { TableSearch } from "@/components/app/table-toolbar";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useIntegrationStatus } from "@/hooks/use-integration-status";
import { useRtdbList } from "@/hooks/use-rtdb";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { selectContacts } from "@/lib/audience";
import { DEFAULT_CALLING_HOURS, LEGAL_CALLING_WINDOW } from "@/lib/compliance";
import { defaultCampaignWindow, fromIstInput, toIstInput } from "@/lib/datetime";
import { campaignInputSchema, type CampaignInput } from "@/lib/domain/schemas";
import {
  CONTACT_SOURCES,
  CONTACT_SOURCE_LABELS,
  SARVAM_LANGUAGES,
  WEEKDAYS,
  type AgentConfiguration,
  type Campaign,
  type CampaignLanguageMode,
  type Contact,
  type ContactSelection,
  type ContactSource,
  type SarvamLanguage,
  type Weekday,
} from "@/lib/domain/types";
import { fmtDateTime, fmtNumber, pluralize } from "@/lib/format";
import { checkAgentReadiness } from "@/lib/integrations/sarvam/agents";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

interface FormState {
  name: string;
  description: string;
  offer: string;
  agentConfigId: string;
  mode: ContactSelection["mode"];
  sources: ContactSource[];
  languages: SarvamLanguage[];
  contactIds: Set<string>;
  language: CampaignLanguageMode;
  startAt: string;
  endAt: string;
  allowedStartTime: string;
  allowedEndTime: string;
  allowedDays: Weekday[];
  attemptsPerSecond: number;
  maxRetries: number;
  retryIntervalMinutes: number;
  retryOn: { noAnswer: boolean; busy: boolean; failed: boolean };
}

const STEPS: (StepDef & { fields: string[] })[] = [
  { id: "details", label: "Details", description: "Name and agent", fields: ["name", "description", "offer", "agentConfigId"] },
  { id: "audience", label: "Guests", description: "Who will be called", fields: ["contactSelection", "language"] },
  {
    id: "schedule",
    label: "Schedule",
    description: "When and how often",
    fields: ["schedule", "attemptsPerSecond", "maxRetries", "retryIntervalMinutes", "retryOn"],
  },
  { id: "review", label: "Review", description: "Check and save", fields: [] },
];

const WEEKDAY_OPTIONS = WEEKDAYS.map((d) => ({ value: d, label: d.slice(0, 3) }));
const SOURCE_OPTIONS = CONTACT_SOURCES.map((s) => ({ value: s, label: CONTACT_SOURCE_LABELS[s] }));
const LANGUAGE_OPTIONS = SARVAM_LANGUAGES.map((l) => ({ value: l, label: l }));

function initialState(campaign: Campaign | undefined, defaultHours: { start: string; end: string }): FormState {
  if (campaign) {
    return {
      name: campaign.name,
      description: campaign.description ?? "",
      offer: campaign.offer ?? "",
      agentConfigId: campaign.agentConfigId,
      mode: campaign.contactSelection.mode,
      sources: campaign.contactSelection.sources ?? [],
      languages: campaign.contactSelection.languages ?? [],
      contactIds: new Set(Object.keys(campaign.contactSelection.contactIds ?? {})),
      language: campaign.language,
      startAt: toIstInput(campaign.schedule.startAt),
      endAt: toIstInput(campaign.schedule.endAt),
      allowedStartTime: campaign.schedule.allowedStartTime,
      allowedEndTime: campaign.schedule.allowedEndTime,
      allowedDays: campaign.schedule.allowedDays,
      attemptsPerSecond: campaign.attemptsPerSecond,
      maxRetries: campaign.maxRetries,
      retryIntervalMinutes: campaign.retryIntervalMinutes,
      retryOn: campaign.retryOn,
    };
  }
  const window = defaultCampaignWindow();
  return {
    name: "",
    description: "",
    offer: "",
    agentConfigId: "",
    mode: "all_eligible",
    sources: [],
    languages: [],
    contactIds: new Set(),
    language: "contact_preference",
    startAt: toIstInput(window.startAt),
    endAt: toIstInput(window.endAt),
    allowedStartTime: defaultHours.start,
    allowedEndTime: defaultHours.end,
    allowedDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    attemptsPerSecond: 0.5,
    maxRetries: 2,
    retryIntervalMinutes: 120,
    retryOn: { noAnswer: true, busy: true, failed: false },
  };
}

function toInput(s: FormState): CampaignInput {
  return {
    name: s.name,
    description: s.description,
    offer: s.offer,
    agentConfigId: s.agentConfigId,
    contactSelection: {
      mode: s.mode,
      sources: s.mode === "filtered" ? s.sources : undefined,
      languages: s.mode === "filtered" ? s.languages : undefined,
      contactIds: s.mode === "selected" ? [...s.contactIds] : undefined,
    },
    language: s.language,
    schedule: {
      startAt: fromIstInput(s.startAt) ?? "",
      endAt: fromIstInput(s.endAt) ?? "",
      timezone: "Asia/Kolkata",
      allowedStartTime: s.allowedStartTime,
      allowedEndTime: s.allowedEndTime,
      allowedDays: s.allowedDays,
    },
    attemptsPerSecond: s.attemptsPerSecond,
    maxRetries: s.maxRetries,
    retryIntervalMinutes: s.retryIntervalMinutes,
    retryOn: s.retryOn,
  };
}

/** zod issue paths → field keys used by the form ("schedule.endAt", "name", …). */
function validate(s: FormState): Record<string, string> {
  const result = campaignInputSchema.safeParse(toInput(s));
  const errors: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path.join(".");
      if (!errors[key]) errors[key] = issue.message;
    }
  }
  if (!fromIstInput(s.startAt)) errors["schedule.startAt"] = "Choose a start date and time.";
  if (!fromIstInput(s.endAt)) errors["schedule.endAt"] = errors["schedule.endAt"] ?? "Choose an end date and time.";
  if (s.mode === "filtered" && !s.sources.length && !s.languages.length) {
    errors["contactSelection"] = "Pick at least one source or language, or choose all eligible guests.";
  }
  if (s.mode === "selected" && !s.contactIds.size) errors["contactSelection"] = "Select at least one guest.";
  return errors;
}

const stepHasErrors = (errors: Record<string, string>, step: number) =>
  Object.keys(errors).some((k) => STEPS[step].fields.some((f) => k === f || k.startsWith(`${f}.`)));

export function CampaignForm({ campaign }: { campaign?: Campaign }) {
  const router = useRouter();
  const { hotelId, apiBase, settings, can } = useHotel();
  const { canLaunchCampaigns } = useIntegrationStatus();
  const hours = settings?.callingHours ?? DEFAULT_CALLING_HOURS;
  const [state, setState] = useState<FormState>(() => initialState(campaign, hours));
  const [step, setStep] = useState(0);
  const [showErrors, setShowErrors] = useState<Set<number>>(new Set());
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const isEdit = !!campaign;
  const locked = isEdit && campaign.status !== "draft";
  // AI agent and Settings are admin-only, so only admins get links into them.
  const admin = can("admin");
  const agents = useRtdbList<AgentConfiguration>(hotelId ? `agentConfigurations/${hotelId}` : null);
  // Only eligible guests can ever be called, so only they are downloaded (the field is indexed).
  const contacts = useRtdbList<Contact>(hotelId ? `contacts/${hotelId}` : null, { orderByChild: "eligible", equalTo: true });

  const errors = useMemo(() => ({ ...validate(state), ...serverErrors }), [state, serverErrors]);
  const visibleError = (key: string) => {
    const owner = STEPS.findIndex((s) => s.fields.some((f) => key === f || key.startsWith(`${f}.`)));
    return showErrors.has(owner) ? errors[key] : undefined;
  };

  const audience = useMemo(() => {
    const selection: ContactSelection = {
      mode: state.mode,
      sources: state.sources,
      languages: state.languages,
      contactIds: Object.fromEntries([...state.contactIds].map((id) => [id, true as const])),
    };
    return selectContacts({ contactSelection: selection }, contacts.data);
  }, [state.mode, state.sources, state.languages, state.contactIds, contacts.data]);

  const agent = agents.data.find((a) => a.id === state.agentConfigId);
  const readiness = checkAgentReadiness(agent);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setState((s) => ({ ...s, [key]: value }));
    setServerErrors({});
  }

  function goNext() {
    setShowErrors((prev) => new Set(prev).add(step));
    if (stepHasErrors(errors, step)) {
      toast.error("Fix the highlighted fields to continue.");
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save() {
    const all = new Set(STEPS.map((_, i) => i));
    setShowErrors(all);
    const firstBad = STEPS.findIndex((_, i) => stepHasErrors(errors, i));
    if (firstBad >= 0) {
      setStep(firstBad);
      toast.error("Some details need attention before saving.");
      return;
    }
    setSaving(true);
    try {
      const body = toInput(state);
      const saved = isEdit
        ? await api<Campaign>(`${apiBase}/campaigns/${campaign.id}`, { method: "PUT", body })
        : await api<Campaign>(`${apiBase}/campaigns`, { method: "POST", body });
      toast.success(isEdit ? "Campaign updated." : "Draft saved. Review it, then launch when you're ready.");
      router.push(`/campaigns/${saved.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.details?.fieldErrors) {
        const fieldErrors: Record<string, string> = {};
        for (const [k, v] of Object.entries(error.details.fieldErrors)) if (v?.[0]) fieldErrors[k] = v[0];
        setServerErrors(fieldErrors);
      }
      toast.error(errorMessage(error));
      setSaving(false);
    }
  }

  if (!can("manager")) {
    return (
      <div className="space-y-6">
        <PageHeader title={isEdit ? "Edit campaign" : "New campaign"} back={{ href: "/campaigns", label: "Campaigns" }} />
        <Panel>
          <p className="text-sm text-muted-foreground">Only managers and admins can create or edit campaigns.</p>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? `Edit ${campaign.name}` : "New campaign"}
        back={isEdit ? { href: `/campaigns/${campaign.id}`, label: campaign.name } : { href: "/campaigns", label: "Campaigns" }}
        description={
          isEdit && locked
            ? "Sarvam already has this campaign. Guests and the start time can't change now; name, end time, calling hours and retries can."
            : "Saving creates a draft. Nothing is sent to Sarvam and no one is called until you launch it."
        }
      />

      <Stepper
        steps={STEPS}
        current={step}
        onStepClick={(i) => setStep(i)}
        className="rounded-lg border bg-card px-3 py-2.5 sm:px-4"
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (step < STEPS.length - 1) goNext();
          else void save();
        }}
        noValidate
        className="space-y-6"
      >
        {step === 0 && (
          <Panel title="Campaign details" description="Sarvam shows this name in its dashboard and reports.">
            <div className="grid max-w-2xl gap-5">
              <FormField
                label="Name"
                htmlFor="name"
                error={visibleError("name")}
                description="Up to 50 characters: letters, numbers, spaces, hyphens or underscores."
              >
                <Input
                  {...fieldAria("name", visibleError("name"), true)}
                  value={state.name}
                  onChange={(e) => set("name", e.target.value)}
                  maxLength={50}
                  autoComplete="off"
                  placeholder="Diwali stay offers"
                />
              </FormField>
              <FormField label="Description" htmlFor="description" optional error={visibleError("description")}>
                <Textarea
                  {...fieldAria("description", visibleError("description"))}
                  value={state.description}
                  onChange={(e) => set("description", e.target.value)}
                  maxLength={150}
                  rows={2}
                  placeholder="Guests who enquired about festive packages in October"
                />
              </FormField>
              <FormField
                label="Offer for guests"
                htmlFor="offer"
                optional
                error={visibleError("offer")}
                description={
                  locked
                    ? "The offer can't change once guests are queued on Sarvam."
                    : "The agent may say exactly this, once, to interested guests. Get it approved by the reservations team first. Leave empty for no offer."
                }
              >
                <Textarea
                  {...fieldAria("offer", visibleError("offer"))}
                  value={state.offer}
                  onChange={(e) => set("offer", e.target.value)}
                  maxLength={300}
                  rows={3}
                  disabled={locked}
                  placeholder="Stay two nights around New Year's Eve and enjoy a complimentary dinner for two"
                />
              </FormField>
              <FormField
                label="AI agent"
                htmlFor="agentConfigId"
                error={visibleError("agentConfigId")}
                description={
                  agents.data.length ? (
                    "The configuration whose Sarvam agent, version and phone number will place the calls."
                  ) : (
                    admin ? (
                      <>
                        No agent configurations yet. <Link className="underline underline-offset-4" href="/agents/new">Create one</Link> first.
                      </>
                    ) : (
                      "No agent configurations yet. Ask an admin to create one."
                    )
                  )
                }
              >
                <Select value={state.agentConfigId} onValueChange={(v) => set("agentConfigId", v)} disabled={agents.loading}>
                  <SelectTrigger {...fieldAria("agentConfigId", visibleError("agentConfigId"), true)} className="w-full">
                    <SelectValue placeholder={agents.loading ? "Loading…" : "Choose an agent configuration"} />
                  </SelectTrigger>
                  <SelectContent>
                    {agents.data.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.label} · {a.agentName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              {agent && !readiness.ready && (
                <Notice tone="warning">
                  This configuration is missing {readiness.missing.join(", ")}. You can save the draft, but it can&apos;t launch until
                  {admin ? (
                    <>
                      {" "}
                      those are added on the <Link className="underline underline-offset-4" href={`/agents/${agent.id}`}>agent page</Link>.
                    </>
                  ) : (
                    " an admin adds them."
                  )}
                </Notice>
              )}
            </div>
          </Panel>
        )}

        {step === 1 && (
          <AudienceStep
            state={state}
            set={set}
            locked={locked}
            contacts={contacts.data}
            loading={contacts.loading}
            audience={audience}
            error={visibleError("contactSelection")}
          />
        )}

        {step === 2 && <ScheduleStep state={state} set={set} locked={locked} hours={hours} visibleError={visibleError} />}

        {step === 3 && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Panel title="Review">
              <DetailList
                items={[
                  { label: "Name", value: state.name },
                  { label: "Description", value: state.description || undefined },
                  { label: "Offer", value: state.offer || "None" },
                  { label: "AI agent", value: agent ? `${agent.label} · ${agent.agentName}` : undefined },
                  {
                    label: "Guests",
                    value:
                      state.mode === "all_eligible"
                        ? "All eligible guests"
                        : state.mode === "filtered"
                          ? [
                              state.sources.length ? state.sources.map((s) => CONTACT_SOURCE_LABELS[s]).join(", ") : null,
                              state.languages.length ? state.languages.join(", ") : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : `${fmtNumber(state.contactIds.size)} selected`,
                  },
                  {
                    label: "Call language",
                    value: state.language === "contact_preference" ? "Each guest's preferred language" : state.language,
                  },
                  {
                    label: "Runs",
                    value: `${fmtDateTime(fromIstInput(state.startAt))} – ${fmtDateTime(fromIstInput(state.endAt))}`,
                  },
                  {
                    label: "Calling hours",
                    value: `${state.allowedStartTime}–${state.allowedEndTime} IST · ${state.allowedDays.map((d) => d.slice(0, 3)).join(", ")}`,
                  },
                  {
                    label: "Pacing",
                    value: `${state.attemptsPerSecond} calls per second · ${pluralize(state.maxRetries, "retry", "retries")} every ${state.retryIntervalMinutes} min`,
                  },
                ]}
              />
            </Panel>
            <div className="space-y-4">
              <Panel title="Who will be called">
                <p className="font-heading text-3xl tabular-nums">{fmtNumber(audience.included.length)}</p>
                <p className="text-sm text-muted-foreground">eligible {audience.included.length === 1 ? "guest" : "guests"} right now.</p>
                <p className="mt-3 text-xs text-muted-foreground">Eligibility is checked again when the campaign launches.</p>
              </Panel>
              {!canLaunchCampaigns && (
                <Notice tone="info">
                  Calling isn&apos;t enabled for this deployment yet, so this campaign will stay a draft until the{" "}
                  {admin ? (
                    <Link className="underline underline-offset-4" href="/settings/compliance">
                      launch checklist
                    </Link>
                  ) : (
                    "launch checklist"
                  )}{" "}
                  is complete.{!admin && " Ask an admin to finish it."}
                </Notice>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => (step === 0 ? router.back() : setStep((s) => s - 1))}
            disabled={saving}
          >
            <ArrowLeft aria-hidden />
            {step === 0 ? "Cancel" : "Back"}
          </Button>
          <div className="flex items-center gap-2">
            {isEdit && step < STEPS.length - 1 && (
              <Button type="button" variant="outline" onClick={() => void save()} disabled={saving}>
                Save changes
              </Button>
            )}
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {saving && <LoaderCircle aria-hidden className="animate-spin" />}
              {step < STEPS.length - 1 ? (
                <>
                  Continue <ArrowRight aria-hidden />
                </>
              ) : isEdit ? (
                "Save changes"
              ) : (
                "Save draft"
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function AudienceStep({
  state,
  set,
  locked,
  contacts,
  loading,
  audience,
  error,
}: {
  state: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  locked: boolean;
  contacts: Contact[];
  loading: boolean;
  /** `contacts` holds eligible guests only, so the excluded count from selectContacts is always 0 here. */
  audience: { included: Contact[] };
  error?: string;
}) {
  const [query, setQuery] = useState("");
  const eligible = useMemo(() => contacts.filter((c) => c.eligible), [contacts]);
  const pickable = useMemo(() => {
    const q = query.trim().toLowerCase();
    return eligible
      .filter((c) => !q || c.fullName.toLowerCase().includes(q) || c.phone.includes(q.replace(/\s/g, "")))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [eligible, query]);

  const columns: Column<Contact>[] = [
    { id: "name", header: "Guest", sortValue: (c) => c.fullName, cell: (c) => <span className="font-medium">{c.fullName}</span> },
    { id: "phone", header: "Phone", hideBelow: "sm", cell: (c) => <span className="tabular-nums">{formatPhone(c.phone)}</span> },
    { id: "source", header: "Source", hideBelow: "md", cell: (c) => CONTACT_SOURCE_LABELS[c.source] },
    { id: "lang", header: "Language", hideBelow: "lg", cell: (c) => c.preferredLanguage ?? "—" },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-6">
        <Panel title="Guests to call" description="Only guests with recorded consent, a valid Indian number, and no NDNC or opt-out are ever called.">
          {locked && (
            <Notice tone="info" icon={Lock} className="mb-4">
              The guest list was uploaded to Sarvam when the campaign launched and can&apos;t change now.
            </Notice>
          )}
          <RadioGroup
            value={state.mode}
            onValueChange={(v) => set("mode", v as FormState["mode"])}
            disabled={locked}
            aria-label="Which guests to call"
            aria-describedby={error ? "audience-error" : undefined}
            className="gap-2"
          >
            {(
              [
                ["all_eligible", "All eligible guests", "Everyone in Contacts who can be called."],
                ["filtered", "Guests matching filters", "Narrow by where the guest came from or their language."],
                ["selected", "Hand-picked guests", "Choose individual guests from the list."],
              ] as const
            ).map(([value, title, help]) => (
              <Label
                key={value}
                htmlFor={`mode-${value}`}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal transition-colors has-[:checked]:border-primary/50 has-[:checked]:bg-accent/40",
                  locked && "cursor-not-allowed opacity-70",
                )}
              >
                <RadioGroupItem id={`mode-${value}`} value={value} className="mt-0.5" />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-xs text-muted-foreground">{help}</span>
                </span>
              </Label>
            ))}
          </RadioGroup>
          {error && (
            <p id="audience-error" role="alert" className="mt-3 text-xs text-destructive-ink">
              {error}
            </p>
          )}

          {state.mode === "filtered" && (
            <div className="mt-5 space-y-4 border-t pt-5">
              <div className="space-y-2">
                <p className="text-sm font-medium" id="sources-label">
                  Source
                </p>
                <ChoiceChips
                  label="Guest sources"
                  options={SOURCE_OPTIONS}
                  value={state.sources}
                  onChange={(v) => set("sources", v)}
                  disabled={locked}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Preferred language</p>
                <ChoiceChips
                  label="Preferred languages"
                  options={LANGUAGE_OPTIONS}
                  value={state.languages}
                  onChange={(v) => set("languages", v)}
                  disabled={locked}
                />
                <p className="text-xs text-muted-foreground">Guests without a recorded language are left out when you pick languages.</p>
              </div>
            </div>
          )}
        </Panel>

        {state.mode === "selected" && (
          <Panel
            flush
            title="Choose guests"
            // Count selected guests that are still eligible: anyone who opted out since is not loaded.
            description={`${fmtNumber(audience.included.length)} of ${fmtNumber(eligible.length)} eligible guests selected`}
            actions={<TableSearch value={query} onChange={setQuery} placeholder="Search guests" label="Search eligible guests" />}
          >
            <DataTable
              caption="Eligible guests"
              rows={pickable}
              columns={columns}
              getRowId={(c) => c.id}
              loading={loading}
              pageSize={10}
              selection={
                locked
                  ? undefined
                  : { selected: state.contactIds, onChange: (next) => set("contactIds", next) }
              }
              empty={<p className="px-5 py-8 text-center text-sm text-muted-foreground">No eligible guests match.</p>}
            />
          </Panel>
        )}

        <Panel title="Call language" description="The language the agent opens the call in. Guests can switch during the call if the agent supports it.">
          <Select value={state.language} onValueChange={(v) => set("language", v as CampaignLanguageMode)}>
            <SelectTrigger className="w-full max-w-sm" aria-label="Call language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="contact_preference">Each guest&apos;s preferred language</SelectItem>
              {SARVAM_LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Panel>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Panel title="Eligible now">
          {loading ? (
            <div className="h-16 animate-pulse rounded-md bg-muted" aria-hidden />
          ) : (
            <>
              <p className="font-heading text-3xl tabular-nums" aria-live="polite">
                {fmtNumber(audience.included.length)}
              </p>
              <p className="text-sm text-muted-foreground">{audience.included.length === 1 ? "guest" : "guests"} will be called.</p>
              {audience.included.length === 0 && (
                <p className="mt-3 text-xs text-warning-ink">
                  No one matches yet. You can still save the draft, but it can&apos;t launch empty.
                </p>
              )}
            </>
          )}
        </Panel>
      </aside>
    </div>
  );
}

function ScheduleStep({
  state,
  set,
  locked,
  hours,
  visibleError,
}: {
  state: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  locked: boolean;
  hours: { start: string; end: string };
  visibleError: (key: string) => string | undefined;
}) {
  const e = visibleError;
  return (
    <div className="space-y-6">
      <Panel title="When it runs" description="All times are India Standard Time.">
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="Starts"
            htmlFor="startAt"
            error={e("schedule.startAt")}
            description={locked ? "Sarvam doesn't allow the start time to change after launch." : "If this is in the past at launch, calling starts a few minutes after launch."}
          >
            <Input
              {...fieldAria("startAt", e("schedule.startAt"), true)}
              type="datetime-local"
              value={state.startAt}
              onChange={(ev) => set("startAt", ev.target.value)}
              disabled={locked}
            />
          </FormField>
          <FormField label="Ends" htmlFor="endAt" error={e("schedule.endAt")} description="No new calls start after this.">
            <Input
              {...fieldAria("endAt", e("schedule.endAt"), true)}
              type="datetime-local"
              value={state.endAt}
              onChange={(ev) => set("endAt", ev.target.value)}
            />
          </FormField>
          <FormField
            label="Daily calling hours"
            htmlFor="allowedStartTime"
            error={e("schedule.allowedEndTime") ?? e("schedule.allowedStartTime")}
            description={`Your property's hours are ${hours.start}–${hours.end}. TRAI allows ${LEGAL_CALLING_WINDOW.start}–${LEGAL_CALLING_WINDOW.end}.`}
            className="sm:col-span-2"
          >
            <div className="flex items-center gap-2">
              <Input
                {...fieldAria("allowedStartTime", e("schedule.allowedEndTime"), true)}
                type="time"
                min={LEGAL_CALLING_WINDOW.start}
                max={LEGAL_CALLING_WINDOW.end}
                value={state.allowedStartTime}
                onChange={(ev) => set("allowedStartTime", ev.target.value)}
                className="w-32"
                aria-label="Calling starts at"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                id="allowedEndTime"
                type="time"
                min={LEGAL_CALLING_WINDOW.start}
                max={LEGAL_CALLING_WINDOW.end}
                value={state.allowedEndTime}
                onChange={(ev) => set("allowedEndTime", ev.target.value)}
                className="w-32"
                aria-label="Calling ends at"
                aria-invalid={e("schedule.allowedEndTime") ? true : undefined}
              />
            </div>
          </FormField>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-medium" id="days-label">
              Calling days
            </p>
            <ChoiceChips
              label="Calling days"
              options={WEEKDAY_OPTIONS}
              value={state.allowedDays}
              onChange={(v) => set("allowedDays", WEEKDAYS.filter((d) => v.includes(d)))}
              describedBy={e("schedule.allowedDays") ? "days-error" : undefined}
            />
            {e("schedule.allowedDays") && (
              <p id="days-error" className="text-xs text-destructive-ink">
                {e("schedule.allowedDays")}
              </p>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Pacing and retries" description="Gentle pacing protects your number's reputation with carriers.">
        <div className="grid gap-5 sm:grid-cols-3">
          <FormField
            label="Calls per second"
            htmlFor="attemptsPerSecond"
            error={e("attemptsPerSecond")}
            description="0.1 to 5. At 0.5, about 30 calls start each minute."
          >
            <Input
              {...fieldAria("attemptsPerSecond", e("attemptsPerSecond"), true)}
              type="number"
              inputMode="decimal"
              step={0.1}
              min={0.1}
              max={5}
              value={Number.isNaN(state.attemptsPerSecond) ? "" : state.attemptsPerSecond}
              onChange={(ev) => set("attemptsPerSecond", ev.target.valueAsNumber)}
            />
          </FormField>
          <FormField label="Retries per guest" htmlFor="maxRetries" error={e("maxRetries")} description="0 to 20 extra attempts.">
            <Input
              {...fieldAria("maxRetries", e("maxRetries"), true)}
              type="number"
              inputMode="numeric"
              min={0}
              max={20}
              value={Number.isNaN(state.maxRetries) ? "" : state.maxRetries}
              onChange={(ev) => set("maxRetries", ev.target.valueAsNumber)}
            />
          </FormField>
          <FormField label="Minutes between retries" htmlFor="retryIntervalMinutes" error={e("retryIntervalMinutes")} description="5 to 1440.">
            <Input
              {...fieldAria("retryIntervalMinutes", e("retryIntervalMinutes"), true)}
              type="number"
              inputMode="numeric"
              min={5}
              max={1440}
              value={Number.isNaN(state.retryIntervalMinutes) ? "" : state.retryIntervalMinutes}
              onChange={(ev) => set("retryIntervalMinutes", ev.target.valueAsNumber)}
            />
          </FormField>
        </div>
        <fieldset className="mt-5 space-y-2">
          <legend className="mb-2 text-sm font-medium">Retry when the call</legend>
          {(
            [
              ["noAnswer", "isn't answered"],
              ["busy", "is busy"],
              ["failed", "fails to connect"],
            ] as const
          ).map(([key, label]) => (
            <Label key={key} className="flex items-center gap-2.5 font-normal">
              <Checkbox
                checked={state.retryOn[key]}
                onCheckedChange={(v) => set("retryOn", { ...state.retryOn, [key]: v === true })}
              />
              {label}
            </Label>
          ))}
        </fieldset>
      </Panel>
    </div>
  );
}
