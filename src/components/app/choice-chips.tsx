"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Multi-select toggle buttons (aria-pressed) for short option sets: weekdays, sources, languages. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled,
  describedBy,
  className,
}: {
  options: readonly { value: T; label: string }[];
  value: T[];
  onChange: (next: T[]) => void;
  label: string;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} aria-describedby={describedBy} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[0.8125rem] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
              on ? "border-primary/40 bg-accent text-accent-foreground" : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {on && <Check aria-hidden className="size-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
