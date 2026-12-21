import { baseApi } from '@/services/api/baseApi';
import type {
  BrandItem,
  CategoryItem,
  MarketplaceBannerItem,
  PaginatedResponse,
  ProductDetailResponse,
  ProductItem,
  ProductPublicQuery,
  ProductQuestionItem,
  ProductReviewItem,
  StoreItem,
} from '@/types/api';

function buildProductSearchParams(query: ProductPublicQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (query.page !== undefined) params.page = query.page;
  if (query.limit !== undefined) params.limit = query.limit;
  if (query.q && query.q.trim()) params.q = query.q.trim();
  if (query.categoryId) params.categoryId = query.categoryId;
  if (query.subcategoryId) params.subcategoryId = query.subcategoryId;
  if (query.brandId) params.brandId = query.brandId;
  if (query.vendorId) params.vendorId = query.vendorId;
  if (query.minPrice !== undefined && Number.isFinite(query.minPrice)) {
    params.minPrice = query.minPrice;
  }
  if (query.maxPrice !== undefined && Number.isFinite(query.maxPrice)) {
    params.maxPrice = query.maxPrice;
  }
  if (query.sort) params.sort = query.sort;
  return params;
}

export const catalogApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicCategories: builder.query<CategoryItem[], void>({
      query: () => '/categories/public',
      providesTags: ['Categories'],
    }),
    getPublicBrands: builder.query<BrandItem[], string | void>({
      query: (categoryId) =>
        categoryId ? { url: '/brands/public', params: { categoryId } } : '/brands/public',
      providesTags: ['Brands'],
    }),
    getPublicBanners: builder.query<
      MarketplaceBannerItem[],
      { platform?: 'WEBSITE' | 'APP'; placement?: 'HOME_TOP' | 'DEALS_BANNER' } | void
    >({
      query: (params) => ({
        url: '/catalog/public/banners',
        params: params
          ? {
              ...(params.platform ? { platform: params.platform } : {}),
              ...(params.placement ? { placement: params.placement } : {}),
            }
          : { platform: 'APP' },
      }),
      providesTags: ['Banners'],
    }),
    getPublicProducts: builder.query<PaginatedResponse<ProductItem>, ProductPublicQuery | void>({
      query: (params) => ({
        url: '/products/public',
        params: buildProductSearchParams(params || { page: 1, limit: 20 }),
      }),
      providesTags: ['Products'],
    }),
    getPublicProductDetail: builder.query<ProductDetailResponse, string>({
      query: (productId) => `/products/public/${productId}`,
      providesTags: (_res, _err, productId) => [{ type: 'Products', id: productId }],
    }),
    getPublicStores: builder.query<PaginatedResponse<StoreItem>, { page?: number; limit?: number } | void>({
      query: (params) => ({
        url: '/stores/public',
        // Backend PaginationQueryDto rejects extra params under forbidNonWhitelisted.
        params: {
          page: params?.page ?? 1,
          limit: params?.limit ?? 50,
        },
      }),
      providesTags: ['Stores'],
    }),
    getProductReviews: builder.query<ProductReviewItem[], string>({
      query: (productId) => `/reviews/public/product/${productId}`,
      providesTags: (_res, _err, productId) => [{ type: 'Reviews', id: productId }],
    }),
    createProductReview: builder.mutation<
      ProductReviewItem,
      {
        productId: string;
        vendorId: string;
        orderId?: string;
        rating: number;
        comment: string;
        imageUrls?: string[];
      }
    >({
      query: (body) => ({
        url: '/reviews',
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, arg) => [
        { type: 'Reviews', id: arg.productId },
        { type: 'Products', id: arg.productId },
      ],
    }),
    deleteProductReview: builder.mutation<
      { deleted: boolean; reviewId: string; productId: string },
      { reviewId: string; productId: string }
    >({
      query: ({ reviewId }) => ({
        url: `/reviews/${reviewId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _err, arg) => [
        { type: 'Reviews', id: arg.productId },
        { type: 'Products', id: arg.productId },
      ],
    }),
    getProductQuestions: builder.query<ProductQuestionItem[], string>({
      query: (productId) => `/questions/public/product/${productId}`,
      providesTags: (_res, _err, productId) => [{ type: 'Questions', id: productId }],
    }),
    createProductQuestion: builder.mutation<
      ProductQuestionItem,
      { productId: string; vendorId: string; question: string }
    >({
      query: (body) => ({
        url: '/questions',
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, arg) => [{ type: 'Questions', id: arg.productId }],
    }),
    trackAdEvent: builder.mutation<
      { recorded: boolean; budgetExhausted?: boolean; fraudulent?: boolean; reason?: string },
      { campaignId: string; eventType: 'IMPRESSION' | 'CLICK' | 'CONVERSION'; revenueAttributed?: number }
    >({
      query: (body) => ({
        url: '/ads/events/track',
        method: 'POST',
        body,
      }),
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetPublicCategoriesQuery,
  useGetPublicBrandsQuery,
  useGetPublicBannersQuery,
  useGetPublicProductsQuery,
  useLazyGetPublicProductsQuery,
  useGetPublicProductDetailQuery,
  useLazyGetPublicProductDetailQuery,
  useGetPublicStoresQuery,
  useLazyGetPublicStoresQuery,
  useGetProductReviewsQuery,
  useCreateProductReviewMutation,
  useDeleteProductReviewMutation,
  useGetProductQuestionsQuery,
  useCreateProductQuestionMutation,
  useTrackAdEventMutation,
} = catalogApi;
