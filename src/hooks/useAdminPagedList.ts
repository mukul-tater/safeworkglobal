import { useCallback, useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounce } from '@/hooks/use-debounce';

export type PagedFetchArgs = {
  /** Inclusive row range for Supabase `.range(from, to)`. */
  from: number;
  to: number;
  /** Trimmed, debounced search text ('' when empty). */
  search: string;
};

export type PagedFetchResult<T> = {
  rows: T[];
  /** Exact total from `{ count: 'exact' }`, or null when unknown. */
  total: number | null;
};

/**
 * Server-side paging and search for admin lists. Use `select(..., { count: 'exact' })`
 * with `.range(from, to)` in `fetchPage`, so lists never stop silently at the
 * project's response cap.
 *
 * `filters` is part of the cache key: changing it resets to the first page.
 */
export function useAdminPagedList<T>({
  key,
  fetchPage,
  pageSize = 25,
  filters = [],
  enabled = true,
}: {
  key: string;
  fetchPage: (args: PagedFetchArgs) => Promise<PagedFetchResult<T>>;
  pageSize?: number;
  filters?: unknown[];
  enabled?: boolean;
}) {
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput.trim(), 300);
  const filterKey = JSON.stringify(filters);
  const resetKey = `${search}\u0000${filterKey}`;

  // The page belongs to one search + filter combination; any change starts again at
  // page 0 in the same render, so no request is sent for an old page with new filters.
  const [pageState, setPageState] = useState({ key: resetKey, page: 0 });
  const page = pageState.key === resetKey ? pageState.page : 0;
  const setPage = useCallback(
    (next: number | ((current: number) => number)) =>
      setPageState((prev) => {
        const current = prev.key === resetKey ? prev.page : 0;
        const value = typeof next === 'function' ? next(current) : next;
        return { key: resetKey, page: Math.max(0, value) };
      }),
    [resetKey],
  );

  const query = useQuery({
    queryKey: ['admin-paged', key, page, pageSize, search, filterKey],
    queryFn: async (): Promise<PagedFetchResult<T> & { outOfRange?: boolean }> => {
      try {
        return await fetchPage({ from: page * pageSize, to: page * pageSize + pageSize - 1, search });
      } catch (error) {
        // PostgREST answers a range past the end with 416 / PGRST103 (e.g. after the
        // last row on the last page was approved). Step back instead of erroring.
        const message = error instanceof Error ? error.message : String(error);
        if (page > 0 && /PGRST103|range not satisfiable|416/i.test(message)) {
          return { rows: [], total: null, outOfRange: true };
        }
        throw error;
      }
    },
    placeholderData: keepPreviousData,
    enabled,
  });

  // When rows disappear (approved, deleted, filtered by someone else) and this page is
  // now past the end, move to the last page that still has rows.
  const data = query.data;
  useEffect(() => {
    if (!data || query.isPlaceholderData || page === 0) return;
    if (data.outOfRange || (data.rows.length === 0 && data.total == null)) {
      setPage((current) => current - 1);
      return;
    }
    if (data.total != null && page * pageSize >= data.total) {
      setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1));
    }
  }, [data, query.isPlaceholderData, page, pageSize, setPage]);

  const total = query.data?.total ?? null;
  const rows = query.data?.rows ?? [];
  const pageCount = total == null ? null : Math.max(1, Math.ceil(total / pageSize));
  const hasNext = total == null ? rows.length === pageSize : (page + 1) * pageSize < total;

  return {
    rows,
    total,
    page,
    pageSize,
    pageCount,
    hasNext,
    setPage,
    searchInput,
    setSearchInput,
    search,
    loading: query.isLoading,
    fetching: query.isFetching,
    error: query.error as Error | null,
    reload: () => query.refetch(),
  };
}

/** Escape `%`, `_` and `,` for use inside a PostgREST `ilike` / `or()` filter. */
export function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()]/g, ' ');
}
