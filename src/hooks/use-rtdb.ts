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
import { useCallback, useEffect, useMemo, useState } from "react";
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

export interface LatestListOptions {
  /** Indexed child that orders the list; the rows with the highest values are loaded. */
  orderByChild: string;
  equalTo?: string | number | boolean;
  /** Rows loaded at first and added by each loadMore(). Default 500. */
  pageSize?: number;
}

export interface LatestListState<T> extends RtdbState<T[]> {
  /** How many rows were asked for. */
  limit: number;
  /** The limit was reached, so older rows may exist that are not loaded. */
  capped: boolean;
  /** A bigger page is loading; `data` still holds the rows already shown. */
  loadingMore: boolean;
  loadMore: () => void;
}

/**
 * Live list of the latest rows under a path (limitToLast on an indexed child), with a
 * "load more" that raises the limit. While a bigger page loads, the rows already shown stay
 * on screen instead of blanking the list. The limit resets when the path or query changes.
 */
export function useRtdbLatest<T extends { id?: string }>(path: string | null, options: LatestListOptions): LatestListState<T> {
  const pageSize = options.pageSize ?? 500;
  const base = path ? `${path}?${JSON.stringify([options.orderByChild, options.equalTo ?? null])}` : null;

  const [limitState, setLimitState] = useState({ base, limit: pageSize });
  let limit = limitState.limit;
  if (limitState.base !== base) {
    limit = pageSize;
    setLimitState({ base, limit });
  }

  const list = useRtdbList<T>(path, { orderByChild: options.orderByChild, equalTo: options.equalTo, limitToLast: limit });

  // Last settled result for this query, shown while a bigger page loads.
  const [settled, setSettled] = useState<{ base: string | null; limit: number; state: RtdbState<T[]> } | null>(null);
  if (!list.loading && (settled?.base !== base || settled.state !== list)) {
    setSettled({ base, limit, state: list });
  }
  const loadingMore = list.loading && settled?.base === base;
  const shown = loadingMore && settled ? settled.state : list;
  const shownLimit = loadingMore && settled ? settled.limit : limit;

  const loadMore = useCallback(() => {
    setLimitState((s) => ({ base: s.base, limit: s.limit + pageSize }));
  }, [pageSize]);

  return {
    data: shown.data,
    loading: list.loading && !loadingMore,
    error: shown.error,
    limit,
    capped: shown.data.length >= shownLimit,
    loadingMore,
    loadMore,
  };
}
