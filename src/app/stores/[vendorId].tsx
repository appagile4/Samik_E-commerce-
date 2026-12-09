import { router } from 'expo-router';
import { useEffect } from 'react';

/**
 * Seller store pages are disabled in the customer app;
 * redirect deep links directly to the product catalog.
 */
export default function SellerStoreRedirectScreen() {
  useEffect(() => {
    router.replace('/products');
  }, []);

  return null;
}
