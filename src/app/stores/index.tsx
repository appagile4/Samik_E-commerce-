import { router } from 'expo-router';
import { useEffect } from 'react';

/**
 * Public store directory is disabled in the customer app;
 * redirect deep links directly to the product catalog.
 */
export default function StoresRedirectScreen() {
  useEffect(() => {
    router.replace('/products');
  }, []);

  return null;
}
