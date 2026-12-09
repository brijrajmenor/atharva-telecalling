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

const SIZE_CLASSES = {
  sm: "h-5 px-1.5 text-[11px] gap-1",
  md: "h-6 px-2 text-xs gap-1.5",
  lg: "h-7 px-2.5 text-sm gap-2",
} as const;

const ICON_SIZES = {
  sm: "size-3",
  md: "size-3.5",
  lg: "size-4",
} as const;

/** Compact status label: icon + text, tinted by tone. Never colour alone. */
export function StatusBadge({
  meta,
  className,
  size = "md",
  variant = "filled",
}: {
  meta: StatusMeta;
  className?: string;
  size?: keyof typeof SIZE_CLASSES;
  variant?: "filled" | "outline" | "dot";
}) {
  const Icon = meta.icon;
  const isDot = variant === "dot";
  const isOutline = variant === "outline";

  const baseClasses = cn(
    "inline-flex shrink-0 items-center font-medium whitespace-nowrap",
    isDot ? "gap-1" : "gap-1.5",
    SIZE_CLASSES[size],
  );

  const toneClasses = isOutline
    ? `border text-${meta.tone}-ink bg-transparent border-${meta.tone}/30 hover:bg-${meta.tone}/5`
    : TONE_CLASSES[meta.tone];

  const roundedClasses = isDot ? "rounded-full" : "rounded-sm";

  return (
    <span className={cn(baseClasses, toneClasses, roundedClasses, className)}>
      {!isDot && (
        <Icon
          aria-hidden
          className={cn(ICON_SIZES[size], meta.spin && "animate-spin")}
        />
      )}
      {meta.label}
    </span>
  );
}

export function ToneDot({
  tone,
  className,
  size = "md",
}: {
  tone: Tone;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const color: Record<Tone, string> = {
    neutral: "bg-muted-foreground/60",
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-destructive",
    info: "bg-info",
    brass: "bg-brass",
  };

  const sizes = {
    sm: "size-1.5",
    md: "size-2",
    lg: "size-2.5",
  } as const;

  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 rounded-full", color[tone], sizes[size], className)}
    />
  );
}
