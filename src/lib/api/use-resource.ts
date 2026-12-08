import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

export interface Resource<T> {
  /** The latest successful result. It stays available (stale) while the next one loads, so lists do not flash empty between pages. */
  data: T | undefined;
  /** A request for the CURRENT key is in flight (or has not started). */
  loading: boolean;
  /** Set when the request for the current key failed (cleared while it is being retried). */
  error: unknown;
  /** Run the same request again (the "Try again" button). */
  reload: () => void;
}

/** Query-key namespaces: storefront/customer reads vs. staff reads never share a cache entry even when their resource keys look alike. */
export type ResourceScope = "api" | "admin";

/**
 * Loads `load(signal)` for `key` through TanStack Query (pass `null` to stay idle). The query key is `[scope, key]`; the key string must name everything the
 * request depends on (filters, page, revision). A superseded request is cancelled through `signal` and its answer can never overwrite the current key's.
 * Identical keys mounted at the same time share ONE request. See src/core/query/query-client.ts for the freshness policy (never trusted as current).
 */
export function useApiResource<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>, scope: ResourceScope = "api"): Resource<T> {
  const query = useQuery<T>({
    queryKey: [scope, key],
    queryFn: ({ signal }) => load(signal),
    enabled: key !== null,
    placeholderData: keepPreviousData,
  });
  const { refetch } = query;
  const reload = useCallback(() => {
    if (key !== null) void refetch({ cancelRefetch: true });
  }, [key, refetch]);
  const fetchingCurrent = query.isFetching || query.isPlaceholderData || query.isPending;
  return {
    data: query.data,
    loading: key !== null && fetchingCurrent,
    error: key !== null && query.isError && !query.isFetching ? query.error : undefined,
    reload,
  };
}
