import { CryptoSecurityUtil } from '@app/authentication';
import { issueDeliveryOtp, readDeliveryOtp } from './delivery-otp.util';

const SECRET = 'unit-test-otp-hmac-secret-32-chars';

function fakeModel(job: Record<string, unknown>) {
  return {
    findById: () => ({ select: () => ({ lean: async () => ({ ...job }) }) }),
    updateOne: jest.fn(
      async (q: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
        if ((job.deliveryOtpEncrypted ?? null) !== q.deliveryOtpEncrypted) {
          return { modifiedCount: 0 };
        }
        Object.assign(job, u.$set);
        return { modifiedCount: 1 };
      },
    ),
  };
}

describe('delivery code', () => {
  it('returns the code the completion hash was made from', async () => {
    const { otp, fields } = issueDeliveryOtp('sub-1', SECRET);
    expect(fields.deliveryOtpEncrypted).not.toContain(otp);
    const model = fakeModel({ suborderId: 'sub-1', ...fields });
    expect(await readDeliveryOtp(model as never, 'j', SECRET)).toBe(otp);
    expect(model.updateOne).not.toHaveBeenCalled();
  });

  it('issues one code for older deliveries, even when asked twice at once', async () => {
    const job: Record<string, unknown> = { suborderId: 'sub-1', deliveryOtpHash: 'unknown' };
    const model = fakeModel(job);
    const [a, b] = await Promise.all([
      readDeliveryOtp(model as never, 'j', SECRET),
      readDeliveryOtp(model as never, 'j', SECRET),
    ]);
    expect(a).toMatch(/^\d{6}$/);
    expect(b).toBe(a);
    expect(job.deliveryOtpHash).toBe(CryptoSecurityUtil.hmacHash(`sub-1:${a}`, SECRET));
  });
});
