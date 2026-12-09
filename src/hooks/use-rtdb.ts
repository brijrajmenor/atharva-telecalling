"use client";

import {
  endAt as qEndAt,
  equalTo as qEqualTo,
  limitToLast as qLimitToLast,
  onValue,
  orderByChild as qOrderByChild,
  query,
  ref,
  startAt as qStartAt,
  type QueryConstraint,
} from "firebase/database";
import { useEffect, useMemo, useState } from "react";
import { firebase } from "@/lib/firebase/client";

export interface RtdbState<T> {
  data: T;
  loading: boolean;
  error: Error | null;
}

/** Live value at a path. Pass null to skip (e.g. while the hotel is unknown). */
export function useRtdbValue<T>(path: string | null): RtdbState<T | null> {
  const [state, setState] = useState<RtdbState<T | null> & { path: string | null }>({ data: null, loading: !!path, error: null, path });
  useEffect(() => {
    if (!path) return;
    return onValue(
      ref(firebase().db, path),
      (snap) => setState({ data: (snap.val() as T) ?? null, loading: false, error: null, path }),
      (error) => setState({ data: null, loading: false, error, path }),
    );
  }, [path]);
  // Stale data from a previous path is never shown.
  if (state.path !== path) return { data: null, loading: !!path, error: null };
  return state;
}

export interface ListOptions {
  orderByChild?: string;
  equalTo?: string | number | boolean;
  startAt?: number | string;
  endAt?: number | string;
  limitToLast?: number;
}

/**
 * Live list of children under a path, returned as an array with `id` set from the key.
 * Sorting for display is done by the caller.
 */
export function useRtdbList<T extends { id?: string }>(path: string | null, options: ListOptions = {}): RtdbState<T[]> {
  const key = JSON.stringify(options);
  const opts = useMemo(() => JSON.parse(key) as ListOptions, [key]);
  const token = path ? `${path}?${key}` : null;
  const [state, setState] = useState<RtdbState<T[]> & { token: string | null }>({ data: [], loading: !!path, error: null, token });

  useEffect(() => {
    if (!path || !token) return;
    const constraints: QueryConstraint[] = [];
    if (opts.orderByChild) constraints.push(qOrderByChild(opts.orderByChild));
    if (opts.equalTo !== undefined) constraints.push(qEqualTo(opts.equalTo));
    if (opts.startAt !== undefined) constraints.push(qStartAt(opts.startAt));
    if (opts.endAt !== undefined) constraints.push(qEndAt(opts.endAt));
    if (opts.limitToLast) constraints.push(qLimitToLast(opts.limitToLast));
    return onValue(
      query(ref(firebase().db, path), ...constraints),
      (snap) => {
        const rows: T[] = [];
        snap.forEach((child) => {
          rows.push({ ...(child.val() as T), id: child.key ?? undefined });
        });
        setState({ data: rows, loading: false, error: null, token });
      },
      (error) => setState({ data: [], loading: false, error, token }),
    );
  }, [path, token, opts]);

  if (state.token !== token) return { data: [], loading: !!path, error: null };
  return state;
}
