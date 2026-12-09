"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Step indicator adapted from the 21st.dev "Wizard Steps" component (@ddoemonn): numbered
 * markers joined by a rule that fills as steps complete. Restyled with the Netcreators Voice tokens.
 * Completed steps can be revisited; future steps can't be skipped to.
 */

export interface StepDef {
  id: string;
  label: string;
  description?: string;
}

export function Stepper({
  steps,
  current,
  onStepClick,
  className,
}: {
  steps: StepDef[];
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Progress" className={className}>
      <p className="mb-3 text-xs text-muted-foreground sm:hidden">
        Step {current + 1} of {steps.length} · <span className="font-medium text-foreground">{steps[current]?.label}</span>
      </p>
      <ol className="flex items-start gap-0">
        {steps.map((step, i) => {
          const done = i < current;
          const active = i === current;
          const clickable = done && !!onStepClick;
          const marker = (
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full border text-xs font-medium tabular-nums transition-colors duration-200",
                done && "border-primary bg-primary text-primary-foreground",
                active && "border-primary bg-background text-primary ring-3 ring-primary/15",
                !done && !active && "border-border bg-background text-muted-foreground",
              )}
            >
              {done ? <Check aria-hidden className="size-3.5" /> : i + 1}
            </span>
          );
          const text = (
            <span className="hidden min-w-0 flex-col text-left sm:flex">
              <span className={cn("truncate text-[0.8125rem] font-medium", !done && !active && "text-muted-foreground")}>
                {step.label}
              </span>
              {step.description && <span className="truncate text-xs text-muted-foreground">{step.description}</span>}
            </span>
          );
          return (
            <li key={step.id} className={cn("flex min-w-0 items-center", i < steps.length - 1 && "flex-1")}>
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick(i)}
                  className="flex min-w-0 items-center gap-2.5 rounded-md p-1 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {marker}
                  {text}
                  <span className="sr-only">(completed, go back to this step)</span>
                </button>
              ) : (
                <span className="flex min-w-0 items-center gap-2.5 p-1" aria-current={active ? "step" : undefined}>
                  {marker}
                  {text}
                </span>
              )}
              {i < steps.length - 1 && (
                <span aria-hidden className="mx-2 h-px min-w-4 flex-1 bg-border">
                  <span
                    className="block h-px bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
                    style={{ width: done ? "100%" : "0%" }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
