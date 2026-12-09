"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import type { DailyPoint } from "@/lib/metrics";
import { fmtNumber, fmtPercent } from "@/lib/format";

const SERIES = [
  { key: "connected", label: "Connected", color: "var(--chart-1)" },
  { key: "notConnected", label: "Not connected", color: "var(--chart-2)" },
] as const;

export function ChartLegend({ items }: { items: readonly { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {items.map((s) => (
        <li key={s.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

function DailyTooltip({ active, payload }: Pick<TooltipContentProps<ValueType, NameType>, "active" | "payload">) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as DailyPoint;
  return (
    <div className="min-w-40 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm">
      <p className="mb-1.5 font-medium">{p.label}</p>
      <dl className="space-y-1">
        {SERIES.map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-4">
            <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className="size-2 rounded-[2px]" style={{ background: s.color }} />
              {s.label}
            </dt>
            <dd className="font-medium tabular">{fmtNumber(p[s.key])}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 border-t pt-1">
          <dt className="text-muted-foreground">Connect rate</dt>
          <dd className="font-medium tabular">{fmtPercent(p.connected, p.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Completed calls per day, split by whether the guest answered. */
export function DailyCallsChart({ data, showTable }: { data: DailyPoint[]; showTable: boolean }) {
  if (showTable) {
    return (
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Completed calls per day</caption>
          <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Day</th>
              <th scope="col" className="py-2 text-right font-medium">Connected</th>
              <th scope="col" className="py-2 text-right font-medium">Not connected</th>
              <th scope="col" className="py-2 text-right font-medium">Connect rate</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {[...data].reverse().map((p) => (
              <tr key={p.day} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">{p.label}</th>
                <td className="py-1.5 text-right">{fmtNumber(p.connected)}</td>
                <td className="py-1.5 text-right">{fmtNumber(p.notConnected)}</td>
                <td className="py-1.5 text-right">{fmtPercent(p.connected, p.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="h-64 w-full" role="img" aria-label="Bar chart of completed calls per day, split into connected and not connected. Use “Table” for the values.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -8 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            minTickGap={20}
            interval="preserveStartEnd"
          />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={(props) => <DailyTooltip active={props.active} payload={props.payload} />} />
          <Bar dataKey="connected" stackId="calls" fill={SERIES[0].color} maxBarSize={22} isAnimationActive={false} stroke="var(--card)" strokeWidth={1} />
          <Bar
            dataKey="notConnected"
            stackId="calls"
            fill={SERIES[1].color}
            maxBarSize={22}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
            stroke="var(--card)"
            strokeWidth={1}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export const DAILY_SERIES = SERIES;
