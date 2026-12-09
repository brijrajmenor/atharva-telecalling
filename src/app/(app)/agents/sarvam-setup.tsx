"use client";

import { Check, CircleCheck, CircleDashed, Copy, LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { INPUT_VARIABLES, OUTPUT_VARIABLES } from "@/config/agent/output-variables";
import { api, errorMessage } from "@/lib/api-client";
import type { AgentConfiguration } from "@/lib/domain/types";
import { checkAgentReadiness, renderInstruction, renderVariableSpec } from "@/lib/integrations/sarvam/agents";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function isAgentInSync(c: AgentConfiguration): boolean {
  return !!c.sarvam?.syncedAt && c.sarvam.syncedAt >= c.updatedAt;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.error("Couldn't copy. Select the text and copy it manually.");
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}

/**
 * Sarvam's API can't create or edit an agent's instruction, voice or variables, so this tab
 * produces exactly what to paste into the Sarvam dashboard and records when an admin did it.
 */
export function SarvamSetup({ config }: { config: AgentConfiguration }) {
  const { apiBase, can } = useHotel();
  const instruction = useMemo(() => renderInstruction(config), [config]);
  const variables = useMemo(() => renderVariableSpec(), []);
  const readiness = checkAgentReadiness(config);
  const inSync = isAgentInSync(config);
  const [marking, setMarking] = useState(false);

  const steps: { done: boolean; title: string; body: React.ReactNode }[] = [
    {
      done: !!config.sarvam?.appId,
      title: "Create the agent in Sarvam",
      body: "In the Sarvam dashboard, create a voice agent (or open your existing one) and paste the instruction below as its prompt.",
    },
    {
      done: !!config.sarvam?.appId,
      title: "Add the variables",
      body: (
        <>
          Add the {INPUT_VARIABLES.length} input and {OUTPUT_VARIABLES.length} output variables exactly as named below. This app reads the outcome and booking
          details from them after each call.
        </>
      ),
    },
    {
      done: !!config.voice,
      title: "Set voice and languages",
      body: (
        <>
          Choose {config.voice ? <strong>{config.voice}</strong> : "a voice"}, start in {config.primaryLanguage}, and allow {config.supportedLanguages.join(", ")}.
        </>
      ),
    },
    {
      done: !!config.sarvam?.connectionId && !!config.sarvam?.agentPhoneNumbers?.length,
      title: "Connect your Vobiz number",
      body: "Make sure the Vobiz telephony connection is set up in Sarvam with your number, then copy the connection ID.",
    },
    {
      done: !!config.sarvam?.appVersion,
      title: "Commit and copy the IDs",
      body: "Commit the agent in Sarvam, then paste its agent ID, version, connection ID and number on the Configuration tab.",
    },
    {
      done: inSync,
      title: "Confirm it matches",
      body: "After pasting the latest instruction into Sarvam and committing, confirm here. Editing this configuration later resets this.",
    },
  ];

  return (
    <div className="space-y-6">
      {!readiness.ready && <Notice tone="warning">Campaigns and test calls need: {readiness.missing.join(", ")}.</Notice>}
      {readiness.ready && !inSync && (
        <Notice tone="warning">
          This configuration changed after it was last confirmed in Sarvam. Paste the instruction again, commit, and confirm below — otherwise calls use the old
          version.
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Panel title="Steps in Sarvam" description="Sarvam doesn't offer an API to edit agents, so these are done in its dashboard.">
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                {s.done ? (
                  <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-ink" />
                ) : (
                  <CircleDashed aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    <span className="sr-only">{s.done ? "Done: " : "To do: "}</span>
                    {i + 1}. {s.title}
                  </p>
                  <p className="text-xs text-pretty text-muted-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 border-t pt-4">
            {inSync ? (
              <p className="text-xs text-muted-foreground">Confirmed matching Sarvam on {fmtDateTime(config.sarvam.syncedAt)}.</p>
            ) : (
              can("manager") && (
                <Button
                  size="sm"
                  disabled={!readiness.ready || marking}
                  aria-busy={marking}
                  onClick={async () => {
                    setMarking(true);
                    try {
                      await api(`${apiBase}/agent-configs/${config.id}`, { method: "PATCH" });
                      toast.success("Marked as matching Sarvam.");
                    } catch (e) {
                      toast.error(errorMessage(e));
                    } finally {
                      setMarking(false);
                    }
                  }}
                >
                  {marking ? <LoaderCircle aria-hidden className="animate-spin" /> : <Check aria-hidden />}
                  Sarvam is up to date
                </Button>
              )
            )}
          </div>
        </Panel>

        <div className="min-w-0 space-y-6">
          <CodePanel title="Instruction" description="The agent's prompt, generated from this configuration." text={instruction} copyLabel="Copy instruction" />
          <CodePanel title="Variables" description="Names must match exactly. Types and extraction prompts are included." text={variables} copyLabel="Copy variables" />
        </div>
      </div>
    </div>
  );
}

function CodePanel({ title, description, text, copyLabel }: { title: string; description: string; text: string; copyLabel: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Panel title={title} description={description} actions={<CopyButton text={text} label={copyLabel} />} flush>
      <div className="relative">
        <pre
          tabIndex={0}
          aria-label={title}
          className={cn(
            "overflow-auto bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground/90 sm:px-5",
            expanded ? "max-h-none" : "max-h-80",
          )}
        >
          {text}
        </pre>
        <div className="flex justify-center border-t py-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
            {expanded ? "Show less" : "Show all"}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
