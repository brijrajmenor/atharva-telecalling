"use client";

import { ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * Table toolbar adapted from the 21st.dev "Data Table Toolbar" (@skovhm) and "Filter Toolbar"
 * (@kuratlielia): a search field, faceted filter menus that show their active count, actions on
 * the right, and a selection bar that replaces the toolbar's meaning while rows are selected.
 */

export function TableSearch({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn("relative w-full sm:w-64", className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        className="h-8 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="Clear search"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function FacetFilter<T extends string>({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; count?: number }[];
  selected: T[];
  onChange: (next: T[]) => void;
}) {
  const active = selected.length > 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className={cn("h-8 gap-1.5 border-dashed", active && "border-solid")}>
          <ListFilter aria-hidden />
          {label}
          {active && (
            <span className="ml-0.5 rounded-sm bg-accent px-1.5 text-[0.6875rem] font-medium text-accent-foreground tabular-nums">
              {selected.length}
            </span>
          )}
          {active && <span className="sr-only">filters applied</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Filter by {label.toLowerCase()}</DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            checked={selected.includes(o.value)}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(checked) =>
              onChange(checked ? [...selected, o.value] : selected.filter((v) => v !== o.value))
            }
          >
            <span className="flex-1 truncate">{o.label}</span>
            {o.count !== undefined && <span className="ml-3 text-xs text-muted-foreground tabular-nums">{fmtNumber(o.count)}</span>}
          </DropdownMenuCheckboxItem>
        ))}
        {active && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])} className="justify-center text-xs">
              Clear filter
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TableToolbar({
  children,
  actions,
  resultCount,
  totalCount,
  onReset,
  className,
}: {
  /** Search and filters. */
  children: React.ReactNode;
  actions?: React.ReactNode;
  resultCount?: number;
  totalCount?: number;
  /** Shown when any filter is active. */
  onReset?: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {onReset && (
          <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={onReset}>
            Reset
            <X aria-hidden />
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        {resultCount !== undefined && totalCount !== undefined && (
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {resultCount === totalCount ? `${fmtNumber(totalCount)} total` : `${fmtNumber(resultCount)} of ${fmtNumber(totalCount)}`}
          </p>
        )}
        {actions}
      </div>
    </div>
  );
}

export function SelectionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children?: React.ReactNode;
}) {
  if (!count) return null;
  return (
    <div
      role="region"
      aria-label="Selected rows"
      className="flex flex-wrap items-center gap-2 rounded-md border border-primary/25 bg-accent/60 px-3 py-1.5"
    >
      <p className="text-sm font-medium tabular-nums" aria-live="polite">
        {fmtNumber(count)} selected
      </p>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {children}
        <Button variant="ghost" size="sm" className="h-7" onClick={onClear}>
          Clear selection
        </Button>
      </div>
    </div>
  );
}
