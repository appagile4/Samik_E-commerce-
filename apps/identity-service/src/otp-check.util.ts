import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import type { OtpVerificationDocument } from './schemas/identity.schemas';

/**
 * Checks a verification code and uses it up. Every try is counted before the code is compared, in
 * one database step, so sending many guesses at once gives no extra tries, and a correct code
 * works only once.
 */
export async function consumeOtp(
  otpModel: Model<OtpVerificationDocument>,
  record: OtpVerificationDocument,
  signedValue: string,
  secret: string,
): Promise<void> {
  const discard = () => otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });

  if (record.expiresAt <= new Date()) {
    await discard();
    throw new BadRequestException({
      message: 'Your verification code has expired. Please request a new code.',
      errorCode: 'OTP_EXPIRED',
    });
  }

  const claimed = await otpModel.findOneAndUpdate(
    { _id: record._id, consumed: false, attempts: { $lt: record.maxAttempts } },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (!claimed) {
    await discard();
    throw new BadRequestException({
      message: 'Too many incorrect verification attempts. Please request a new code.',
      errorCode: 'OTP_MAX_ATTEMPTS',
    });
  }

  if (!CryptoSecurityUtil.verifyHmacHash(signedValue, secret, record.otpHash)) {
    const left = Math.max(0, record.maxAttempts - claimed.attempts);
    if (left === 0) await discard();
    throw new UnauthorizedException({
      message: `Incorrect verification code (${left} ${left === 1 ? 'attempt' : 'attempts'} left).`,
      errorCode: 'INVALID_OTP',
    });
  }

  const used = await otpModel.findOneAndUpdate(
    { _id: record._id, consumed: false },
    { $set: { consumed: true } },
  );
  if (!used) {
    throw new BadRequestException({
      message: 'This verification code has already been used. Please request a new code.',
      errorCode: 'OTP_NOT_FOUND',
    });
  }
}
