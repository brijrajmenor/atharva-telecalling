"use client";

import dynamic from "next/dynamic";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useState } from "react";
import type { SparkSeries } from "@/components/charts/sparkline";
import type { KpiDelta } from "@/lib/metrics";
import { cn } from "@/lib/utils";

export type KpiTrend = SparkSeries;

// The trend line pulls in the chart library, so it loads only when a tile has a trend. The
// placeholder matches the sparkline's 28px height (h-7), so nothing moves when it arrives.
const TrendLine = dynamic(() => import("./kpi-trend"), {
  ssr: false,
  loading: () => <div aria-hidden className="-mx-1 h-7" />,
});

export interface Kpi {
  label: string;
  value: React.ReactNode;
  /** Context under the figure, e.g. "of 1,204 attempts". */
  caption?: React.ReactNode;
  emphasis?: boolean;
  /** Change against the comparison period. Null or absent hides the chip. */
  delta?: KpiDelta | null;
  trend?: KpiTrend;
}

// Colour follows whether the change is good news, never the direction alone; the arrow and
// sign carry direction, so the chip never relies on colour.
const TONE: Record<KpiDelta["tone"], string> = {
  positive: "text-success-ink",
  negative: "text-destructive-ink",
  neutral: "text-muted-foreground",
};
const DIRECTION_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;

function KpiTile({ kpi, loading, comparison }: { kpi: Kpi; loading?: boolean; comparison?: string }) {
  // The hovered trend point, already written out ("12 Mar: 40 calls").
  const [active, setActive] = useState<string | null>(null);
  const DeltaIcon = kpi.delta ? DIRECTION_ICON[kpi.delta.direction] : null;

  return (
    <div className="-mt-px -ml-px flex min-w-0 flex-col gap-1 border-t border-l px-4 py-4 sm:px-5">
      <dt className="truncate text-xs text-muted-foreground">{kpi.label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {/* Standalone figures use proportional numerals; tabular spacing looks loose at this size. */}
        <span
          className={cn(
            "font-heading text-figure font-medium tracking-[-0.02em]",
            kpi.emphasis && "text-primary",
            loading && "animate-pulse text-muted-foreground/40",
          )}
        >
          {loading ? "—" : kpi.value}
        </span>
        {kpi.delta && DeltaIcon && !loading && (
          <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium whitespace-nowrap tabular", TONE[kpi.delta.tone])}>
            <DeltaIcon aria-hidden className="size-3.5" />
            {kpi.delta.text}
            {comparison && <span className="sr-only"> compared with {comparison}</span>}
          </span>
        )}
      </dd>
      {(kpi.caption || active) && !loading && (
        <dd className="truncate text-xs text-muted-foreground tabular">
          {active && kpi.trend ? (
            <span className="text-foreground">{active}</span>
          ) : (
            kpi.caption
          )}
        </dd>
      )}
      {kpi.trend && !loading && (
        <dd className="mt-auto pt-2">
          <TrendLine trend={kpi.trend} onActive={setActive} />
        </dd>
      )}
    </div>
  );
}

/**
 * Headline figures as a single ruled ledger rather than a row of identical cards. Each tile
 * follows the 21st.dev "KPI Tile" anatomy (figure, change chip, trend line) restyled to the
 * Netcreators Voice tokens: display-serif figures, hairline rules, a muted sparkline with an accent tip.
 */
export function KpiStrip({
  items,
  className,
  loading,
  comparison,
  note,
}: {
  items: Kpi[];
  className?: string;
  loading?: boolean;
  /** What the changes compare with, read to screen readers with each chip ("the previous 30 days"). */
  comparison?: string;
  /** A line under the strip, e.g. naming the comparison period. */
  note?: React.ReactNode;
}) {
  const strip = (
    <dl
      className={cn(
        "grid grid-cols-2 overflow-hidden rounded-lg border bg-card sm:grid-cols-3",
        items.length >= 4 && "lg:grid-cols-4",
        items.length >= 5 && "xl:grid-cols-5",
        items.length >= 6 && "xl:grid-cols-6",
        className,
      )}
    >
      {items.map((kpi) => (
        <KpiTile key={kpi.label} kpi={kpi} loading={loading} comparison={comparison} />
      ))}
    </dl>
  );
  if (!note || loading) return strip;
  return (
    <div className="space-y-2">
      {strip}
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
