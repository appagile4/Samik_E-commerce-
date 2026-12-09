import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useGetPublicProductsQuery,
  useLazyGetPublicProductsQuery,
} from '@/features/catalog/catalogApi';
import type { ProductItem, ProductPublicQuery } from '@/types/api';
import { extractApiErrorMessage } from '@/utils/formatters';

export interface UsePaginatedProductsParams extends Omit<ProductPublicQuery, 'page'> {
  skip?: boolean;
}

export function usePaginatedProducts({
  limit = 12,
  q,
  categoryId,
  subcategoryId,
  brandId,
  vendorId,
  minPrice,
  maxPrice,
  sort = 'popular',
  skip = false,
}: UsePaginatedProductsParams) {
  const cleanQ = q?.trim() || undefined;
  const signature = JSON.stringify({
    limit,
    q: cleanQ || '',
    categoryId: categoryId || '',
    subcategoryId: subcategoryId || '',
    brandId: brandId || '',
    vendorId: vendorId || '',
    minPrice: minPrice ?? null,
    maxPrice: maxPrice ?? null,
    sort,
    skip,
  });

  const firstPageQuery = useGetPublicProductsQuery(
    {
      page: 1,
      limit,
      q: cleanQ,
      categoryId,
      subcategoryId,
      brandId,
      vendorId,
      minPrice,
      maxPrice,
      sort,
    },
    { skip },
  );

  const [triggerPage] = useLazyGetPublicProductsQuery();

  const [extraState, setExtraState] = useState<{
    signature: string;
    page: number;
    items: ProductItem[];
  }>({ signature: '', page: 1, items: [] });

  const [loadingMoreState, setLoadingMoreState] = useState<{
    signature: string;
    active: boolean;
  }>({ signature: '', active: false });

  const [errorState, setErrorState] = useState<{
    signature: string;
    message: string | null;
  }>({ signature: '', message: null });

  const activeSignatureRef = useRef(signature);
  const loadingLockRef = useRef<{ signature: string; active: boolean }>({
    signature: '',
    active: false,
  });

  useEffect(() => {
    activeSignatureRef.current = signature;
    loadingLockRef.current = { signature, active: false };
  }, [signature]);

  const currentPage = extraState.signature === signature ? extraState.page : 1;
  const totalPages = firstPageQuery.data?.meta?.totalPages ?? 1;
  const totalCount = firstPageQuery.data?.meta?.total ?? 0;
  const loadingMore = loadingMoreState.signature === signature && loadingMoreState.active;
  const loadMoreError = errorState.signature === signature ? errorState.message : null;
  const hasMore = !skip && !firstPageQuery.isLoading && !firstPageQuery.isError && currentPage < totalPages;

  const items = useMemo(() => {
    const firstItems = firstPageQuery.data?.items || [];
    const appended = extraState.signature === signature ? extraState.items : [];
    if (appended.length === 0) return firstItems;

    const seen = new Set(firstItems.map((item) => item._id));
    const uniqueTail: ProductItem[] = [];
    for (const item of appended) {
      if (!seen.has(item._id)) {
        seen.add(item._id);
        uniqueTail.push(item);
      }
    }
    return [...firstItems, ...uniqueTail];
  }, [firstPageQuery.data?.items, extraState, signature]);

  const loadMore = useCallback(async () => {
    if (
      skip ||
      firstPageQuery.isLoading ||
      currentPage >= totalPages ||
      (loadingLockRef.current.signature === signature && loadingLockRef.current.active)
    ) {
      return;
    }

    const targetSig = signature;
    const nextPage = currentPage + 1;
    loadingLockRef.current = { signature: targetSig, active: true };
    setLoadingMoreState({ signature: targetSig, active: true });
    setErrorState({ signature: targetSig, message: null });

    try {
      const res = await triggerPage({
        page: nextPage,
        limit,
        q: cleanQ,
        categoryId,
        subcategoryId,
        brandId,
        vendorId,
        minPrice,
        maxPrice,
        sort,
      }).unwrap();

      if (activeSignatureRef.current !== targetSig) return;

      setExtraState((prev) => ({
        signature: targetSig,
        page: nextPage,
        items:
          prev.signature === targetSig
            ? [...prev.items, ...(res.items || [])]
            : res.items || [],
      }));
    } catch (err) {
      if (activeSignatureRef.current === targetSig) {
        setErrorState({
          signature: targetSig,
          message: extractApiErrorMessage(err, 'Could not load more products.'),
        });
      }
    } finally {
      if (activeSignatureRef.current === targetSig) {
        loadingLockRef.current = { signature: targetSig, active: false };
        setLoadingMoreState({ signature: targetSig, active: false });
      }
    }
  }, [
    skip,
    firstPageQuery.isLoading,
    currentPage,
    totalPages,
    signature,
    triggerPage,
    limit,
    cleanQ,
    categoryId,
    subcategoryId,
    brandId,
    vendorId,
    minPrice,
    maxPrice,
    sort,
  ]);

  const { refetch } = firstPageQuery;
  const refresh = useCallback(async () => {
    loadingLockRef.current = { signature, active: false };
    setLoadingMoreState({ signature, active: false });
    setErrorState({ signature, message: null });
    setExtraState({ signature, page: 1, items: [] });
    if (!skip) {
      await refetch();
    }
  }, [signature, skip, refetch]);

  return {
    items,
    currentPage,
    totalPages,
    totalCount,
    hasMore,
    loadingMore,
    loadMoreError,
    isLoading: firstPageQuery.isLoading,
    isFetching: firstPageQuery.isFetching,
    isError: firstPageQuery.isError,
    error: firstPageQuery.error,
    loadMore,
    refresh,
    refetch: refresh,
  };
}
