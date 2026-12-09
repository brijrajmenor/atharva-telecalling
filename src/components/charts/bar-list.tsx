import { fmtNumber, fmtPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Ranked horizontal bars in plain HTML: label, bar and value on one row. The value is
 * always printed, so the list doubles as its own table view.
 */
export function BarList({
  items,
  total,
  color = "var(--chart-1)",
  className,
  label,
}: {
  items: { key: string; label: React.ReactNode; value: number; href?: string; icon?: React.ReactNode }[];
  total?: number;
  color?: string;
  className?: string;
  label: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const sum = total ?? items.reduce((a, b) => a + b.value, 0);
  return (
    <ul aria-label={label} className={cn("space-y-2.5", className)}>
      {items.map((item) => (
        <li key={item.key} className="group/bar space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              {item.icon}
              {item.label}
            </span>
            <span className="shrink-0 tabular">
              <span className="font-medium">{fmtNumber(item.value)}</span>
              <span className="ml-1.5 text-xs text-muted-foreground">{fmtPercent(item.value, sum)}</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-out group-hover/bar:opacity-85"
              style={{ width: `${(item.value / max) * 100}%`, background: color, minWidth: item.value ? 4 : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
