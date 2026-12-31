import axios from 'axios';
import { CatalogService } from './catalog.service';

jest.mock('axios');
const http = axios as jest.Mocked<typeof axios>;

const kathmandu = { lat: 27.72, lng: 85.32 };
const stores = [
  { storeId: 'ktm', vendorId: 'a', latitude: 27.71, longitude: 85.32, isActive: true },
  { storeId: 'bhaktapur', vendorId: 'b', latitude: 27.67, longitude: 85.41, isActive: true },
  { storeId: 'pokhara', vendorId: 'c', latitude: 28.21, longitude: 83.96, isActive: true },
];

function build(maxKm = 25) {
  const filters: Array<{ $and: Array<Record<string, unknown>> }> = [];
  const chain = { sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => [] };
  const productModel = {
    find: (filter: (typeof filters)[number]) => {
      filters.push(filter);
      return chain;
    },
    countDocuments: async () => 0,
  };
  const redis = {
    getJson: async () => ({ product: { storeId: 'pokhara' }, variants: [] }),
    setJson: async () => undefined,
  };
  const config = {
    get: (key: string, fallback?: unknown) =>
      key === 'MAX_DELIVERY_DISTANCE_KM' ? maxKm : fallback,
    getOrThrow: () => 'test-internal-secret',
  };
  const service = new CatalogService(
    {} as never,
    {} as never,
    productModel as never,
    {} as never,
    redis as never,
    {} as never,
    config as never,
  );
  const shown = async (position: object) => {
    await service.searchPublicProducts({ page: 1, limit: 20, ...position } as never);
    const byStore = filters.at(-1)?.$and.find((c) => 'storeId' in c);
    return (byStore?.storeId as { $in: string[] } | undefined)?.$in;
  };
  return { service, shown };
}

describe('Products near the customer', () => {
  beforeEach(() => http.get.mockReset().mockResolvedValue({ data: { data: stores } }));

  it('lists only shops within the delivery distance', async () => {
    const { shown } = build();
    expect(await shown(kathmandu)).toEqual(['ktm', 'bhaktapur']);
    expect(await shown({ lat: 28.2, lng: 83.98 })).toEqual(['pokhara']);
    expect(await shown({ lat: 29.5, lng: 82 })).toEqual([]);
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('lists everything without a position, without a limit, or when shops cannot be read', async () => {
    expect(await build().shown({})).toBeUndefined();
    expect(await build(0).shown(kathmandu)).toBeUndefined();
    http.get.mockRejectedValue(new Error('down'));
    expect(await build().shown(kathmandu)).toBeUndefined();
  });

  it('says whether the shop of a product delivers to the customer', async () => {
    const { service } = build();
    expect((await service.getPublicProductDetailFor('p', kathmandu)).deliverable).toBe(false);
    expect((await service.getPublicProductDetailFor('p', {})).deliverable).toBe(true);
  });
});
