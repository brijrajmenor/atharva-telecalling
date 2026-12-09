import { cn } from "@/lib/utils";

/**
 * The one surface used for grouped content: a hairline-bordered sheet on the
 * linen background. No shadows; hierarchy comes from type and spacing.
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
  flush,
  variant = "default",
  style,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
  /** Body without padding (tables, lists that run edge to edge). */
  flush?: boolean;
  /** Panel visual variant. */
  variant?: "default" | "elevated" | "subtle" | "gradient";
  style?: React.CSSProperties;
}) {
  const headingId = id ? `${id}-title` : undefined;

  const variantClasses = {
    default: "rounded-lg border bg-card text-card-foreground shadow-[var(--panel-shadow)]",
    elevated: "rounded-lg border bg-card text-card-foreground shadow-[var(--panel-shadow-hover)] hover:shadow-xl transition-shadow duration-300",
    subtle: "rounded-lg border-[var(--panel-border)] bg-transparent text-card-foreground",
    gradient: "rounded-lg bg-gradient-to-br from-card via-card to-[color-mix(in_oklch,var(--muted)_30%,var(--card))] border-[var(--panel-border)] text-card-foreground",
  };

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn(variantClasses[variant], className)}
      style={style}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0 space-y-0.5">
            {title && (
              <h2 id={headingId} className="text-sm font-semibold tracking-[-0.005em]">
                {title}
              </h2>
            )}
            {description && <p className="text-[0.8125rem] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && "px-4 py-4 sm:px-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Definition list for record details: label / value pairs in a responsive grid. */
export function DetailList({
  items,
  className,
  columns = 2,
}: {
  items: { label: string; value: React.ReactNode; hidden?: boolean }[];
  className?: string;
  columns?: 1 | 2 | 3;
}) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-4",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {items
        .filter((i) => !i.hidden)
        .map((item) => (
          <div key={item.label} className="min-w-0 space-y-0.5">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="text-sm break-words">{item.value ?? <span className="text-muted-foreground">—</span>}</dd>
          </div>
        ))}
    </dl>
  );
}
