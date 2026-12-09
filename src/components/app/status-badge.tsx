import { cn } from "@/lib/utils";
import type { StatusMeta, Tone } from "@/lib/domain/status";

export const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-accent text-accent-foreground",
  success: "bg-success/12 text-success-ink",
  warning: "bg-warning/14 text-warning-ink",
  danger: "bg-destructive/10 text-destructive-ink",
  info: "bg-info/10 text-info-ink",
  brass: "bg-brass/16 text-brass-ink",
};

/** Compact status label: icon + text, tinted by tone. Never colour alone. */
export function StatusBadge({ meta, className }: { meta: StatusMeta; className?: string }) {
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-sm px-2 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[meta.tone],
        className,
      )}
    >
      <Icon aria-hidden className={cn("size-3.5", meta.spin && "animate-spin")} />
      {meta.label}
    </span>
  );
}

export function ToneDot({ tone, className }: { tone: Tone; className?: string }) {
  const color: Record<Tone, string> = {
    neutral: "bg-muted-foreground/60",
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-destructive",
    info: "bg-info",
    brass: "bg-brass",
  };
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", color[tone], className)} />;
}
