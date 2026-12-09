"use client";

import { useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import type { TrendPoint } from "@/lib/metrics";
import { cn } from "@/lib/utils";

/** A trend series plus how to say one of its values in words. */
export interface SparkSeries {
  points: TrendPoint[];
  /** One point's value as a phrase, e.g. "12 calls". */
  format: (value: number) => string;
  /** Phrase for a point with no value, e.g. "no answered calls". */
  empty?: string;
}

export function describePoint(series: SparkSeries, point: TrendPoint): string {
  return point.value === null ? (series.empty ?? "no data") : series.format(point.value);
}

/** One sentence for screen readers: first, latest and highest values. */
export function seriesSummary(series: SparkSeries): string {
  const known = series.points.filter((p) => p.value !== null);
  if (!known.length) return "";
  const first = known[0];
  const latest = known[known.length - 1];
  const peak = known.reduce((a, b) => (b.value! > a.value! ? b : a));
  return `Trend from ${first.label} (${describePoint(series, first)}) to ${latest.label} (${describePoint(series, latest)}); highest ${peak.label} (${describePoint(series, peak)}).`;
}

function lastIndexWithValue(points: TrendPoint[]): number {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].value !== null) return i;
  return -1;
}

/**
 * A small trend line for stat tiles and table rows, after the 21st.dev "KPI Tile" and
 * "Spark Table" previews, drawn with Recharts like the app's other charts.
 *
 * - The line is de-emphasised; the latest point carries the accent, with a ring in the
 *   surface colour so it stays distinct where it sits on the line.
 * - The y-axis starts at zero, so a small change in a count doesn't look like a cliff.
 * - Hover shows a crosshair, and `onActive` reports the hovered point so the parent can print
 *   it in place. A floating tooltip would be clipped by the rounded containers these sit in.
 * - It is hidden from assistive tech; parents give a text summary, and the daily chart on the
 *   dashboard has a table view with every value.
 */
export function Sparkline({
  points,
  onActive,
  height = 28,
  className,
}: {
  points: TrendPoint[];
  onActive?: (point: TrendPoint | null) => void;
  height?: number;
  className?: string;
}) {
  const last = lastIndexWithValue(points);
  if (last < 0) return <div aria-hidden className={className} style={{ height }} />;

  return (
    <div aria-hidden className={className} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={points}
          margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
          accessibilityLayer={false}
          onMouseMove={(state) => {
            const i = Number(state.activeTooltipIndex);
            onActive?.(Number.isInteger(i) ? (points[i] ?? null) : null);
          }}
          onMouseLeave={() => onActive?.(null)}
        >
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip content={() => null} cursor={{ stroke: "var(--border)", strokeWidth: 1 }} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="value"
            stroke="var(--muted-foreground)"
            strokeOpacity={0.75}
            strokeWidth={1.5}
            connectNulls={false}
            isAnimationActive={false}
            activeDot={{ r: 3, fill: "var(--foreground)", stroke: "var(--card)", strokeWidth: 1.5 }}
            dot={(props: { cx?: number; cy?: number; index?: number }) =>
              props.index === last && props.cx != null && props.cy != null ? (
                <circle key="latest" cx={props.cx} cy={props.cy} r={3} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
              ) : (
                <g key={props.index} />
              )
            }
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * A table-row trend, after the 21st.dev "Spark Table": the line with a readout beside it that
 * shows the latest point and follows the pointer. Sits above a row's link overlay so hovering
 * the line reads values instead of following the link.
 */
export function SparklineCell({ series, className }: { series: SparkSeries; className?: string }) {
  const [active, setActive] = useState<TrendPoint | null>(null);
  const latest = series.points[series.points.length - 1];
  const shown = active ?? latest;
  return (
    <span className={cn("relative z-10 flex items-center gap-3", className)}>
      <Sparkline points={series.points} onActive={setActive} className="w-20 shrink-0 sm:w-24" />
      {shown && (
        // The readout needs room: shown where the table is full width (sm–lg) or wide (xl+).
        <span aria-hidden className={cn("hidden w-24 truncate text-xs tabular sm:inline lg:hidden xl:inline", active ? "text-foreground" : "text-muted-foreground")}>
          {shown.label}: {describePoint(series, shown)}
        </span>
      )}
      <span className="sr-only">{seriesSummary(series)}</span>
    </span>
  );
}
