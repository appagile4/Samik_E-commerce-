import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tracks explicit pull-to-refresh state separately from background RTK Query `isFetching`,
 * preventing unwanted loading spinners from appearing on tab switches or silent socket updates.
 */
export function useManualRefresh(...refetchers: (() => Promise<unknown> | unknown)[]) {
  const [refreshing, setRefreshing] = useState(false);
  const refetchersRef = useRef(refetchers);

  useEffect(() => {
    refetchersRef.current = refetchers;
  }, [refetchers]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled(refetchersRef.current.map((fn) => Promise.resolve(fn())));
    } finally {
      setRefreshing(false);
    }
  }, []);

  return { refreshing, onRefresh };
}
