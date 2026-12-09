import * as Network from 'expo-network';
import { useCallback, useEffect, useState } from 'react';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean;
  isOffline: boolean;
  refresh: () => Promise<void>;
}

export function useNetworkStatus(): NetworkStatus {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const state = await Network.getNetworkStateAsync();
      setIsConnected(state.isConnected ?? true);
      setIsInternetReachable(state.isInternetReachable ?? state.isConnected ?? true);
    } catch {
      // Assume online if probe itself cannot run
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!active) return;
        setIsConnected(state.isConnected ?? true);
        setIsInternetReachable(state.isInternetReachable ?? state.isConnected ?? true);
      })
      .catch(() => undefined);

    const sub = Network.addNetworkStateListener((state) => {
      setIsConnected(state.isConnected ?? true);
      setIsInternetReachable(state.isInternetReachable ?? state.isConnected ?? true);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return {
    isConnected,
    isInternetReachable,
    isOffline: !isConnected || !isInternetReachable,
    refresh,
  };
}
