"use client";

import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChoiceChips } from "@/components/app/choice-chips";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_AGENT_CONTENT } from "@/config/agent/hotel-agent-prompt";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { agentConfigSchema, type AgentConfigInput } from "@/lib/domain/schemas";
import { SARVAM_LANGUAGES, type AgentConfiguration, type SarvamLanguage } from "@/lib/domain/types";
import { formatPhone } from "@/lib/phone";

interface Draft {
  label: string;
  agentName: string;
  hotelName: string;
  hotelIntroduction: string;
  primaryLanguage: SarvamLanguage;
  supportedLanguages: SarvamLanguage[];
  voice: string;
  speakingStyle: string;
  greeting: string;
  conversationInstructions: string;
  questions: string;
  facilities: string;
  roomCategories: { name: string; description: string; rateGuidance: string }[];
  pricingInformation: string;
  faqs: { question: string; answer: string }[];
  escalationInstructions: string;
  appId: string;
  appVersion: string;
  connectionId: string;
  agentPhoneNumbers: string;
}

function toDraft(c: AgentConfiguration | undefined, hotelName: string): Draft {
  if (!c) {
    return {
      label: "Reservations",
      agentName: DEFAULT_AGENT_CONTENT.agentName,
      hotelName,
      hotelIntroduction: "",
      primaryLanguage: "English",
      supportedLanguages: ["English", "Hindi"],
      voice: "",
      speakingStyle: DEFAULT_AGENT_CONTENT.speakingStyle,
      greeting: DEFAULT_AGENT_CONTENT.greeting,
      conversationInstructions: DEFAULT_AGENT_CONTENT.conversationInstructions,
      questions: DEFAULT_AGENT_CONTENT.questions.join("\n"),
      facilities: "",
      roomCategories: [],
      pricingInformation: "",
      faqs: [],
      escalationInstructions: DEFAULT_AGENT_CONTENT.escalationInstructions,
      appId: "",
      appVersion: "",
      connectionId: "",
      agentPhoneNumbers: "",
    };
  }
  return {
    label: c.label,
    agentName: c.agentName,
    hotelName: c.hotelName,
    hotelIntroduction: c.hotelIntroduction ?? "",
    primaryLanguage: c.primaryLanguage,
    supportedLanguages: c.supportedLanguages ?? [c.primaryLanguage],
    voice: c.voice ?? "",
    speakingStyle: c.speakingStyle ?? "",
    greeting: c.greeting,
    conversationInstructions: c.conversationInstructions ?? "",
    questions: (c.questions ?? []).join("\n"),
    facilities: (c.facilities ?? []).join("\n"),
    roomCategories: (c.roomCategories ?? []).map((r) => ({ name: r.name, description: r.description ?? "", rateGuidance: r.rateGuidance ?? "" })),
    pricingInformation: c.pricingInformation ?? "",
    faqs: (c.faqs ?? []).map((f) => ({ ...f })),
    escalationInstructions: c.escalationInstructions ?? "",
    appId: c.sarvam?.appId ?? "",
    appVersion: c.sarvam?.appVersion ? String(c.sarvam.appVersion) : "",
    connectionId: c.sarvam?.connectionId ?? "",
    agentPhoneNumbers: (c.sarvam?.agentPhoneNumbers ?? []).map(formatPhone).join("\n"),
  };
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

function toInput(d: Draft): AgentConfigInput {
  return {
    label: d.label,
    agentName: d.agentName,
    hotelName: d.hotelName,
    hotelIntroduction: d.hotelIntroduction,
    primaryLanguage: d.primaryLanguage,
    supportedLanguages: d.supportedLanguages.includes(d.primaryLanguage) ? d.supportedLanguages : [d.primaryLanguage, ...d.supportedLanguages],
    voice: d.voice,
    speakingStyle: d.speakingStyle,
    greeting: d.greeting,
    conversationInstructions: d.conversationInstructions,
    questions: lines(d.questions),
    facilities: lines(d.facilities),
    roomCategories: d.roomCategories.filter((r) => r.name.trim() || r.description.trim() || r.rateGuidance.trim()),
    pricingInformation: d.pricingInformation,
    faqs: d.faqs.filter((f) => f.question.trim() || f.answer.trim()),
    escalationInstructions: d.escalationInstructions,
    sarvam: {
      appId: d.appId,
      appVersion: d.appVersion.trim() ? Number(d.appVersion) : undefined,
      connectionId: d.connectionId,
      agentPhoneNumbers: d.agentPhoneNumbers
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean),
    },
  };
}

/** Map a zod issue path to the field id shown in the form. */
function issueKey(path: PropertyKey[]): string {
  if (path[0] === "sarvam") return String(path[1] === "agentPhoneNumbers" ? "agentPhoneNumbers" : path[1]);
  if (path[0] === "roomCategories" || path[0] === "faqs") return `${String(path[0])}.${String(path[1])}`;
  return String(path[0]);
}

export function AgentEditor({ config, onSaved }: { config?: AgentConfiguration; onSaved?: () => void }) {
  const router = useRouter();
  const { apiBase, hotel, can } = useHotel();
  const [d, setD] = useState<Draft>(() => toDraft(config, hotel?.name ?? ""));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const manager = can("manager");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setD((prev) => ({ ...prev, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };
  const err = (k: string) => errors[k] || undefined;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const input = toInput(d);
    const parsed = agentConfigSchema.safeParse(input);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issueKey(issue.path)] ??= issue.message;
      setErrors(next);
      toast.error("Check the highlighted fields.");
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setSaving(true);
    try {
      if (config) {
        await api(`${apiBase}/agent-configs/${config.id}`, { method: "PUT", body: input });
        toast.success("Configuration saved. Update the agent in Sarvam to match.");
        onSaved?.();
      } else {
        const created = await api<AgentConfiguration>(`${apiBase}/agent-configs`, { method: "POST", body: input });
        toast.success("Configuration created.");
        router.push(`/agents/${created.id}?tab=setup`);
      }
    } catch (error) {
      if (error instanceof ApiError && error.details?.fieldErrors) {
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(error.details.fieldErrors)) if (v?.[0]) next[k] = v[0];
        setErrors(next);
      }
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const idsChanged = config && (d.appId !== (config.sarvam?.appId ?? "") || d.appVersion !== (config.sarvam?.appVersion ? String(config.sarvam.appVersion) : ""));

  return (
    <form onSubmit={save} noValidate className="space-y-6">
      <fieldset disabled={!manager || saving} className="space-y-6">
        <Panel title="Identity" description="How the agent introduces itself. Placeholders like {{customer_name}} are filled by Sarvam on each call.">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Configuration name" htmlFor="label" error={err("label")} description="For your team, e.g. Reservations — Hindi.">
              <Input {...fieldAria("label", err("label"), true)} value={d.label} onChange={(e) => set("label", e.target.value)} maxLength={80} />
            </FormField>
            <FormField label="Agent name" htmlFor="agentName" error={err("agentName")}>
              <Input {...fieldAria("agentName", err("agentName"))} value={d.agentName} onChange={(e) => set("agentName", e.target.value)} maxLength={40} />
            </FormField>
            <FormField label="Hotel name" htmlFor="hotelName" error={err("hotelName")}>
              <Input {...fieldAria("hotelName", err("hotelName"))} value={d.hotelName} onChange={(e) => set("hotelName", e.target.value)} maxLength={120} />
            </FormField>
            <FormField label="Voice" htmlFor="voice" optional description="The voice's name in Sarvam's catalog. Choose it on the agent in Sarvam.">
              <Input {...fieldAria("voice", err("voice"), true)} value={d.voice} onChange={(e) => set("voice", e.target.value)} maxLength={80} />
            </FormField>
            <FormField label="Greeting" htmlFor="greeting" error={err("greeting")} className="md:col-span-2" description="Must say it's an AI assistant and that the call may be recorded.">
              <Textarea {...fieldAria("greeting", err("greeting"), true)} value={d.greeting} onChange={(e) => set("greeting", e.target.value)} rows={3} maxLength={800} />
            </FormField>
            <FormField label="Speaking style" htmlFor="speakingStyle" optional className="md:col-span-2">
              <Textarea id="speakingStyle" value={d.speakingStyle} onChange={(e) => set("speakingStyle", e.target.value)} rows={2} maxLength={600} />
            </FormField>
          </div>
        </Panel>

        <Panel title="Languages">
          <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
            <FormField label="Starts in" htmlFor="primaryLanguage">
              <Select value={d.primaryLanguage} onValueChange={(v) => set("primaryLanguage", v as SarvamLanguage)} disabled={!manager}>
                <SelectTrigger id="primaryLanguage" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SARVAM_LANGUAGES.map((l) => (
                    <SelectItem key={l} value={l}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="space-y-2">
              <p className="text-sm font-medium" id="langs-label">
                Can switch to
              </p>
              <ChoiceChips
                label="Languages the agent can speak"
                options={SARVAM_LANGUAGES.map((l) => ({ value: l, label: l }))}
                value={d.supportedLanguages}
                onChange={(v) => set("supportedLanguages", v)}
                disabled={!manager}
                describedBy={err("supportedLanguages") ? "langs-error" : undefined}
              />
              {err("supportedLanguages") && (
                <p id="langs-error" role="alert" className="text-xs text-destructive-ink">
                  {err("supportedLanguages")}
                </p>
              )}
            </div>
          </div>
        </Panel>

        <Panel title="Hotel information" description="Only what's written here may be told to guests. The agent is instructed never to invent prices, availability or offers.">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="About the hotel" htmlFor="hotelIntroduction" optional className="md:col-span-2">
              <Textarea id="hotelIntroduction" value={d.hotelIntroduction} onChange={(e) => set("hotelIntroduction", e.target.value)} rows={3} maxLength={2000} />
            </FormField>
            <FormField label="Facilities" htmlFor="facilities" optional description="One per line.">
              <Textarea {...fieldAria("facilities", err("facilities"), true)} value={d.facilities} onChange={(e) => set("facilities", e.target.value)} rows={5} />
            </FormField>
            <FormField label="Pricing guidance" htmlFor="pricingInformation" optional description="Leave empty to have the team quote every rate.">
              <Textarea id="pricingInformation" value={d.pricingInformation} onChange={(e) => set("pricingInformation", e.target.value)} rows={5} maxLength={2000} />
            </FormField>
          </div>

          <div className="mt-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Room categories</h3>
              <Button type="button" variant="ghost" size="sm" onClick={() => set("roomCategories", [...d.roomCategories, { name: "", description: "", rateGuidance: "" }])} disabled={d.roomCategories.length >= 20}>
                <Plus aria-hidden /> Add room
              </Button>
            </div>
            {d.roomCategories.length === 0 && <p className="text-sm text-muted-foreground">None yet. The agent will say the team will share room options.</p>}
            {d.roomCategories.map((r, i) => {
              const update = (patch: Partial<typeof r>) => set("roomCategories", d.roomCategories.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              const e = err(`roomCategories.${i}`);
              return (
                <div key={i} className="grid gap-3 rounded-md border p-3 md:grid-cols-[12rem_minmax(0,1fr)_14rem_auto] md:items-end">
                  <FormField label="Name" htmlFor={`room-${i}-name`} error={e}>
                    <Input {...fieldAria(`room-${i}-name`, e)} value={r.name} onChange={(ev) => update({ name: ev.target.value })} maxLength={80} />
                  </FormField>
                  <FormField label="Description" htmlFor={`room-${i}-desc`} optional>
                    <Input id={`room-${i}-desc`} value={r.description} onChange={(ev) => update({ description: ev.target.value })} maxLength={400} />
                  </FormField>
                  <FormField label="Rate guidance" htmlFor={`room-${i}-rate`} optional>
                    <Input id={`room-${i}-rate`} value={r.rateGuidance} onChange={(ev) => update({ rateGuidance: ev.target.value })} maxLength={200} placeholder="From ₹6,500 + taxes" />
                  </FormField>
                  <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Remove room ${r.name || i + 1}`} onClick={() => set("roomCategories", d.roomCategories.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              );
            })}
          </div>

          <div className="mt-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Frequently asked questions</h3>
              <Button type="button" variant="ghost" size="sm" onClick={() => set("faqs", [...d.faqs, { question: "", answer: "" }])} disabled={d.faqs.length >= 30}>
                <Plus aria-hidden /> Add question
              </Button>
            </div>
            {d.faqs.length === 0 && <p className="text-sm text-muted-foreground">None yet. Add check-in times, parking, pet policy and similar.</p>}
            {d.faqs.map((f, i) => {
              const update = (patch: Partial<typeof f>) => set("faqs", d.faqs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              const e = err(`faqs.${i}`);
              return (
                <div key={i} className="grid gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-start">
                  <FormField label="Question" htmlFor={`faq-${i}-q`} error={e}>
                    <Input {...fieldAria(`faq-${i}-q`, e)} value={f.question} onChange={(ev) => update({ question: ev.target.value })} maxLength={300} />
                  </FormField>
                  <FormField label="Answer" htmlFor={`faq-${i}-a`}>
                    <Textarea id={`faq-${i}-a`} value={f.answer} onChange={(ev) => update({ answer: ev.target.value })} rows={2} maxLength={1000} />
                  </FormField>
                  <Button type="button" variant="ghost" size="icon" className="text-muted-foreground md:mt-6" aria-label={`Remove question ${i + 1}`} onClick={() => set("faqs", d.faqs.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Conversation" description="How the call should flow. Defaults come from the editable prompt file in the codebase.">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="How to run the call" htmlFor="conversationInstructions" optional className="md:col-span-2">
              <Textarea id="conversationInstructions" value={d.conversationInstructions} onChange={(e) => set("conversationInstructions", e.target.value)} rows={5} maxLength={4000} />
            </FormField>
            <FormField label="Questions to cover" htmlFor="questions" optional description="One per line. The agent adapts the order and skips what's already answered.">
              <Textarea {...fieldAria("questions", err("questions"), true)} value={d.questions} onChange={(e) => set("questions", e.target.value)} rows={8} />
            </FormField>
            <FormField label="When the guest wants a person" htmlFor="escalationInstructions" optional>
              <Textarea id="escalationInstructions" value={d.escalationInstructions} onChange={(e) => set("escalationInstructions", e.target.value)} rows={8} maxLength={1500} />
            </FormField>
          </div>
        </Panel>

        <Panel title="Sarvam connection" description="Copy these from the Sarvam dashboard after building and committing the agent there. Campaigns can't launch until all four are filled.">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Agent ID (app_id)" htmlFor="appId" error={err("appId")} optional>
              <Input {...fieldAria("appId", err("appId"))} value={d.appId} onChange={(e) => set("appId", e.target.value)} className="font-mono text-sm" autoComplete="off" spellCheck={false} />
            </FormField>
            <FormField label="Committed version" htmlFor="appVersion" error={err("appVersion")} optional description="The version number shown after you commit in Sarvam.">
              <Input {...fieldAria("appVersion", err("appVersion"), true)} value={d.appVersion} onChange={(e) => set("appVersion", e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="font-mono text-sm" />
            </FormField>
            <FormField label="Telephony connection ID" htmlFor="connectionId" error={err("connectionId")} optional description="The Vobiz connection configured in Sarvam.">
              <Input {...fieldAria("connectionId", err("connectionId"), true)} value={d.connectionId} onChange={(e) => set("connectionId", e.target.value)} className="font-mono text-sm" autoComplete="off" spellCheck={false} />
            </FormField>
            <FormField label="Calling numbers" htmlFor="agentPhoneNumbers" error={err("agentPhoneNumbers")} optional description="Your Vobiz number(s) on that connection, one per line.">
              <Textarea {...fieldAria("agentPhoneNumbers", err("agentPhoneNumbers"), true)} value={d.agentPhoneNumbers} onChange={(e) => set("agentPhoneNumbers", e.target.value)} rows={2} className="font-mono text-sm" />
            </FormField>
          </div>
          {idsChanged && (
            <Notice tone="info" className="mt-4">
              Changing the agent ID or version clears the &ldquo;matches Sarvam&rdquo; confirmation. Confirm it again on the Sarvam setup tab after saving.
            </Notice>
          )}
        </Panel>
      </fieldset>

      {manager ? (
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:mx-0 sm:rounded-md sm:border">
          {config && (
            <Button type="button" variant="ghost" onClick={() => (setD(toDraft(config, hotel?.name ?? "")), setErrors({}))} disabled={saving}>
              Discard changes
            </Button>
          )}
          <Button type="submit" disabled={saving} aria-busy={saving}>
            {saving && <LoaderCircle aria-hidden className="animate-spin" />}
            {config ? "Save configuration" : "Create configuration"}
          </Button>
        </div>
      ) : (
        <Notice tone="info">Only managers and admins can change the agent.</Notice>
      )}
    </form>
  );
}
