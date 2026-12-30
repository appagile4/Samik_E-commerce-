import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import type { DeliveryJobDocument } from './schemas/logistics.schemas';

/**
 * Handover code the receiver tells the rider. The hash is what completion is checked against; the
 * encrypted copy exists so the code can be shown to the receiver, and is never selected by default.
 */
export function issueDeliveryOtp(suborderId: string, secret: string) {
  const otp = CryptoSecurityUtil.generateNumericOtp(6);
  return {
    otp,
    fields: {
      deliveryOtpHash: CryptoSecurityUtil.hmacHash(`${suborderId}:${otp}`, secret),
      deliveryOtpEncrypted: CryptoSecurityUtil.encryptSensitive(otp, secret),
    },
  };
}

function decrypt(encrypted: string | null | undefined, secret: string): string | null {
  if (!encrypted) return null;
  try {
    return CryptoSecurityUtil.decryptSensitive(encrypted, secret);
  } catch {
    return null;
  }
}

/**
 * Reads the code of a delivery. Deliveries created before codes were stored have one nobody knows,
 * so they get a new code the first time it is asked for.
 */
export async function readDeliveryOtp(
  jobModel: Model<DeliveryJobDocument>,
  jobId: string,
  secret: string,
): Promise<string | null> {
  const load = () =>
    jobModel
      .findById(jobId)
      .select('+deliveryOtpEncrypted suborderId')
      .lean<{ suborderId: string; deliveryOtpEncrypted?: string | null } | null>();
  const job = await load();
  if (!job) return null;
  const known = decrypt(job.deliveryOtpEncrypted, secret);
  if (known) return known;

  const { otp, fields } = issueDeliveryOtp(job.suborderId, secret);
  const res = await jobModel.updateOne(
    { _id: jobId, deliveryOtpEncrypted: job.deliveryOtpEncrypted ?? null },
    { $set: fields },
  );
  if (res.modifiedCount === 1) return otp;
  // Somebody else issued it at the same moment; use theirs
  return decrypt((await load())?.deliveryOtpEncrypted, secret);
}
