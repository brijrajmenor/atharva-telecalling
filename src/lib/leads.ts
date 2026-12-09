import type { Lead } from "@/lib/domain/types";
import { fmtDate } from "@/lib/format";

/** One-line summary of a stay request: "24 Dec 2026 – 27 Dec 2026 · 2 adults, 1 child · 1 room". */
export function stayLabel(l: Pick<Lead, "checkInDate" | "checkOutDate" | "adults" | "children" | "rooms">): string | undefined {
  const parts: string[] = [];
  if (l.checkInDate) parts.push(l.checkOutDate ? `${fmtDate(l.checkInDate)} – ${fmtDate(l.checkOutDate)}` : `from ${fmtDate(l.checkInDate)}`);
  const party = [l.adults ? `${l.adults} adult${l.adults > 1 ? "s" : ""}` : "", l.children ? `${l.children} child${l.children > 1 ? "ren" : ""}` : ""]
    .filter(Boolean)
    .join(", ");
  if (party) parts.push(party);
  if (l.rooms) parts.push(`${l.rooms} room${l.rooms > 1 ? "s" : ""}`);
  return parts.length ? parts.join(" · ") : undefined;
}
