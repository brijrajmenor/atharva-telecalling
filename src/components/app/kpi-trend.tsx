"use client";

import { describePoint, seriesSummary, Sparkline, type SparkSeries } from "@/components/charts/sparkline";

/**
 * A KPI tile's trend line and its text summary. KpiStrip loads this on demand, so pages whose
 * tiles have no trend never download the chart library. `onActive` gets the hovered point as
 * text ("12 Mar: 40 calls"), or null when the pointer leaves.
 */
export default function KpiTrend({ trend, onActive }: { trend: SparkSeries; onActive: (text: string | null) => void }) {
  return (
    <>
      <Sparkline
        points={trend.points}
        onActive={(point) => onActive(point ? `${point.label}: ${describePoint(trend, point)}` : null)}
        className="-mx-1"
      />
      <span className="sr-only">{seriesSummary(trend)}</span>
    </>
  );
}
