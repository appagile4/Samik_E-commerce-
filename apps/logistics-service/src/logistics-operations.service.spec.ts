import axios from 'axios';
import { LogisticsOperationsService } from './logistics-operations.service';

describe('LogisticsOperationsService security deposit check', () => {
  const service = Object.assign(Object.create(LogisticsOperationsService.prototype), {
    configService: { get: (_key: string, d?: string) => d, getOrThrow: () => 'secret' },
  }) as {
    syncSecurityDepositStatusFromFinance(id: string, vehicle: string, known?: string): Promise<string>;
  };

  afterEach(() => jest.restoreAllMocks());

  it('identifies itself, because finance refuses unnamed callers', async () => {
    const post = jest
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { data: { account: { status: 'PENDING' } } } });
    await expect(
      service.syncSecurityDepositStatusFromFinance('dp-1', 'MOTORCYCLE', 'NOT_REQUIRED'),
    ).resolves.toBe('PENDING');
    expect(post.mock.calls[0][2]?.headers).toMatchObject({
      'x-internal-service-caller': 'logistics-service',
    });
  });

  it('keeps the last known status when finance is unreachable', async () => {
    jest.spyOn(axios, 'post').mockRejectedValue(new Error('down'));
    await expect(
      service.syncSecurityDepositStatusFromFinance('dp-1', 'MOTORCYCLE', 'PENDING'),
    ).resolves.toBe('PENDING');
  });
});
