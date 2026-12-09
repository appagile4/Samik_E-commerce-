import * as bcrypt from 'bcryptjs';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';

export class CryptoSecurityUtil {
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  static async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  static hmacHash(value: string, secret: string): string {
    return createHmac('sha256', secret).update(value).digest('hex');
  }

  static verifyHmacHash(value: string, secret: string, expectedHex: string): boolean {
    const actual = Buffer.from(this.hmacHash(value, secret), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  }

  static generateNumericOtp(digits = 6): string {
    const max = 10 ** digits;
    const min = 10 ** (digits - 1);
    const bytes = randomBytes(4).readUInt32BE(0);
    return String(min + (bytes % (max - min)));
  }

  static encryptSensitive(plaintext: string, keySeed: string): string {
    const key = createHash('sha256').update(keySeed).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
  }

  static decryptSensitive(ciphertext: string, keySeed: string): string {
    const [ivB64, tagB64, dataB64] = ciphertext.split('.');
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error('Malformed encrypted payload');
    }
    const key = createHash('sha256').update(keySeed).digest();
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }
}
