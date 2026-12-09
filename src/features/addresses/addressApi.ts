import { baseApi } from '@/services/api/baseApi';
import type { CreateAddressPayload, CustomerAddress } from '@/types/api';

export const addressApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAddresses: builder.query<CustomerAddress[], void>({
      query: () => '/addresses',
      providesTags: ['Addresses'],
    }),
    createAddress: builder.mutation<CustomerAddress, CreateAddressPayload>({
      query: (body) => ({
        url: '/addresses',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Addresses'],
    }),
    updateAddress: builder.mutation<
      CustomerAddress,
      { addressId: string; patch: Partial<CreateAddressPayload> }
    >({
      query: ({ addressId, patch }) => ({
        url: `/addresses/${addressId}`,
        method: 'PATCH',
        body: patch,
      }),
      invalidatesTags: ['Addresses'],
    }),
    setDefaultAddress: builder.mutation<CustomerAddress, string>({
      query: (addressId) => ({
        url: `/addresses/${addressId}`,
        method: 'PATCH',
        body: { isDefault: true },
      }),
      invalidatesTags: ['Addresses'],
    }),
    deleteAddress: builder.mutation<{ deleted: boolean; addressId: string }, string>({
      query: (addressId) => ({
        url: `/addresses/${addressId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Addresses'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetAddressesQuery,
  useCreateAddressMutation,
  useUpdateAddressMutation,
  useSetDefaultAddressMutation,
  useDeleteAddressMutation,
} = addressApi;
