"use client";

import { History, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Says that a list holds only its latest rows, and loads older ones. Sits under a table's
 * toolbar, so it is in view while searching: search and filters only see loaded rows.
 */
export function LoadMoreNote({
  shown,
  noun,
  step,
  loading,
  onLoadMore,
  className,
}: {
  /** Rows loaded so far. */
  shown: number;
  /** Plural noun for the rows, e.g. "guests". */
  noun: string;
  /** Rows each click adds. */
  step: number;
  loading: boolean;
  onLoadMore: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground", className)}>
      <p aria-live="polite" className="tabular-nums">
        Showing the latest {fmtNumber(shown)} {noun}. Search, filters and counts cover these only.
      </p>
      <Button variant="outline" size="xs" onClick={onLoadMore} disabled={loading}>
        {loading ? <LoaderCircle aria-hidden className="animate-spin" /> : <History aria-hidden />}
        {loading ? "Loading…" : `Load ${fmtNumber(step)} more`}
      </Button>
    </div>
  );
}
