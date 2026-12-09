import { Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** Inline callout for context the user should read before acting. Icon + text, never colour alone. */
export function Notice({
  tone,
  children,
  icon,
  className,
}: {
  tone: "info" | "warning" | "danger";
  children: React.ReactNode;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  className?: string;
}) {
  const Icon = icon ?? (tone === "info" ? Info : TriangleAlert);
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn(
        "flex gap-2.5 rounded-md border px-3 py-2.5 text-sm",
        tone === "info" && "border-info/30 bg-info/6 text-foreground",
        tone === "warning" && "border-warning/40 bg-warning/8 text-foreground",
        tone === "danger" && "border-destructive/40 bg-destructive/6 text-foreground",
        className,
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "info" && "text-info-ink",
          tone === "warning" && "text-warning-ink",
          tone === "danger" && "text-destructive-ink",
        )}
      />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}
