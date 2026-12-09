import { ConciergeBell } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-8 place-items-center rounded-md bg-primary text-primary-foreground", className)}>
      <ConciergeBell aria-hidden className="size-4" />
    </span>
  );
}

export function Brand({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "grid place-items-center rounded-md bg-primary text-primary-foreground",
          size === "lg" ? "size-10" : "size-8",
        )}
      >
        <ConciergeBell aria-hidden className={size === "lg" ? "size-5" : "size-4"} />
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn("font-heading font-medium tracking-[-0.01em]", size === "lg" ? "text-2xl" : "text-[1.0625rem]")}>
          Netcreators Voice
        </span>
        <span className="mt-1 text-[0.625rem] font-medium tracking-[0.14em] text-muted-foreground uppercase">Outbound calls</span>
      </span>
    </span>
  );
}
