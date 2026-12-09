import { FlaskConical } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Marks records created by the seed script. Demo data is never sent to Sarvam. */
export function DemoBadge({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "inline-flex h-5 items-center gap-1 rounded-sm border border-dashed border-brass/60 px-1.5 text-[0.6875rem] font-medium text-brass-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            className,
          )}
        >
          <FlaskConical aria-hidden className="size-3" />
          Demo
        </span>
      </TooltipTrigger>
      <TooltipContent>Sample data from the seed script — not a real customer or call.</TooltipContent>
    </Tooltip>
  );
}
