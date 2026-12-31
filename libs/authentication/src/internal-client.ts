import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RequestUserContext, UserRole } from '@app/common';
import { CryptoSecurityUtil } from './crypto-security.util';

/** Headers for a call one service makes to another on its own behalf, not for a user. */
export function buildServiceHeaders(
  configService: ConfigService,
  caller: string,
): Record<string, string> {
  const context: RequestUserContext = {
    userId: caller,
    email: `${caller}@shopixo.internal`,
    role: UserRole.SUPER_ADMIN,
    permissions: [],
  };
  const encoded = Buffer.from(JSON.stringify(context), 'utf8').toString('base64');
  return {
    'x-internal-user-context': encoded,
    'x-internal-signature': CryptoSecurityUtil.hmacHash(
      encoded,
      configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET'),
    ),
    'x-internal-service-caller': caller,
  };
}

export interface StoreLookupRow {
  storeId: string;
  vendorId: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
}

async function fetchStores(
  configService: ConfigService | undefined,
  path: string,
  params: Record<string, string> = {},
): Promise<StoreLookupRow[]> {
  if (!configService) throw new ServiceUnavailableException('Store lookup is not configured');
  const sellerUrl = configService.get<string>('SELLER_SERVICE_URL', 'http://localhost:3003');
  try {
    const res = await axios.get<{ data?: StoreLookupRow[] }>(
      `${sellerUrl}/stores/internal/${path}`,
      { params, headers: buildServiceHeaders(configService, 'store-lookup'), timeout: 5000 },
    );
    if (!Array.isArray(res.data?.data)) throw new Error('unexpected store lookup response');
    return res.data.data;
  } catch {
    throw new ServiceUnavailableException({
      message: 'We could not check the store right now. Please try again in a moment.',
      errorCode: 'STORE_CHECK_UNAVAILABLE',
    });
  }
}

/** Asks seller-service who owns the given stores and where they are. */
export async function lookupStores(
  configService: ConfigService | undefined,
  storeIds: string[],
): Promise<Map<string, StoreLookupRow>> {
  const stores = await fetchStores(configService, 'lookup', {
    ids: [...new Set(storeIds)].join(','),
  });
  return new Map(stores.map((s) => [s.storeId, s]));
}

/** Position of every open store. */
export function listStoreLocations(
  configService: ConfigService | undefined,
): Promise<StoreLookupRow[]> {
  return fetchStores(configService, 'locations');
}
