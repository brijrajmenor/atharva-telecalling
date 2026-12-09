"use client";

import { Building2, Check, ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHotel } from "@/components/providers/hotel-provider";
import { cn } from "@/lib/utils";
import { DemoBadge } from "./demo-badge";
import { RailTooltip } from "./rail-tooltip";

export function HotelSwitcher({ className, collapsed }: { className?: string; collapsed?: boolean }) {
  const { hotels, hotel, selectHotel } = useHotel();
  const single = hotels.length <= 1;

  if (collapsed) {
    const mark = (
      <span className="grid size-9 place-items-center rounded-md border bg-background/60 font-heading text-sm font-medium">
        {(hotel?.name ?? "?").slice(0, 1)}
      </span>
    );
    if (single) {
      return (
        <RailTooltip label={hotel?.name ?? "No hotel"}>
          <span tabIndex={0} className={cn("rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}>
            {mark}
            <span className="sr-only">Property: {hotel?.name ?? "none"}</span>
          </span>
        </RailTooltip>
      );
    }
  }

  const label = (
    <span className="flex min-w-0 flex-1 flex-col text-left">
      <span className="text-[0.6875rem] text-muted-foreground">Property</span>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-sm font-medium">{hotel?.name ?? "No hotel"}</span>
      </span>
    </span>
  );

  if (single) {
    return (
      <div className={cn("flex items-center gap-2.5 rounded-md border bg-background/60 px-2.5 py-2", className)}>
        <Building2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {label}
        {hotel?.demo && <DemoBadge />}
      </div>
    );
  }

  return (
    <DropdownMenu>
      <RailTooltip label={collapsed ? `Switch property (${hotel?.name ?? "none"})` : undefined}>
        <DropdownMenuTrigger
          className={cn(
            "flex items-center gap-2.5 rounded-md transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            collapsed ? "size-9 justify-center" : "w-full border bg-background/60 px-2.5 py-2 hover:bg-background",
            className,
          )}
          aria-label={`Switch property. Current: ${hotel?.name ?? "none"}`}
        >
          {collapsed ? (
            <span className="grid size-9 place-items-center rounded-md border bg-background/60 font-heading text-sm font-medium hover:bg-background">
              {(hotel?.name ?? "?").slice(0, 1)}
            </span>
          ) : (
            <>
              <Building2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              {label}
              <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </>
          )}
        </DropdownMenuTrigger>
      </RailTooltip>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "bottom"} className="min-w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Your properties</DropdownMenuLabel>
        {hotels.map((h) => (
          <DropdownMenuItem key={h.id} onSelect={() => selectHotel(h.id)}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{h.name}</span>
              {h.city && <span className="truncate text-xs text-muted-foreground">{h.city}</span>}
            </span>
            {h.id === hotel?.id && <Check aria-hidden className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
