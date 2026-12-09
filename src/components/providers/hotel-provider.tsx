"use client";

import { onValue, ref } from "firebase/database";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Hotel, HotelMember, HotelSettings, Role } from "@/lib/domain/types";
import { firebase } from "@/lib/firebase/client";
import { useRtdbValue } from "@/hooks/use-rtdb";
import { useAuth } from "./auth-provider";

interface HotelState {
  hotels: Hotel[];
  hotel: Hotel | null;
  hotelId: string | null;
  member: HotelMember | null;
  role: Role | null;
  settings: HotelSettings | null;
  loading: boolean;
  selectHotel: (id: string) => void;
  can: (minimum: Role) => boolean;
  /** Prefix for hotel-scoped API calls: /api/hotels/{id} */
  apiBase: string;
}

const HotelContext = createContext<HotelState | null>(null);
const STORAGE_KEY = "hop.hotelId";
const RANK: Record<Role, number> = { staff: 1, manager: 2, admin: 3 };

export function HotelProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const hotelIds = useMemo(() => Object.keys(profile?.hotels ?? {}).sort(), [profile?.hotels]);
  const idsKey = hotelIds.join(",");
  const [hotelMap, setHotelMap] = useState<Record<string, Hotel>>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() =>
    typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY),
  );

  useEffect(() => {
    if (!idsKey) return;
    const ids = idsKey.split(",");
    const seen = new Set<string>();
    const unsubs = ids.map((id) =>
      onValue(
        ref(firebase().db, `hotels/${id}`),
        (snap) => {
          seen.add(id);
          setHotelMap((prev) => {
            const next = { ...prev };
            if (snap.exists()) next[id] = { ...(snap.val() as Hotel), id };
            else delete next[id];
            return next;
          });
          if (seen.size === ids.length) setLoadedKey(idsKey);
        },
        () => {
          seen.add(id);
          if (seen.size === ids.length) setLoadedKey(idsKey);
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [idsKey]);

  const hotels = useMemo(
    () => hotelIds.map((id) => hotelMap[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)),
    [hotelIds, hotelMap],
  );

  const defaultHotelId = profile?.defaultHotelId;
  const hotelId = useMemo(() => {
    if (selected && hotelIds.includes(selected)) return selected;
    if (defaultHotelId && hotelIds.includes(defaultHotelId)) return defaultHotelId;
    return hotelIds[0] ?? null;
  }, [selected, hotelIds, defaultHotelId]);

  const member = useRtdbValue<HotelMember>(hotelId && user ? `hotelMembers/${hotelId}/${user.uid}` : null);
  const settings = useRtdbValue<HotelSettings>(hotelId ? `settings/${hotelId}` : null);

  const selectHotel = useCallback((id: string) => {
    setSelected(id);
    window.localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const role = member.data?.role ?? null;
  const can = useCallback((minimum: Role) => (role ? RANK[role] >= RANK[minimum] : false), [role]);

  const value = useMemo<HotelState>(
    () => ({
      hotels,
      hotel: hotelId ? (hotelMap[hotelId] ?? null) : null,
      hotelId,
      member: member.data,
      role,
      settings: settings.data,
      loading: (!!idsKey && loadedKey !== idsKey) || member.loading,
      selectHotel,
      can,
      apiBase: hotelId ? `/api/hotels/${hotelId}` : "",
    }),
    [hotels, hotelId, hotelMap, member.data, member.loading, role, settings.data, idsKey, loadedKey, selectHotel, can],
  );
  return <HotelContext.Provider value={value}>{children}</HotelContext.Provider>;
}

export function useHotel(): HotelState {
  const ctx = useContext(HotelContext);
  if (!ctx) throw new Error("useHotel must be used inside <HotelProvider>.");
  return ctx;
}
