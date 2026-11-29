import { DependencyList, useCallback, useEffect, useRef, useState } from 'react';

export interface PaginatedResult<T> {
  items: T[];
  hasMore: boolean;
}

export interface PaginatedFetchParams<T> {
  offset: number;
  limit: number;
  lastItem?: T;
}

interface UsePaginatedListOptions<T> {
  fetcher: (params: PaginatedFetchParams<T>) => Promise<PaginatedResult<T>>;
  pageSize?: number;
  maxItems?: number;
  enabled?: boolean;
  deps?: DependencyList;
}

/**
 * Reusable pagination hook for FlatList infinite scrolling and pull-to-refresh.
 * Protects against duplicate onEndReached triggers and stale out-of-order responses.
 */
export function usePaginatedList<T>({
  fetcher,
  pageSize = 20,
  maxItems = 120,
  enabled = true,
  deps = [],
}: UsePaginatedListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetcherRef = useRef(fetcher);
  const itemsRef = useRef<T[]>(items);
  const loadingMoreRef = useRef(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const loadInitial = useCallback(
    async (isRefresh = false) => {
      if (!enabled) return;
      const reqId = ++requestIdRef.current;
      loadingMoreRef.current = false;
      setError(null);
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await fetcherRef.current({ offset: 0, limit: pageSize });
        if (reqId !== requestIdRef.current) return;
        setItems(result.items);
        itemsRef.current = result.items;
        setHasMore(result.hasMore);
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        setError(err instanceof Error ? err.message : 'Chargement impossible.');
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [enabled, pageSize]
  );

  const loadMore = useCallback(async () => {
    if (!enabled || !hasMore || loading || refreshing || loadingMoreRef.current) return;
    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const current = itemsRef.current;
      const result = await fetcherRef.current({
        offset: current.length,
        limit: pageSize,
        lastItem: current[current.length - 1],
      });
      if (reqId !== requestIdRef.current) return;
      const reachedCap = maxItems > 0 && current.length + result.items.length >= maxItems;
      setItems((prev) => {
        const merged = [...prev, ...result.items];
        return maxItems > 0 && merged.length > maxItems ? merged.slice(0, maxItems) : merged;
      });
      setHasMore(result.hasMore && !reachedCap);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      loadingMoreRef.current = false;
      if (reqId === requestIdRef.current) {
        setLoadingMore(false);
      }
    }
  }, [enabled, hasMore, loading, refreshing, pageSize, maxItems]);

  const refresh = useCallback(() => loadInitial(true), [loadInitial]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => {
      void loadInitial(false);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, loadInitial, ...deps]);

  return {
    items,
    setItems,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
  };
}
