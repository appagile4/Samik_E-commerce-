import { baseApi } from '@/services/api/baseApi';
import type { CustomerProfile } from '@/types/api';
import { updateAuthUser } from '@/features/auth/authSlice';

export interface UpdateProfilePayload {
  fullName?: string;
  phone?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  avatarUrl?: string;
  preferredLanguage?: 'en' | 'ne';
}

export const customerApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyProfile: builder.query<CustomerProfile, void>({
      query: () => '/users/me',
      providesTags: ['Profile'],
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            updateAuthUser({
              fullName: data.fullName,
              phone: data.phone,
            }),
          );
        } catch {
          // ignore
        }
      },
    }),
    updateMyProfile: builder.mutation<CustomerProfile, UpdateProfilePayload>({
      query: (body) => ({
        url: '/users/me',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Profile'],
    }),
    requestDeletion: builder.mutation<CustomerProfile, void>({
      query: () => ({
        url: '/users/me/deletion-request',
        method: 'POST',
      }),
      invalidatesTags: ['Profile'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetMyProfileQuery,
  useUpdateMyProfileMutation,
  useRequestDeletionMutation,
} = customerApi;
