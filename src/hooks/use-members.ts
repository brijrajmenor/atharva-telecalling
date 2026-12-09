"use client";

import { useMemo } from "react";
import { useHotel } from "@/components/providers/hotel-provider";
import type { HotelMember } from "@/lib/domain/types";
import { useRtdbList } from "./use-rtdb";

/** Team members of the current hotel, for assignment pickers and "assigned to" labels. */
export function useMembers() {
  const { hotelId } = useHotel();
  const list = useRtdbList<HotelMember & { id: string }>(hotelId ? `hotelMembers/${hotelId}` : null);
  const members = useMemo(() => [...list.data].sort((a, b) => a.displayName.localeCompare(b.displayName)), [list.data]);
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  return { members, byId, loading: list.loading, nameOf: (uid?: string) => (uid ? (byId.get(uid)?.displayName ?? "Former member") : undefined) };
}
