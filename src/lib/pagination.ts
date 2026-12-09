/** Page indexes to show as buttons: first, last, and the current page's neighbours, with gaps. */
export function pageItems(current: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const pages = new Set([0, count - 1, current - 1, current, current + 1]);
  if (current <= 2) for (const p of [1, 2, 3]) pages.add(p);
  if (current >= count - 3) for (const p of [count - 4, count - 3, count - 2]) pages.add(p);
  const sorted = [...pages].filter((p) => p >= 0 && p < count).sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    // An ellipsis takes a slot, so a gap of exactly one page shows that page instead.
    if (i > 0 && p - prev === 2) items.push(prev + 1);
    else if (i > 0 && p - prev > 2) items.push("gap");
    items.push(p);
  });
  return items;
}
