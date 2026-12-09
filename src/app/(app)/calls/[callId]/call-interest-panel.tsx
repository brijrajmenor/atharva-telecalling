"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/app/panel";
import { TONE_CLASSES } from "@/components/app/status-badge";
import { useHotel } from "@/components/providers/hotel-provider";
import { api, errorMessage } from "@/lib/api-client";
import { INTEREST_OUTCOMES, type InterestOutcome } from "@/lib/call-lead";
import { OUTCOME_META } from "@/lib/domain/status";
import { LEAD_STATUS_LABELS, type CallRecord, type LeadStatus } from "@/lib/domain/types";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Staff-facing wording: what the guest wants, not the internal outcome name. */
const CHOICE_LABELS: Record<InterestOutcome, string> = {
  interested: "Interested",
  callback_requested: "Call back later",
  human_requested: "Wants to talk to staff",
  not_interested: "Not interested",
};

function isInterest(outcome: CallRecord["outcome"]): outcome is InterestOutcome {
  return (INTEREST_OUTCOMES as readonly string[]).includes(outcome);
}

/**
 * Whether the guest wants to book, as the lead type for this call. The AI sets it after the call;
 * staff correct it here, and the guest's lead follows.
 */
export function CallInterestPanel({ call }: { call: CallRecord }) {
  const { apiBase } = useHotel();
  const [saving, setSaving] = useState<InterestOutcome | null>(null);
  const uid = useId();
  const current = isInterest(call.outcome) ? call.outcome : null;
  const sourceId = `${uid}-source`;

  async function choose(outcome: InterestOutcome) {
    if (saving || outcome === current) return;
    setSaving(outcome);
    try {
      const res = await api<{ leadId: string | null; leadStatus: LeadStatus | null; note: string | null }>(
        `${apiBase}/calls/${call.id}/outcome`,
        { method: "PATCH", body: { outcome } },
      );
      const lead = res.leadStatus ? ` Lead is now ${LEAD_STATUS_LABELS[res.leadStatus].toLowerCase()}.` : "";
      toast.success(res.note ?? `Marked as ${CHOICE_LABELS[outcome].toLowerCase()}.${lead}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <Panel title="Guest interest" description="Is the guest interested in booking? Your choice updates their lead.">
      <div role="group" aria-label="Guest interest" aria-describedby={sourceId} aria-busy={!!saving} className="grid grid-cols-2 gap-1.5">
        {INTEREST_OUTCOMES.map((o) => {
          const meta = OUTCOME_META[o];
          const selected = o === current;
          const Icon = saving === o ? LoaderCircle : meta.icon;
          return (
            <button
              key={o}
              type="button"
              aria-pressed={selected}
              disabled={!!saving}
              onClick={() => void choose(o)}
              className={cn(
                "flex min-h-10 w-full min-w-0 items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[0.8125rem] leading-snug transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                selected
                  ? cn("cursor-default border-transparent font-medium", TONE_CLASSES[meta.tone])
                  : "bg-background text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-background",
              )}
            >
              <Icon aria-hidden className={cn("size-3.5 shrink-0", !selected && "text-muted-foreground", saving === o && "animate-spin")} />
              <span className="min-w-0 flex-1">{CHOICE_LABELS[o]}</span>
              {selected && <Check aria-hidden className="size-3.5 shrink-0" />}
            </button>
          );
        })}
      </div>
      <p id={sourceId} className="mt-3 text-xs text-pretty text-muted-foreground">
        {sourceText(call)}
      </p>
    </Panel>
  );
}

function sourceText(call: CallRecord): string {
  if (call.outcomeSetBy) return `Set by ${call.outcomeSetBy.name ?? "your team"} on ${fmtDateTime(call.outcomeSetBy.at)}.`;
  if (!isInterest(call.outcome)) {
    return call.outcome === "unknown"
      ? "The AI couldn't tell from this call. Read the transcript and choose one."
      : `The AI marked this call as ${OUTCOME_META[call.outcome].label.toLowerCase()}. Choose one if the guest wants to book.`;
  }
  return call.extractionSource === "heuristic"
    ? "Estimated from the transcript because the agent returned no outcome. Check it and correct it if needed."
    : "Set by the AI agent after the call.";
}
