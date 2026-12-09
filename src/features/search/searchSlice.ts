import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { ProductSortOption } from '@/types/api';

export type DiscoverySort = ProductSortOption | 'discount_desc';

export interface ProductFilterState {
  q: string;
  categoryId: string | null;
  subcategoryId: string | null;
  brandId: string | null;
  vendorId: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  minRating: number | null;
  minDiscountPct: number | null;
  featuredOnly: boolean;
  inStockOnly: boolean;
  sort: DiscoverySort;
  viewMode: 'grid' | 'list';
}

export interface SearchState {
  recentQueries: string[];
  filters: ProductFilterState;
}

const defaultFilters: ProductFilterState = {
  q: '',
  categoryId: null,
  subcategoryId: null,
  brandId: null,
  vendorId: null,
  minPrice: null,
  maxPrice: null,
  minRating: null,
  minDiscountPct: null,
  featuredOnly: false,
  inStockOnly: false,
  sort: 'popular',
  viewMode: 'grid',
};

const initialState: SearchState = {
  recentQueries: [],
  filters: defaultFilters,
};

const searchSlice = createSlice({
  name: 'search',
  initialState,
  reducers: {
    addRecentSearch(state, action: PayloadAction<string>) {
      const cleaned = action.payload.trim();
      if (!cleaned) return;
      state.recentQueries = [
        cleaned,
        ...state.recentQueries.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
      ].slice(0, 12);
    },
    clearRecentSearches(state) {
      state.recentQueries = [];
    },
    updateFilters(state, action: PayloadAction<Partial<ProductFilterState>>) {
      state.filters = { ...state.filters, ...action.payload };
    },
    resetFilters(state, action: PayloadAction<{ preserveQuery?: boolean } | undefined>) {
      const q = action.payload?.preserveQuery ? state.filters.q : '';
      const viewMode = state.filters.viewMode;
      state.filters = { ...defaultFilters, q, viewMode };
    },
  },
});

export const { addRecentSearch, clearRecentSearches, updateFilters, resetFilters } =
  searchSlice.actions;

export default searchSlice.reducer;
