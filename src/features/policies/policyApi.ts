import { baseApi } from '@/services/api/baseApi';
import type { PolicyDocumentVersion, UserPolicyConsent } from '@/types/api';

export const policyApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublishedPolicies: builder.query<PolicyDocumentVersion[], string | void>({
      query: (policyType) =>
        policyType ? `/policies/published?policyType=${encodeURIComponent(policyType)}` : '/policies/published',
      providesTags: ['Policies'],
    }),
    getMyPolicyConsents: builder.query<UserPolicyConsent[], void>({
      query: () => '/policies/consents/me',
      providesTags: ['Consents'],
    }),
    acceptPolicyConsent: builder.mutation<UserPolicyConsent, string>({
      query: (policyId) => ({
        url: `/policies/${policyId}/consent`,
        method: 'POST',
      }),
      invalidatesTags: ['Consents'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetPublishedPoliciesQuery,
  useGetMyPolicyConsentsQuery,
  useAcceptPolicyConsentMutation,
} = policyApi;
