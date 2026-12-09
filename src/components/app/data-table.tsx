"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtNumber } from "@/lib/format";
import { pageItems } from "@/lib/pagination";
import { cn } from "@/lib/utils";

export interface Column<T> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number | undefined | null;
  className?: string;
  align?: "left" | "right";
  /** Hide on narrow screens. */
  hideBelow?: "sm" | "md" | "lg" | "xl";
  /** The cell that links the row (made fully clickable via an overlay). */
  primary?: boolean;
}

const HIDE: Record<NonNullable<Column<unknown>["hideBelow"]>, string> = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

type SortState = { id: string; dir: "asc" | "desc" } | null;

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  rowHref,
  loading,
  empty,
  initialSort = null,
  pageSize = 25,
  caption,
  selection,
  className,
}: {
  rows: T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  rowHref?: (row: T) => string;
  loading?: boolean;
  empty?: React.ReactNode;
  initialSort?: SortState;
  pageSize?: number;
  /** Screen-reader description of the table. */
  caption: string;
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void; isSelectable?: (row: T) => boolean };
  className?: string;
}) {
  const [sort, setSort] = useState<SortState>(initialSort);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sortValue) return rows;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (av === bv) return 0;
      if (av === undefined || av === null || av === "") return 1;
      if (bv === undefined || bv === null || bv === "") return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * factor;
      return String(av).localeCompare(String(bv), "en", { numeric: true, sensitivity: "base" }) * factor;
    });
  }, [rows, columns, sort]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const visible = sorted.slice(current * pageSize, current * pageSize + pageSize);

  const selectableVisible = selection ? visible.filter((r) => selection.isSelectable?.(r) ?? true) : [];
  const allVisibleSelected = !!selection && selectableVisible.length > 0 && selectableVisible.every((r) => selection.selected.has(getRowId(r)));
  const someVisibleSelected = !!selection && selectableVisible.some((r) => selection.selected.has(getRowId(r)));

  function toggleSort(col: Column<T>) {
    if (!col.sortValue) return;
    setPage(0);
    setSort((prev) => (prev?.id === col.id ? (prev.dir === "asc" ? { id: col.id, dir: "desc" } : null) : { id: col.id, dir: "asc" }));
  }

  function toggleAll(checked: boolean) {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const r of selectableVisible) {
      if (checked) next.add(getRowId(r));
      else next.delete(getRowId(r));
    }
    selection.onChange(next);
  }

  function toggleOne(id: string, checked: boolean) {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (checked) next.add(id);
    else next.delete(id);
    selection.onChange(next);
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div className="relative w-full overflow-x-auto">
        <table className="w-full caption-bottom border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b">
              {selection && (
                <th scope="col" className="w-10 py-2.5 pr-0 pl-4 sm:pl-5">
                  <Checkbox
                    aria-label="Select all rows on this page"
                    checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                    onCheckedChange={(v) => toggleAll(v === true)}
                    disabled={!selectableVisible.length}
                  />
                </th>
              )}
              {columns.map((col, i) => {
                const active = sort?.id === col.id;
                const SortIcon = active ? (sort!.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "h-10 px-3 text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground",
                      i === 0 && !selection && "pl-4 sm:pl-5",
                      i === columns.length - 1 && "pr-4 sm:pr-5",
                      col.align === "right" && "text-right",
                      col.hideBelow && HIDE[col.hideBelow],
                      col.className,
                    )}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={cn(
                          "-mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                          active && "text-foreground",
                          col.align === "right" && "flex-row-reverse",
                        )}
                      >
                        {col.header}
                        <SortIcon aria-hidden className={cn("size-3", !active && "opacity-40")} />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={`s${i}`} className="border-b last:border-0">
                  {selection && <td className="py-3 pl-4 sm:pl-5" />}
                  {columns.map((col, j) => (
                    <td key={col.id} className={cn("px-3 py-3", j === 0 && !selection && "pl-4 sm:pl-5", col.hideBelow && HIDE[col.hideBelow])}>
                      <Skeleton className={cn("h-4", j === 0 ? "w-36" : "w-20")} />
                    </td>
                  ))}
                </tr>
              ))}
            {!loading &&
              visible.map((row) => {
                const id = getRowId(row);
                const href = rowHref?.(row);
                const selectable = selection ? (selection.isSelectable?.(row) ?? true) : false;
                const isSelected = selection?.selected.has(id) ?? false;
                return (
                  <tr
                    key={id}
                    data-state={isSelected ? "selected" : undefined}
                    className={cn(
                      "relative border-b transition-colors last:border-0 data-[state=selected]:bg-accent/60",
                      href && "hover:bg-muted/60 has-[a[data-row-link]:focus-visible]:bg-muted/60",
                    )}
                  >
                    {selection && (
                      <td className="relative z-10 w-10 py-2.5 pr-0 pl-4 sm:pl-5">
                        <Checkbox
                          aria-label="Select row"
                          checked={isSelected}
                          disabled={!selectable}
                          onCheckedChange={(v) => toggleOne(id, v === true)}
                        />
                      </td>
                    )}
                    {columns.map((col, i) => (
                      <td
                        key={col.id}
                        className={cn(
                          "px-3 py-2.5 align-middle",
                          i === 0 && !selection && "pl-4 sm:pl-5",
                          i === columns.length - 1 && "pr-4 sm:pr-5",
                          col.align === "right" && "text-right tabular",
                          col.hideBelow && HIDE[col.hideBelow],
                          col.className,
                        )}
                      >
                        {col.primary && href ? (
                          <Link
                            href={href}
                            data-row-link
                            className="font-medium outline-none after:absolute after:inset-0 after:content-[''] hover:underline hover:underline-offset-4 focus-visible:underline"
                          >
                            {col.cell(row)}
                          </Link>
                        ) : (
                          col.cell(row)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && empty}
      {!loading && rows.length > pageSize && (
        // Footer after the 21st.dev "Data Table": a "Showing" range and numbered pages.
        <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
          <span className="tabular" aria-live="polite">
            Showing {fmtNumber(current * pageSize + 1)}–{fmtNumber(Math.min(sorted.length, (current + 1) * pageSize))} of {fmtNumber(sorted.length)}
          </span>
          <nav aria-label="Pages" className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Previous page">
              <ChevronLeft />
            </Button>
            <span className="hidden items-center gap-1 sm:flex">
              {pageItems(current, pageCount).map((item, i) =>
                item === "gap" ? (
                  <span key={`gap-${i}`} aria-hidden className="w-7 text-center">
                    …
                  </span>
                ) : (
                  <Button
                    key={item}
                    variant={item === current ? "outline" : "ghost"}
                    size="icon-sm"
                    onClick={() => setPage(item)}
                    aria-label={`Page ${item + 1}`}
                    aria-current={item === current ? "page" : undefined}
                    className={cn("text-xs tabular", item === current ? "font-semibold text-foreground" : "text-muted-foreground")}
                  >
                    {item + 1}
                  </Button>
                ),
              )}
            </span>
            <span className="px-1 tabular sm:hidden">
              {current + 1} / {pageCount}
            </span>
            <Button variant="ghost" size="icon-sm" onClick={() => setPage(current + 1)} disabled={current >= pageCount - 1} aria-label="Next page">
              <ChevronRight />
            </Button>
          </nav>
        </div>
      )}
    </div>
  );
}
