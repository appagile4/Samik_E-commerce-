import { Platform } from 'react-native';
import { baseApi } from '@/services/api/baseApi';
import type {
  ReplacementExchangeRecord,
  ReturnPolicyConfig,
  ReturnRequestRecord,
  SignedMediaParams,
} from '@/types/api';

export interface MyReturnsResponse {
  returns: ReturnRequestRecord[];
  replacements: ReplacementExchangeRecord[];
}

export interface CreateReturnPayload {
  suborderId: string;
  orderItemId?: string;
  quantity: number;
  reason: string;
  description?: string;
  evidenceUrls?: string[];
  resolutionType?: 'REFUND' | 'REPLACEMENT' | 'EXCHANGE';
  refundPreference: 'WALLET' | 'ORIGINAL_METHOD';
  targetVariantId?: string;
  pickupSlot?: string;
  pickupAddressJson?: Record<string, unknown>;
  requestedAmount?: number;
}

export interface CreateReplacementPayload {
  returnRequestId?: string;
  suborderId: string;
  orderItemId?: string;
  requestType: 'REPLACEMENT' | 'EXCHANGE';
  originalVariantId: string;
  targetVariantId: string;
  quantity: number;
  reason: string;
}

export const returnApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReturnPolicies: builder.query<ReturnPolicyConfig[], void>({
      query: () => '/return-policies',
      providesTags: ['ReturnPolicies'],
    }),
    getMyReturns: builder.query<MyReturnsResponse, void>({
      query: () => '/returns/my',
      providesTags: ['Returns'],
    }),
    submitReturnRequest: builder.mutation<
      {
        returnRequest: ReturnRequestRecord;
        replacementRequest: ReplacementExchangeRecord | null;
      },
      CreateReturnPayload
    >({
      query: (body) => ({
        url: '/returns',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Returns', 'Orders', 'Payments'],
    }),
    createReplacementRequest: builder.mutation<
      ReplacementExchangeRecord,
      CreateReplacementPayload
    >({
      query: (body) => ({
        url: '/replacements',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Returns', 'Orders'],
    }),
    getSignedUploadParams: builder.mutation<
      SignedMediaParams,
      {
        subFolder: string;
        visibility: 'PUBLIC' | 'PRIVATE_KYC';
        mimeType: string;
        sizeBytes: number;
      }
    >({
      query: (body) => ({
        url: '/media/signed-upload',
        method: 'POST',
        body,
      }),
    }),
  }),
  overrideExisting: false,
});

export async function uploadFileWithSignedParams(
  signed: SignedMediaParams,
  file: { uri: string; name: string; mimeType: string },
): Promise<string> {
  const resourceType = file.mimeType.startsWith('video/') ? 'video' : 'image';
  const endpoint = `https://api.cloudinary.com/v1_1/${signed.cloudName}/${resourceType}/upload`;
  const form = new FormData();
  if (Platform.OS === 'web') {
    const fileRes = await fetch(file.uri);
    const blob = await fileRes.blob();
    form.append('file', blob, file.name);
  } else {
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as unknown as Blob);
  }
  form.append('api_key', signed.apiKey);
  form.append('timestamp', String(signed.timestamp));
  form.append('signature', signed.signature);
  form.append('folder', signed.folder);
  form.append('type', signed.type);

  const response = await fetch(endpoint, {
    method: 'POST',
    body: form,
  });
  const payload = (await response.json()) as {
    secure_url?: string;
    error?: { message?: string };
  };
  if (!response.ok || !payload.secure_url) {
    throw new Error(payload?.error?.message || 'Cloud media upload failed.');
  }
  return payload.secure_url;
}

export const {
  useGetReturnPoliciesQuery,
  useGetMyReturnsQuery,
  useSubmitReturnRequestMutation,
  useCreateReplacementRequestMutation,
  useGetSignedUploadParamsMutation,
} = returnApi;
